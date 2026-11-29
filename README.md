# Champions Team Builder — synergy update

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
- Team-plan notes name support providers. Expand “Bring-four options with field support” to see selections that retain those providers.
- Generation and independent legality validation consume the same synergy policies. The legality validator still does not import the generation engine.

`SYNERGY.md` documents policy choices, evidence, and limits. The public snapshot JSON and gzip files are unchanged. Source-data compiler scripts were absent from the uploaded archive and have not been reconstructed.

## Files

- `engine.js`: candidate generation, constraints, validation, rerolls.
- `synergy.js`: dependency policies, move preferences, field-support relationships.
- `validation.js`: separate snapshot legality checks plus shared synergy policies.
- `app.js`, `worker.js`, `index.html`, `styles.css`: browser application.
- `public/`: original frozen data and source manifest.
- `tests/synergy.test.js`: regression and generated-team tests.
