# Validation — 2026-11-29

- `npm test`: **20 tests passed, 0 failed**. Includes an audit of 90 generated teams over six anchor configurations, three popularity settings and five seeds. Every generated audit team passed engine validation, separate snapshot validation and export round trip.
- Targeted tests cover required rain and terrain, unavailable Power Herb, grounding, Comatose, move-slot prerequisites, item purposes, post-Mega abilities, weather suppression, incompatible requests, locked sets, single-card replacement and field-support closure for bring-four selections.
- HTTP runtime check: loaded the real compressed snapshot through `createRuntime`, imported the updated engine and generated an Electro Shot team successfully.
- JavaScript syntax checks passed for all five application modules plus the new synergy module's dependent imports.
- Every HTML asset and static module import resolves to a packaged file.
- All six files in `public/` match the original archive byte for byte.

Full browser rendering and click-through checks could not run: the available Playwright installation has no browser binary, and the system Chromium launcher points to a missing executable. Desktop/mobile visual layout and clipboard behavior are therefore not verified by this update. Browser application syntax, asset paths, HTTP loading, generation and reroll semantics were checked as described above.

These tests establish the covered builder invariants, not competitive strength or win probabilities. No battle simulator or tournament-performance evaluation was run.
