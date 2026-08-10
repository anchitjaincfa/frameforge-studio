import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
for (const file of ['index.html','styles.css','app.js','docs/PLAN.md','docs/QA.md']) assert.ok(existsSync(file), file + ' exists');
const all=['index.html','styles.css','app.js','docs/PLAN.md','docs/QA.md'].map(f=>readFileSync(f,'utf8')).join('\n');
for(const phrase of ['SIMULATED','MANUAL ENTRY','ILLUSTRATIVE','localStorage','deterministic','rights']) assert.match(all,new RegExp(phrase,'i'),phrase+' documented');
assert.doesNotMatch(readFileSync('app.js','utf8'),/\bfetch\s*\(|XMLHttpRequest|new WebSocket/);
console.log('FrameForge smoke checks passed.');