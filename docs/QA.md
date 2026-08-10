# QA checklist

- Keyboard navigation reaches nav, forms, selects, and the help drawer.
- Seeded values say SIMULATED; entered metrics say MANUAL ENTRY; scores say ILLUSTRATIVE / NOT STATISTICALLY VALIDATED.
- Offline reload works; no fetch, XHR, WebSocket, font CDN, or analytics calls.
- The full Idea -> Pilot -> Experiment -> Decision -> Production loop works.
- Pitch output is repeatable for the same idea.
- Greenlight blocks below minimum; kill/greenlit update upstream state.
- Rights checks gate production movement.
- Retention chart has a real HTML table fallback.
- Reset takes two confirmations; invalid imports preserve existing state.
- User-authored text is escaped; focus rings and reduced motion work.