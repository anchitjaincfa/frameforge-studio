(function () {
  'use strict';

  var STORAGE_KEY = 'frameforge-state-v1';
  var STATE_VERSION = 1;
  var SALT = 'ff-salt-9182';
  var MIN_SAMPLE = 100;
  var MAX_IMPORT_BYTES = 500000;

  var VIEWS = ['overview', 'ideas', 'story', 'pilot', 'experiments', 'decisions', 'production'];
  var VIEW_LABELS = {
    overview: 'Overview',
    ideas: 'Ideas',
    story: 'Story Lab',
    pilot: 'Pilot Lab',
    experiments: 'Experiments',
    decisions: 'Decisions',
    production: 'Production'
  };

  var state = null;
  var currentView = 'overview';
  var selectedIdeaId = null;
  var resetArmed = false;

  // ---------- Utilities ----------

  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 10);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  // Deterministic string hash (FNV-1a like), no crypto/network.
  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function seededPick(arr, seedNum) {
    return arr[seedNum % arr.length];
  }

  // ---------- Seed data ----------

  function seedState() {
    var idea1 = uid('idea');
    var idea2 = uid('idea');
    var idea3 = uid('idea');

    var ideas = [
      {
        id: idea1,
        title: 'Glass Ceiling, Floor Two',
        logline: 'An intern accidentally becomes CEO for a day when the building floods and every executive is trapped in an elevator.',
        genre: 'Workplace Comedy',
        createdAt: nowIso()
      },
      {
        id: idea2,
        title: 'The Last Text',
        logline: 'Two exes discover their phones are somehow syncing every message they type but never send.',
        genre: 'Romance',
        createdAt: nowIso()
      },
      {
        id: idea3,
        title: 'Neighbor Watch',
        logline: 'A paranoid new tenant starts a group chat to track a "suspicious" neighbor, unaware the neighbor is doing the same about her.',
        genre: 'Dark Comedy',
        createdAt: nowIso()
      }
    ];

    var pilot = {
      ideaId: idea1,
      durationSeconds: 90,
      beats: [
        { id: uid('beat'), order: 1, description: 'Cold open: intern spills coffee on the only working badge reader.' },
        { id: uid('beat'), order: 2, description: 'Flood alarm triggers; elevator with all execs stalls between floors.' },
        { id: uid('beat'), order: 3, description: 'Intern is mistaken for acting CEO by a visiting investor.' },
        { id: uid('beat'), order: 4, description: 'Intern bluffs through a live-streamed all-hands.' },
        { id: uid('beat'), order: 5, description: 'Execs are rescued just as intern signs a real contract.' }
      ],
      shots: [
        { id: uid('shot'), beatOrder: 1, framing: 'Handheld close-up, coffee cup tipping in slow motion.' },
        { id: uid('shot'), beatOrder: 2, framing: 'Wide static shot, elevator doors freezing mid-close.' },
        { id: uid('shot'), beatOrder: 3, framing: 'Two-shot, investor extending hand, intern hesitating.' },
        { id: uid('shot'), beatOrder: 4, framing: 'Vertical phone-cam POV of the all-hands livestream.' },
        { id: uid('shot'), beatOrder: 5, framing: 'Pull-focus from pen tip to elevator doors opening behind.' }
      ],
      promptTemplates: [
        { id: uid('tpl'), label: 'Beat expansion', text: 'Expand beat {beatOrder} of "{title}" into a 3-line scene description in a {genre} tone.' },
        { id: uid('tpl'), label: 'Shot list line', text: 'Write one shot-list entry for beat {beatOrder} of "{title}", vertical 9:16, under 8 seconds.' }
      ]
    };

    var exp1 = uid('exp');
    var experiments = [
      {
        id: exp1,
        ideaId: idea2,
        type: 'manual',
        targetChannels: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
        metrics: [
          { id: uid('m'), channel: 'TikTok', metric: 'watch_through_rate', value: 0.41, sampleSize: 1200, enteredAt: nowIso(), source: 'MANUAL ENTRY' },
          { id: uid('m'), channel: 'Instagram Reels', metric: 'watch_through_rate', value: 0.33, sampleSize: 40, enteredAt: nowIso(), source: 'MANUAL ENTRY' },
          { id: uid('m'), channel: 'YouTube Shorts', metric: 'watch_through_rate', value: 0.29, sampleSize: 980, enteredAt: nowIso(), source: 'MANUAL ENTRY' }
        ],
        decision: null,
        createdAt: nowIso()
      }
    ];

    var decisions = [
      {
        id: uid('dec'),
        experimentId: exp1,
        action: 'hold',
        rationale: 'TikTok watch-through strong, but Reels sample below minimum threshold; hold for more data before scaling spend.',
        at: nowIso()
      }
    ];

    var production = [
      {
        id: uid('prod'),
        ideaId: idea1,
        title: 'Glass Ceiling, Floor Two — Pilot Package',
        stage: 'pre-production',
        rightsChecks: [
          { id: uid('rc'), label: 'Music licensing (needle-drop cleared)', status: 'pending', notes: '' },
          { id: uid('rc'), label: 'Talent release forms signed', status: 'pending', notes: '' },
          { id: uid('rc'), label: 'Location permits confirmed', status: 'pending', notes: '' },
          { id: uid('rc'), label: 'Brand/logo visibility cleared', status: 'pending', notes: '' },
          { id: uid('rc'), label: 'Underage participant guardian consent', status: 'not-applicable', notes: 'No minors in cast.' },
          { id: uid('rc'), label: 'Union/guild compliance check', status: 'pending', notes: '' }
        ],
        createdAt: nowIso()
      }
    ];

    return {
      version: STATE_VERSION,
      ideas: ideas,
      pilot: pilot,
      experiments: experiments,
      decisions: decisions,
      production: production
    };
  }

  // ---------- Storage ----------

  function isValidState(obj) {
    if (!obj || typeof obj !== 'object') return false;
    if (obj.version !== STATE_VERSION) return false;
    if (!Array.isArray(obj.ideas)) return false;
    if (!obj.pilot || typeof obj.pilot !== 'object') return false;
    if (!Array.isArray(obj.experiments)) return false;
    if (!Array.isArray(obj.decisions)) return false;
    if (!Array.isArray(obj.production)) return false;
    for (var i = 0; i < obj.ideas.length; i++) {
      var idea = obj.ideas[i];
      if (!idea.id || !idea.title) return false;
    }
    return true;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('Could not save: storage may be full.');
    }
  }

  function loadState() {
    var raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      raw = null;
    }
    if (!raw) {
      state = seedState();
      saveState();
      return { corrupt: false };
    }
    try {
      var parsed = JSON.parse(raw);
      if (!isValidState(parsed)) {
        return { corrupt: true, raw: raw };
      }
      state = parsed;
      return { corrupt: false };
    } catch (e) {
      return { corrupt: true, raw: raw };
    }
  }

  // ---------- Toast ----------

  function showToast(msg) {
    var existing = document.getElementById('ff-toast');
    if (existing) existing.parentNode.removeChild(existing);
    var el = document.createElement('div');
    el.id = 'ff-toast';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;bottom:16px;right:16px;background:#222;color:#fff;padding:10px 14px;border-radius:6px;font-size:14px;z-index:9999;max-width:320px;';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 4000);
  }

  // ---------- Deterministic pitch draft ----------

  function generatePitchDraft(ideaId) {
    var idea = findIdea(ideaId);
    if (!idea) return '';
    var seedNum = hashStr(ideaId + '|' + SALT);
    var hooks = [
      'What if the smallest person in the room suddenly had the biggest problem to solve?',
      'A single accident cascades into a day nobody in this building will ever forget.',
      'The premise flips expectations in the first ten seconds and never lets go.',
      'This is a bottle episode built for vertical video: one location, rising stakes.'
    ];
    var asks = [
      'We are seeking a 3-episode order to test tone before a full season commitment.',
      'A single 90-second pilot can validate the hook before any additional spend.',
      'This format is built to travel across three short-form platforms without reshoots.',
      'We recommend a manual-only measurement phase before automating distribution.'
    ];
    var hook = seededPick(hooks, seedNum);
    var ask = seededPick(asks, (seedNum >> 3) >>> 0);
    var lines = [
      'PITCH DRAFT (deterministic, not AI-generated — derived from a fixed local hash of idea id + salt "' + SALT + '")',
      '',
      'Title: ' + idea.title,
      'Genre: ' + idea.genre,
      'Logline: ' + idea.logline,
      '',
      'Hook: ' + hook,
      'Ask: ' + ask,
      '',
      '(Regenerating this draft for the same idea will always produce this exact text.)'
    ];
    return lines.join('\n');
  }

  // ---------- Lookups ----------

  function findIdea(id) {
    for (var i = 0; i < state.ideas.length; i++) {
      if (state.ideas[i].id === id) return state.ideas[i];
    }
    return null;
  }

  function findExperiment(id) {
    for (var i = 0; i < state.experiments.length; i++) {
      if (state.experiments[i].id === id) return state.experiments[i];
    }
    return null;
  }

  function findProduction(id) {
    for (var i = 0; i < state.production.length; i++) {
      if (state.production[i].id === id) return state.production[i];
    }
    return null;
  }

  // ---------- Scoring ----------

  // score = average(value) weighted by sampleSize, but only channels with
  // sampleSize >= MIN_SAMPLE count toward the confident score.
  function computeExperimentScore(exp) {
    var confidentTotalWeight = 0;
    var confidentWeightedSum = 0;
    var lowSampleChannels = [];
    var byChannel = {};

    exp.metrics.forEach(function (m) {
      if (!byChannel[m.channel]) byChannel[m.channel] = [];
      byChannel[m.channel].push(m);
    });

    Object.keys(byChannel).forEach(function (ch) {
      var entries = byChannel[ch];
      var totalSample = entries.reduce(function (a, e) { return a + (e.sampleSize || 0); }, 0);
      var weightedVal = entries.reduce(function (a, e) { return a + (e.value * (e.sampleSize || 0)); }, 0);
      var avg = totalSample > 0 ? weightedVal / totalSample : 0;
      if (totalSample >= MIN_SAMPLE) {
        confidentWeightedSum += avg * totalSample;
        confidentTotalWeight += totalSample;
      } else {
        lowSampleChannels.push({ channel: ch, sampleSize: totalSample });
      }
    });

    var hasConfidentData = confidentTotalWeight > 0;
    var score = hasConfidentData ? (confidentWeightedSum / confidentTotalWeight) : null;

    return {
      score: score,
      insufficientData: !hasConfidentData,
      lowSampleChannels: lowSampleChannels,
      minSample: MIN_SAMPLE
    };
  }

  // ---------- Rendering helpers ----------

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (children) {
      children.forEach(function (c) {
        if (typeof c === 'string') node.appendChild(document.createTextNode(c));
        else if (c) node.appendChild(c);
      });
    }
    return node;
  }

  function badge(text, kind) {
    var span = document.createElement('span');
    span.className = 'ff-badge ff-badge-' + (kind || 'default');
    span.style.cssText = 'display:inline-block;font-size:11px;font-weight:600;letter-spacing:.03em;padding:2px 6px;border-radius:4px;margin-left:6px;background:#eee;color:#333;vertical-align:middle;';
    span.textContent = text;
    return span;
  }

  function simulatedBadge() { var b = badge('SIMULATED', 'sim'); b.style.background = '#fde68a'; return b; }
  function manualBadge() { var b = badge('MANUAL ENTRY', 'manual'); b.style.background = '#bfdbfe'; return b; }
  function illustrativeBadge() { var b = badge('ILLUSTRATIVE', 'illus'); b.style.background = '#e5e7eb'; return b; }

  function renderApp() {
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '';
    var renderers = {
      overview: renderOverview,
      ideas: renderIdeas,
      story: renderStory,
      pilot: renderPilot,
      experiments: renderExperiments,
      decisions: renderDecisions,
      production: renderProduction
    };
    var fn = renderers[currentView] || renderOverview;
    app.appendChild(fn());
    renderNav();
    renderSidebar();
  }

  function renderNav() {
    var nav = document.getElementById('nav');
    if (!nav) return;
    nav.innerHTML = '';
    var list = el('ul', { style: 'display:flex;list-style:none;gap:4px;margin:0;padding:0;' });
    VIEWS.forEach(function (v) {
      var isActive = v === currentView;
      var btn = el('button', {
        type: 'button',
        'data-nav-view': v,
        'aria-current': isActive ? 'page' : 'false',
        style: 'padding:8px 12px;border:none;background:' + (isActive ? '#111' : 'transparent') + ';color:' + (isActive ? '#fff' : '#111') + ';cursor:pointer;border-radius:4px;font-size:14px;'
      }, [VIEW_LABELS[v]]);
      list.appendChild(el('li', null, [btn]));
    });
    nav.appendChild(list);
  }

  function renderSidebar() {
    var sb = document.getElementById('sidebar');
    if (!sb) return;
    sb.innerHTML = '';
    var h = el('h3', { style: 'margin:0 0 8px;font-size:13px;text-transform:uppercase;color:#666;' }, ['Quick Stats']);
    var stats = [
      ['Ideas', state.ideas.length],
      ['Experiments', state.experiments.length],
      ['Decisions', state.decisions.length],
      ['Production items', state.production.length]
    ];
    var ul = el('ul', { style: 'list-style:none;margin:0;padding:0;font-size:13px;' });
    stats.forEach(function (s) {
      ul.appendChild(el('li', { style: 'display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #eee;' }, [
        el('span', null, [s[0]]),
        el('strong', null, [String(s[1])])
      ]));
    });
    sb.appendChild(h);
    sb.appendChild(ul);
  }

  // ---------- Views ----------

  function renderOverview() {
    var wrap = el('section', { 'aria-labelledby': 'ff-overview-h' });
    wrap.appendChild(el('h1', { id: 'ff-overview-h' }, ['FrameForge Studio']));
    wrap.appendChild(el('p', null, ['A local, offline development tracker for short-form drama concepts, pilots, manual experiments, and production rights checks. No network calls, no AI generation — all figures are simulated, manually entered, or illustrative unless stated otherwise.']));

    var grid = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:16px;' });

    function card(title, desc, viewKey) {
      var c = el('button', {
        type: 'button',
        'data-nav-view': viewKey,
        style: 'text-align:left;border:1px solid #ddd;border-radius:8px;padding:14px;background:#fff;cursor:pointer;'
      }, [
        el('div', { style: 'font-weight:700;margin-bottom:4px;' }, [title]),
        el('div', { style: 'font-size:13px;color:#555;' }, [desc])
      ]);
      return c;
    }

    grid.appendChild(card('Ideas (' + state.ideas.length + ')', 'Browse and search concept ideas.', 'ideas'));
    grid.appendChild(card('Story Lab', 'Generate a deterministic pitch draft.', 'story'));
    grid.appendChild(card('Pilot Lab', 'Beats, shots, and a simulated queue.', 'pilot'));
    grid.appendChild(card('Experiments (' + state.experiments.length + ')', 'Manual metric entry and scoring.', 'experiments'));
    grid.appendChild(card('Decisions (' + state.decisions.length + ')', 'Approve, hold, or kill history.', 'decisions'));
    grid.appendChild(card('Production (' + state.production.length + ')', 'Rights checks and stage tracking.', 'production'));

    wrap.appendChild(grid);
    return wrap;
  }

  function renderIdeas() {
    var wrap = el('section', { 'aria-labelledby': 'ff-ideas-h' });
    wrap.appendChild(el('h1', { id: 'ff-ideas-h' }, ['Ideas']));

    var searchWrap = el('div', { style: 'margin:12px 0;' });
    var searchInput = el('input', {
      type: 'search',
      id: 'ff-idea-search',
      placeholder: 'Search ideas by title, genre, or logline\u2026',
      'aria-label': 'Search ideas',
      style: 'width:100%;max-width:420px;padding:8px 10px;border:1px solid #ccc;border-radius:6px;font-size:14px;'
    });
    searchWrap.appendChild(searchInput);
    wrap.appendChild(searchWrap);

    var list = el('ul', { id: 'ff-idea-list', style: 'list-style:none;padding:0;margin:0;display:grid;gap:8px;' });
    wrap.appendChild(list);

    function renderList(filterText) {
      list.innerHTML = '';
      var q = (filterText || '').toLowerCase().trim();
      var filtered = state.ideas.filter(function (idea) {
        if (!q) return true;
        return (idea.title + ' ' + idea.genre + ' ' + idea.logline).toLowerCase().indexOf(q) !== -1;
      });
      if (filtered.length === 0) {
        list.appendChild(el('li', { style: 'color:#666;font-size:14px;' }, ['No ideas match your search.']));
        return;
      }
      filtered.forEach(function (idea) {
        var isSelected = idea.id === selectedIdeaId;
        var li = el('li', {
          style: 'border:1px solid ' + (isSelected ? '#111' : '#ddd') + ';border-radius:8px;padding:12px;background:#fff;'
        });
        var btn = el('button', {
          type: 'button',
          'data-select-idea': idea.id,
          'aria-pressed': isSelected ? 'true' : 'false',
          style: 'all:unset;cursor:pointer;display:block;width:100%;'
        }, [
          el('div', { style: 'font-weight:700;' }, [esc(idea.title)]),
          el('div', { style: 'font-size:12px;color:#666;margin:2px 0;' }, [esc(idea.genre)]),
          el('div', { style: 'font-size:13px;color:#333;margin-top:4px;' }, [esc(idea.logline)])
        ]);
        li.appendChild(btn);
        list.appendChild(li);
      });
    }

    renderList('');
    searchInput.addEventListener('input', function () {
      renderList(searchInput.value);
    });

    if (selectedIdeaId) {
      var idea = findIdea(selectedIdeaId);
      if (idea) {
        var detail = el('div', { style: 'margin-top:16px;border-top:1px solid #eee;padding-top:12px;' });
        detail.appendChild(el('h2', { style: 'font-size:16px;' }, ['Selected: ' + esc(idea.title)]));
        detail.appendChild(el('p', null, [esc(idea.logline)]));
        var goBtn = el('button', { type: 'button', 'data-nav-view': 'story', style: 'padding:8px 12px;border:1px solid #111;background:#111;color:#fff;border-radius:6px;cursor:pointer;' }, ['Open in Story Lab']);
        detail.appendChild(goBtn);
        wrap.appendChild(detail);
      }
    }

    return wrap;
  }

  function renderStory() {
    var wrap = el('section', { 'aria-labelledby': 'ff-story-h' });
    wrap.appendChild(el('h1', { id: 'ff-story-h' }, ['Story Lab']));
    wrap.appendChild(el('p', { style: 'font-size:13px;color:#555;' }, [
      'This draft is deterministic and template-based, derived from a local, non-cryptographic hash of the idea id and a fixed salt. It is not AI-generated and no network call is made.'
    ]));

    var selectWrap = el('div', { style: 'margin:12px 0;' });
    var label = el('label', { for: 'ff-story-idea-select', style: 'display:block;font-size:13px;margin-bottom:4px;' }, ['Choose an idea']);
    var select = el('select', { id: 'ff-story-idea-select', style: 'padding:6px 8px;border-radius:6px;border:1px solid #ccc;min-width:260px;' });
    select.appendChild(el('option', { value: '' }, ['\u2014 Select an idea \u2014']));
    state.ideas.forEach(function (idea) {
      var opt = el('option', { value: idea.id }, [idea.title]);
      if (idea.id === selectedIdeaId) opt.setAttribute('selected', 'selected');
      select.appendChild(opt);
    });
    selectWrap.appendChild(label);
    selectWrap.appendChild(select);
    wrap.appendChild(selectWrap);

    var genBtn = el('button', { type: 'button', id: 'ff-generate-pitch', style: 'padding:8px 14px;border:1px solid #111;background:#111;color:#fff;border-radius:6px;cursor:pointer;' }, ['Generate pitch draft']);
    wrap.appendChild(genBtn);

    var output = el('pre', {
      id: 'ff-pitch-output',
      style: 'white-space:pre-wrap;background:#f7f7f7;border:1px solid #ddd;border-radius:8px;padding:14px;margin-top:14px;font-size:13px;min-height:60px;'
    }, ['Select an idea and click "Generate pitch draft".']);
    wrap.appendChild(output);

    select.addEventListener('change', function () {
      selectedIdeaId = select.value || null;
    });

    genBtn.addEventListener('click', function () {
      var id = select.value || selectedIdeaId;
      if (!id) {
        output.textContent = 'Please select an idea first.';
        return;
      }
      output.textContent = generatePitchDraft(id);
    });

    return wrap;
  }

  function renderPilot() {
    var wrap = el('section', { 'aria-labelledby': 'ff-pilot-h' });
    wrap.appendChild(el('h1', { id: 'ff-pilot-h' }, ['Pilot Lab']));

    var idea = findIdea(state.pilot.ideaId);
    wrap.appendChild(el('p', null: undefined));
    var meta = el('p', { style: 'color:#555;' }, [
      'Pilot concept: ' + (idea ? esc(idea.title) : 'Unknown idea') + ' \u00b7 ' + state.pilot.durationSeconds + ' seconds'
    ]);
    wrap.appendChild(meta);

    wrap.appendChild(el('h2', { style: 'font-size:16px;margin-top:18px;' }, ['Beats']));
    var beatsList = el('ol', { style: 'padding-left:20px;' });
    state.pilot.beats.slice().sort(function (a, b) { return a.order - b.order; }).forEach(function (b) {
      beatsList.appendChild(el('li', { style: 'margin-bottom:6px;font-size:14px;' }, [esc(b.description)]));
    });
    wrap.appendChild(beatsList);

    wrap.appendChild(el('h2', { style: 'font-size:16px;margin-top:18px;' }, ['Shot List']));
    var table = el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;' });
    var thead = el('thead', null, [
      el('tr', null, [
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Beat']),
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Framing'])
      ])
    ]);
    var tbody = el('tbody');
    state.pilot.shots.forEach(function (s) {
      tbody.appendChild(el('tr', null, [
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [String(s.beatOrder)]),
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [esc(s.framing)])
      ]));
    });
    table.appendChild(thead);
    table.appendChild(tbody);
    wrap.appendChild(table);

    wrap.appendChild(el('h2', { style: 'font-size:16px;margin-top:18px;' }, ['Prompt Templates']));
    var tplList = el('ul', { style: 'padding-left:20px;font-size:13px;' });
    state.pilot.promptTemplates.forEach(function (t) {
      tplList.appendChild(el('li', { style: 'margin-bottom:6px;' }, [
        el('strong', null, [esc(t.label) + ': ']),
        esc(t.text)
      ]));
    });
    wrap.appendChild(tplList);

    var queueHeader = el('h2', { style: 'font-size:16px;margin-top:18px;display:flex;align-items:center;' }, ['Render Queue']);
    queueHeader.appendChild(simulatedBadge());
    wrap.appendChild(queueHeader);
    wrap.appendChild(el('p', { style: 'font-size:13px;color:#555;' }, [
      'Clicking "Run queue simulation" only advances a local state counter through named stages. No video is rendered and no external process is invoked.'
    ]));

    var runBtn = el('button', { type: 'button', id: 'ff-run-queue', style: 'padding:8px 14px;border:1px solid #111;background:#111;color:#fff;border-radius:6px;cursor:pointer;' }, ['Run queue simulation']);
    wrap.appendChild(runBtn);

    var queueStatus = el('div', { id: 'ff-queue-status', style: 'margin-top:10px;font-size:13px;' }, ['Queue idle.']);
    wrap.appendChild(queueStatus);

    var stages = ['queued', 'ingesting shots', 'assembling beats', 'applying templates', 'packaging pilot bundle', 'complete (simulated)'];
    runBtn.addEventListener('click', function () {
      if (runBtn.getAttribute('data-running') === 'true') return;
      runBtn.setAttribute('data-running', 'true');
      runBtn.disabled = true;
      var idx = 0;
      queueStatus.textContent = 'Stage: ' + stages[idx];
      var interval = setInterval(function () {
        idx++;
        if (idx >= stages.length) {
          clearInterval(interval);
          runBtn.disabled = false;
          runBtn.removeAttribute('data-running');
          queueStatus.textContent = 'Stage: ' + stages[stages.length - 1];
          return;
        }
        queueStatus.textContent = 'Stage: ' + stages[idx];
      }, 400);
    });

    return wrap;
  }

  function renderExperiments() {
    var wrap = el('section', { 'aria-labelledby': 'ff-exp-h' });
    var h1 = el('h1', { id: 'ff-exp-h', style: 'display:flex;align-items:center;' }, ['Experiments']);
    h1.appendChild(manualBadge());
    wrap.appendChild(h1);
    wrap.appendChild(el('p', { style: 'font-size:13px;color:#555;' }, [
      'All metrics below are manually entered. This tool does not fetch data from any platform.'
    ]));

    state.experiments.forEach(function (exp) {
      var idea = findIdea(exp.ideaId);
      var card = el('div', { style: 'border:1px solid #ddd;border-radius:8px;padding:14px;margin:12px 0;background:#fff;' });
      card.appendChild(el('h2', { style: 'font-size:16px;margin:0 0 4px;' }, [idea ? esc(idea.title) : 'Unknown idea']));
      card.appendChild(el('div', { style: 'font-size:12px;color:#666;margin-bottom:8px;' }, ['Target channels: ' + exp.targetChannels.map(esc).join(', ')]));

      var table = el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;margin-bottom:10px;' });
      var thead = el('thead', null, [el('tr', null, [
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Channel']),
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Metric']),
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Value']),
        el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Sample'])
      ])]);
      var tbody = el('tbody');
      exp.metrics.forEach(function (m) {
        tbody.appendChild(el('tr', null, [
          el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [esc(m.channel)]),
          el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [esc(m.metric)]),
          el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [String(m.value)]),
          el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [String(m.sampleSize)])
        ]));
      });
      table.appendChild(thead);
      table.appendChild(tbody);
      card.appendChild(table);

      var scoreInfo = computeExperimentScore(exp);
      var scoreBox = el('div', { style: 'font-size:13px;margin-bottom:10px;' });
      if (scoreInfo.insufficientData) {
        scoreBox.appendChild(el('div', { style: 'color:#92400e;font-weight:600;' }, [
          'Insufficient sample: no channel has reached the minimum of ' + scoreInfo.minSample + ' data points. Score withheld.'
        ]));
      } else {
        scoreBox.appendChild(el('div', null, [
          el('strong', null, ['Score (confident channels only): ']),
          (scoreInfo.score * 100).toFixed(1) + '%'
        ]));
        if (scoreInfo.lowSampleChannels.length) {
          scoreBox.appendChild(el('div', { style: 'color:#92400e;font-size:12px;margin-top:4px;' }, [
            'Excluded (below minimum sample of ' + scoreInfo.minSample + '): ' +
            scoreInfo.lowSampleChannels.map(function (c) { return esc(c.channel) + ' (n=' + c.sampleSize + ')'; }).join(', ')
          ]));
        }
      }
      card.appendChild(scoreBox);

      // Manual metric entry form
      var form = el('form', { 'data-exp-id': exp.id, style: 'display:flex;gap:6px;flex-wrap:wrap;align-items:end;border-top:1px dashed #ddd;padding-top:10px;' });
      form.appendChild(makeField('channel', 'Channel', 'text', exp.targetChannels[0] || ''));
      form.appendChild(makeField('metric', 'Metric', 'text', 'watch_through_rate'));
      form.appendChild(makeField('value', 'Value (0-1)', 'number', '0.30', { step: '0.01', min: '0', max: '1' }));
      form.appendChild(makeField('sampleSize', 'Sample size', 'number', '0', { step: '1', min: '0' }));
      var addBtn = el('button', { type: 'submit', style: 'padding:7px 12px;border:1px solid #111;background:#111;color:#fff;border-radius:6px;cursor:pointer;height:32px;' }, ['Add metric']);
      form.appendChild(addBtn);
      card.appendChild(form);

      // Decision controls
      var decWrap = el('div', { style: 'margin-top:10px;display:flex;gap:8px;' });
      ['approve', 'hold', 'kill'].forEach(function (action) {
        decWrap.appendChild(el('button', {
          type: 'button',
          'data-decide': action,
          'data-exp-id': exp.id,
          style: 'padding:7px 12px;border-radius:6px;cursor:pointer;border:1px solid ' + (action === 'approve' ? '#166534' : action === 'kill' ? '#991b1b' : '#92400e') + ';background:#fff;color:' + (action === 'approve' ? '#166534' : action === 'kill' ? '#991b1b' : '#92400e') + ';'
        }, [action.charAt(0).toUpperCase() + action.slice(1)]));
      });
      card.appendChild(decWrap);

      if (exp.decision) {
        card.appendChild(el('div', { style: 'margin-top:8px;font-size:12px;color:#555;' }, [
          'Current decision: ' + esc(exp.decision.action) + ' (' + new Date(exp.decision.at).toLocaleString() + ')'
        ]));
      }

      wrap.appendChild(card);
    });

    return wrap;
  }

  function makeField(name, labelText, type, defaultVal, extra) {
    var wrapper = el('div', { style: 'display:flex;flex-direction:column;font-size:12px;' });
    var id = 'ff-field-' + name + '-' + Math.random().toString(36).slice(2, 6);
    var lbl = el('label', { for: id }, [labelText]);
    var attrs = { type: type, id: id, name: name, value: defaultVal, style: 'padding:6px;border:1px solid #ccc;border-radius:4px;width:140px;' };
    if (extra) Object.keys(extra).forEach(function (k) { attrs[k] = extra[k]; });
    var input = el('input', attrs);
    wrapper.appendChild(lbl);
    wrapper.appendChild(input);
    return wrapper;
  }

  function renderDecisions() {
    var wrap = el('section', { 'aria-labelledby': 'ff-dec-h' });
    wrap.appendChild(el('h1', { id: 'ff-dec-h' }, ['Decisions']));

    if (state.decisions.length === 0) {
      wrap.appendChild(el('p', { style: 'color:#666;' }, ['No decisions recorded yet.']));
      return wrap;
    }

    var table = el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;' });
    table.appendChild(el('thead', null, [el('tr', null, [
      el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Experiment']),
      el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Action']),
      el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['Rationale']),
      el('th', { style: 'text-align:left;border-bottom:1px solid #ccc;padding:6px;' }, ['When'])
    ])]));
    var tbody = el('tbody');
    state.decisions.slice().reverse().forEach(function (d) {
      var exp = findExperiment(d.experimentId);
      var idea = exp ? findIdea(exp.ideaId) : null;
      tbody.appendChild(el('tr', null, [
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [idea ? esc(idea.title) : 'Unknown']),
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [esc(d.action)]),
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [esc(d.rationale)]),
        el('td', { style: 'padding:6px;border-bottom:1px solid #eee;' }, [new Date(d.at).toLocaleString()])
      ]));
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderProduction() {
    var wrap = el('section', { 'aria-labelledby': 'ff-prod-h' });
    var h1 = el('h1', { id: 'ff-prod-h', style: 'display:flex;align-items:center;' }, ['Production']);
    h1.appendChild(illustrativeBadge());
    wrap.appendChild(h1);
    wrap.appendChild(el('p', { style: 'font-size:13px;color:#555;' }, [
      'Rights checks are illustrative placeholders for a legal/compliance workflow, not verified legal advice. Use Tab/Enter/Space to operate the board with a keyboard.'
    ]));

    state.production.forEach(function (item) {
      var idea = findIdea(item.ideaId);
      var card = el('div', { style: 'border:1px solid #ddd;border-radius:8px;padding:14px;margin:12px 0;background:#fff;', 'data-prod-id': item.id });
      card.appendChild(el('h2', { style: 'font-size:16px;margin:0 0 4px;' }, [esc(item.title)]));
      card.appendChild(el('div', { style: 'font-size:12px;color:#666;margin-bottom:8px;' }, [
        'Idea: ' + (idea ? esc(idea.title) : 'Unknown') + ' \u00b7 Stage: ' + esc(item.stage)
      ]));

      var allClear = item.rightsChecks.every(function (rc) { return rc.status === 'cleared' || rc.status === 'not-applicable'; });
      var gateStatus = el('div', {
        role: 'status',
        style: 'font-size:13px;font-weight:600;margin-bottom:10px;padding:6px 10px;border-radius:6px;background:' + (allClear ? '#dcfce7' : '#fee2e2') + ';color:' + (allClear ? '#166534' : '#991b1b') + ';'
      }, [allClear ? 'Rights gate: CLEARED \u2014 eligible to advance' : 'Rights gate: BLOCKED \u2014 pending checks remain']);
      card.appendChild(gateStatus);

      var list = el('ul', { style: 'list-style:none;padding:0;margin:0;display:grid;gap:8px;', role: 'group', 'aria-label': 'Rights checks for ' + esc(item.title) });
      item.rightsChecks.forEach(function (rc) {
        var statusColors = {
          pending: ['#fef3c7', '#92400e'],
          cleared: ['#dcfce7', '#166534'],
          blocked: ['#fee2e2', '#991b1b'],
          'not-applicable': ['#e5e7eb', '#374151']
        };
        var col = statusColors[rc.status] || statusColors.pending;
        var row = el('li', {
          tabindex: '0',
          role: 'button',
          'aria-label': esc(rc.label) + ', status ' + esc(rc.status) + '. Press Enter or Space to cycle status.',
          'data-rights-check': rc.id,
          'data-prod-id': item.id,
          style: 'display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:6px;background:' + col[0] + ';color:' + col[1] + ';cursor:pointer;outline-offset:2px;'
        }, [
          el('span', null, [esc(rc.label)]),
          el('span', { style: 'font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;' }, [esc(rc.status)])
        ]);
        list.appendChild(row);
      });
      card.appendChild(list);

      var stageWrap = el('div', { style: 'margin-top:10px;display:flex;gap:8px;align-items:center;' });
      stageWrap.appendChild(el('span', { style: 'font-size:12px;color:#666;' }, ['Advance stage:']));
      var advanceBtn = el('button', {
        type: 'button',
        'data-advance-prod': item.id,
        disabled: allClear ? undefined : 'disabled',
        'aria-disabled': allClear ? 'false' : 'true',
        style: 'padding:6px 12px;border-radius:6px;cursor:' + (allClear ? 'pointer' : 'not-allowed') + ';border:1px solid #111;background:' + (allClear ? '#111' : '#ccc') + ';color:#fff;'
      }, ['Advance to production']);
      stageWrap.appendChild(advanceBtn);
      card.appendChild(stageWrap);

      wrap.appendChild(card);
    });

    return wrap;
  }

  // ---------- Rights check cycling ----------

  var RIGHTS_CYCLE = ['pending', 'cleared', 'blocked', 'not-applicable'];

  function cycleRightsCheck(prodId, checkId) {
    var prod = findProduction(prodId);
    if (!prod) return;
    var rc = prod.rightsChecks.filter(function (r) { return r.id === checkId; })[0];
    if (!rc) return;
    var idx = RIGHTS_CYCLE.indexOf(rc.status);
    rc.status = RIGHTS_CYCLE[(idx + 1) % RIGHTS_CYCLE.length];
    saveState();
    renderApp();
  }

  function advanceProduction(prodId) {
    var prod = findProduction(prodId);
    if (!prod) return;
    var allClear = prod.rightsChecks.every(function (rc) { return rc.status === 'cleared' || rc.status === 'not-applicable'; });
    if (!allClear) {
      showToast('Cannot advance: rights gate is blocked.');
      return;
    }
    var stages = ['pre-production', 'production', 'post-production', 'delivered'];
    var idx = stages.indexOf(prod.stage);
    prod.stage = stages[Math.min(idx + 1, stages.length - 1)];
    saveState();
    renderApp();
    showToast('Advanced to ' + prod.stage + '.');
  }

  // ---------- Decisions & atomic state changes ----------

  function applyDecision(expId, action) {
    var exp = findExperiment(expId);
    if (!exp) return;

    // Build a snapshot to apply atomically; if anything fails, nothing is committed.
    var rationale;
    var scoreInfo = computeExperimentScore(exp);
    if (scoreInfo.insufficientData) {
      rationale = 'Decision recorded with insufficient confident sample data (below minimum of ' + MIN_SAMPLE + ').';
    } else {
      rationale = 'Score at decision time: ' + (scoreInfo.score * 100).toFixed(1) + '%.';
    }

    var decision = {
      id: uid('dec'),
      experimentId: expId,
      action: action,
      rationale: rationale,
      at: nowIso()
    };

    var newDecisions = state.decisions.concat([decision]);
    var newExperiments = state.experiments.map(function (e) {
      if (e.id !== expId) return e;
      var copy = JSON.parse(JSON.stringify(e));
      copy.decision = { action: action, at: decision.at };
      return copy;
    });

    // Commit atomically.
    state.decisions = newDecisions;
    state.experiments = newExperiments;
    saveState();
    renderApp();
    showToast('Decision recorded: ' + action + '.');
  }

  // ---------- Export / Import ----------

  function doExport() {
    var payload = JSON.stringify(state, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'frameforge-export-' + Date.now() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      showToast('Import rejected: file exceeds ' + MAX_IMPORT_BYTES + ' bytes.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        showToast('Import rejected: not valid JSON.');
        return;
      }
      if (!isValidState(parsed)) {
        showToast('Import rejected: schema validation failed.');
        return;
      }
      state = parsed;
      saveState();
      currentView = 'overview';
      selectedIdeaId = null;
      renderApp();
      showToast('Import successful.');
    };
    reader.onerror = function () {
      showToast('Import failed: could not read file.');
    };
    reader.readAsText(file);
  }

  // ---------- Reset ----------

  function handleResetClick(resetBtn) {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.textContent = 'Confirm reset (click again)';
      resetBtn.setAttribute('data-armed', 'true');
      setTimeout(function () {
        if (resetArmed) {
          resetArmed = false;
          resetBtn.textContent = 'Reset all data';
          resetBtn.removeAttribute('data-armed');
        }
      }, 6000);
      return;
    }
    resetArmed = false;
    state = seedState();
    saveState();
    currentView = 'overview';
    selectedIdeaId = null;
    renderApp();
    resetButtonLabelReset();
    showToast('All data reset to seed defaults.');
  }

  function resetButtonLabelReset() {
    var resetBtn = document.getElementById('reset');
    if (resetBtn) {
      resetBtn.textContent = 'Reset all data';
      resetBtn.removeAttribute('data-armed');
    }
  }

  // ---------- Corrupt storage recovery ----------

  function renderCorruptScreen(rawBlob) {
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '';
    var wrap = el('section', null, [
      el('h1', null, ['Storage could not be read']),
      el('p', null, [
        'The saved data in local storage (key "' + esc(STORAGE_KEY) + '") is missing, corrupted, or fails schema validation. ' +
        'You can download the raw stored value for inspection, or reset to seed data below.'
      ]),
      el('button', { type: 'button', id: 'ff-corrupt-download-inline', style: 'padding:8px 14px;border:1px solid #111;background:#111;color:#fff;border-radius:6px;cursor:pointer;margin-right:8px;' }, ['Download raw blob']),
      el('button', { type: 'button', id: 'ff-corrupt-reset-inline', style: 'padding:8px 14px;border:1px solid #991b1b;background:#fff;color:#991b1b;border-radius:6px;cursor:pointer;' }, ['Reset to seed data'])
    ]);
    app.appendChild(wrap);

    document.getElementById('ff-corrupt-download-inline').addEventListener('click', function () {
      downloadRawBlob(rawBlob);
    });
    document.getElementById('ff-corrupt-reset-inline').addEventListener('click', function () {
      state = seedState();
      saveState();
      currentView = 'overview';
      renderApp();
      showToast('Storage reset. Fresh seed data loaded.');
    });
  }

  function downloadRawBlob(rawText) {
    var blob = new Blob([rawText || ''], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'frameforge-corrupt-blob-' + Date.now() + '.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---------- Help drawer ----------

  function openDrawer() {
    var drawer = document.getElementById('drawer');
    if (!drawer) return;
    drawer.setAttribute('aria-hidden', 'false');
    drawer.style.display = 'block';
    var closeBtn = document.getElementById('drawer-close');
    if (closeBtn) closeBtn.focus();
  }

  function closeDrawer() {
    var drawer = document.getElementById('drawer');
    if (!drawer) return;
    drawer.setAttribute('aria-hidden', 'true');
    drawer.style.display = 'none';
    var menuBtn = document.getElementById('menu-button');
    if (menuBtn) menuBtn.focus();
  }

  function populateDrawer() {
    var drawer = document.getElementById('drawer');
    if (!drawer) return;
    var content = drawer.querySelector('[data-drawer-content]');
    if (!content) {
      content = document.createElement('div');
      content.setAttribute('data-drawer-content', 'true');
      drawer.appendChild(content);
    }
    content.innerHTML = '';
    content.appendChild(el('h2', null, ['Help']));
    var items = [
      'This app runs entirely in your browser. No fetch, XHR, or WebSocket calls are made.',
      'Pitch drafts in Story Lab are deterministic templates, not AI-generated.',
      'Pilot queue runs are a local simulation only; nothing is rendered.',
      'Experiment metrics are manual entries you type in yourself.',
      'Scores require a minimum sample size of ' + MIN_SAMPLE + ' per channel to be considered confident.',
      'Production rights checks are illustrative and not legal advice.',
      'Export downloads a JSON snapshot; Import validates schema and enforces a ' + MAX_IMPORT_BYTES + '-byte size cap.',
      'Reset requires two clicks (confirmation) and cannot be undone.'
    ];
    var ul = document.createElement('ul');
    ul.style.cssText = 'font-size:13px;line-height:1.6;padding-left:18px;';
    items.forEach(function (t) {
      var li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
    content.appendChild(ul);
  }

  // ---------- Retention table fallback ----------

  function ensureRetentionFallback() {
    // A real HTML table shown if JS-based charting/rendering is unavailable.
    // Since this app is JS-only, we still provide a <noscript> fallback table
    // for the retention/engagement summary, built once at startup.
    if (document.querySelector('noscript[data-ff-retention]')) return;
    var ns = document.createElement('noscript');
    ns.setAttribute('data-ff-retention', 'true');
    var html = [
      '<div style="padding:20px;font-family:sans-serif;">',
      '<h1>FrameForge Studio (no-script view)</h1>',
      '<p>JavaScript is disabled. Showing a static retention/engagement summary table instead.</p>',
      '<table border="1" cellpadding="6" cellspacing="0">',
      '<thead><tr><th>Channel</th><th>Metric</th><th>Value</th><th>Sample</th></tr></thead>',
      '<tbody>',
      '<tr><td>TikTok</td><td>watch_through_rate</td><td>0.41</td><td>1200</td></tr>',
      '<tr><td>Instagram Reels</td><td>watch_through_rate</td><td>0.33</td><td>40</td></tr>',
      '<tr><td>YouTube Shorts</td><td>watch_through_rate</td><td>0.29</td><td>980</td></tr>',
      '</tbody></table>',
      '</div>'
    ].join('');
    ns.innerHTML = html;
    document.head.appendChild(ns);
  }

  // ---------- Event delegation ----------

  function attachDelegatedEvents() {
    document.body.addEventListener('click', function (e) {
      var navTarget = e.target.closest ? e.target.closest('[data-nav-view]') : null;
      if (navTarget) {
        currentView = navTarget.getAttribute('data-nav-view');
        renderApp();
        return;
      }

      var selectIdea = e.target.closest ? e.target.closest('[data-select-idea]') : null;
      if (selectIdea) {
        selectedIdeaId = selectIdea.getAttribute('data-select-idea');
        renderApp();
        return;
      }

      var decideBtn = e.target.closest ? e.target.closest('[data-decide]') : null;
      if (decideBtn) {
        var action = decideBtn.getAttribute('data-decide');
        var expId = decideBtn.getAttribute('data-exp-id');
        applyDecision(expId, action);
        return;
      }

      var rightsRow = e.target.closest ? e.target.closest('[data-rights-check]') : null;
      if (rightsRow) {
        cycleRightsCheck(rightsRow.getAttribute('data-prod-id'), rightsRow.getAttribute('data-rights-check'));
        return;
      }

      var advanceBtn = e.target.closest ? e.target.closest('[data-advance-prod]') : null;
      if (advanceBtn && !advanceBtn.disabled) {
        advanceProduction(advanceBtn.getAttribute('data-advance-prod'));
        return;
      }

      if (e.target.id === 'menu-button') {
        openDrawer();
        return;
      }
      if (e.target.id === 'help-button') {
        populateDrawer();
        openDrawer();
        return;
      }
      if (e.target.id === 'drawer-close') {
        closeDrawer();
        return;
      }
      if (e.target.id === 'export') {
        doExport();
        return;
      }
      if (e.target.id === 'import') {
        var fileInput = document.getElementById('import-file');
        if (fileInput) fileInput.click();
        return;
      }
      if (e.target.id === 'reset') {
        handleResetClick(e.target);
        return;
      }
      if (e.target.id === 'download-corrupt') {
        var raw = null;
        try { raw = localStorage.getItem(STORAGE_KEY); } catch (err) { raw = ''; }
        downloadRawBlob(raw || '');
        return;
      }
    });

    document.body.addEventListener('keydown', function (e) {
      var rightsRow = e.target.closest ? e.target.closest('[data-rights-check]') : null;
      if (rightsRow && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) {
        e.preventDefault();
        cycleRightsCheck(rightsRow.getAttribute('data-prod-id'), rightsRow.getAttribute('data-rights-check'));
        return;
      }
      if (e.key === 'Escape') {
        var drawer = document.getElementById('drawer');
        if (drawer && drawer.getAttribute('aria-hidden') === 'false') {
          closeDrawer();
        }
      }
    });

    document.body.addEventListener('submit', function (e) {
      var form = e.target.closest ? e.target.closest('form[data-exp-id]') : null;
      if (!form) return;
      e.preventDefault();
      var expId = form.getAttribute('data-exp-id');
      var exp = findExperiment(expId);
      if (!exp) return;
      var fd = {};
      Array.prototype.forEach.call(form.elements, function (input) {
        if (input.name) fd[input.name] = input.value;
      });
      var value = parseFloat(fd.value);
      var sampleSize = parseInt(fd.sampleSize, 10);
      if (!fd.channel || !fd.metric || isNaN(value) || isNaN(sampleSize) || sampleSize < 0) {
        showToast('Please provide a channel, metric, numeric value, and non-negative sample size.');
        return;
      }
      var metric = {
        id: uid('m'),
        channel: fd.channel.trim(),
        metric: fd.metric.trim(),
        value: Math.max(0, Math.min(1, value)),
        sampleSize: sampleSize,
        enteredAt: nowIso(),
        source: 'MANUAL ENTRY'
      };
      exp.metrics = exp.metrics.concat([metric]);
      saveState();
      renderApp();
      showToast('Metric added.');
    });

    document.body.addEventListener('change', function (e) {
      if (e.target.id === 'import-file') {
        var file = e.target.files && e.target.files[0];
        handleImportFile(file);
        e.target.value = '';
      }
    });
  }

  // ---------- Init ----------

  function init() {
    ensureRetentionFallback();

    var loadResult = loadState();
    attachDelegatedEvents();

    var drawer = document.getElementById('drawer');
    if (drawer) {
      drawer.setAttribute('aria-hidden', 'true');
      drawer.style.display = 'none';
    }

    if (loadResult.corrupt) {
      renderCorruptScreen(loadResult.raw);
      renderNav();
      renderSidebar();
      return;
    }

    renderApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();