# Champions Team Builder — Mega abilities and suggested cores

Static browser application using the supplied October 2026 Champions Regulation M-C snapshot. No installation or external service is needed to generate teams after its bundled files load.

## Run

Serve this directory over HTTP, for example:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Opening `index.html` directly as a `file:` URL is not supported because the app loads modules and JSON through fetch.

## Verify

Node 18 or newer; no npm dependencies:

```sh
npm test
```

The suite covers dependency rules, ability and move preferences, actual rain/terrain generation, conflicting requests, exact lock preservation, single-card rerolls, bring-four field support, export round trips, and a 90-team generated audit across six anchor configurations and three popularity settings.

## Changes

- Electro Shot requires team-provided rain, including when rerolling a supporting teammate.
- Expanding Force requires Psychic Terrain and a grounded user.
- Solar attacks, Aurora Veil, weather abilities, and terrain seeds participate in a shared field-support model.
- Sleep Talk and Snore reserve Rest unless the active ability is Comatose; Spit Up and Swallow reserve Stockpile. Prerequisites are inserted atomically before random fillers, including for high-usage moves.
- Rest/ability conflicts and several item-purpose conflicts are rejected.
- Conditional sampling favors relevant ability/move flags, Stamina or Defense boosts with Body Press, Rest/Sleep Talk, Contrary attacks, and supported weather moves. Retained teammate associations have a stronger, bounded influence.
- Mega cards show both pre-Mega and active Mega abilities; ordinary cards show their selected ability. Exports keep the entry-form ability.
- The appended bottom section shows four distinct four-Pokémon cores with short strategy labels. Recommendations favor one Mega without requiring one in every core.
- Teams can naturally contain one or two Mega candidates, with no toggle. Two-Mega teams offer separate lineups around each candidate; no recommended core assumes two Mega Evolutions in one battle.
- Team-plan notes name support providers. Core selection keeps field dependencies and ally-damage protection together, checks Plus/Minus pairing, and labels Trick Room and Tailwind only when the selected four support those modes.
- Generation and independent legality validation consume the same synergy policies. The legality validator still does not import the generation engine.

`SYNERGY.md` documents policy choices, evidence, and limits. The public snapshot JSON and gzip files are unchanged. Source-data compiler scripts were absent from the uploaded archive and have not been reconstructed.

## Files

- `engine.js`: candidate generation, constraints, validation, rerolls.
- `synergy.js`: dependency policies, move preferences, field-support relationships.
- `validation.js`: separate snapshot legality checks plus shared synergy policies.
- `app.js`, `worker.js`, `index.html`, `styles.css`: browser application.
- `public/`: original frozen data and source manifest.
- `tests/synergy.test.js`: regression and generated-team tests.

## Updating your GitHub Pages site

Upload the revised `index.html`, `app.js`, `engine.js`, `validation.js`, `worker.js` and `styles.css` to the same repository paths, replacing the previous versions. Keep `synergy.js` and `public/` in place. Commit to the Pages source branch and wait for deployment, then refresh the page. This archive also includes `.nojekyll` for static GitHub Pages hosting.

## Cached-page compatibility fix

The renderer now creates a missing cores section or grid when the loaded HTML predates those elements. Versioned URLs refresh the app, styles, worker and engine together. Rendering failures roll back the team and identity rather than incorrectly reporting that a newly applied team was unchanged.
