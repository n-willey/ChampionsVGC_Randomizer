# Synergy policies and evidence

Implemented 2026-11-29. Target: the bundled October 2026 Champions Regulation M-C snapshot. No legality, move-pool, item-pool, usage, or spread records were added or replaced.

## Requirements versus preferences

These are automatic-builder quality policies. A move may be legal or usable without the support required here. In particular, Electro Shot still works outside rain after charging; Expanding Force still attacks without terrain. The builder intentionally requires support for those moves' intended roles.

| Rule | Treatment | Exceptions / scope |
| --- | --- | --- |
| Electro Shot → rain | Required team support | Actual selected Drizzle/Primordial Sea or Rain Dance; species potential alone does not count. No Power Herb exception to the requested rain policy. |
| Solar Beam / Solar Blade → sun | Required team support | An active, legal Power Herb is a generic exception; the bundled snapshot marks Power Herb unavailable. |
| Aurora Veil → snow | Required team support | Selected ability or move must supply snow. |
| Expanding Force → Psychic Terrain | Required team support and grounded user | Iron Ball counts as a deterministic grounding route; a possible future Gravity turn does not. |
| Weather speed/damage abilities → matching weather | Existing builder requirement, now included in support links | Swift Swim, Chlorophyll, Solar Power, Sand Rush, Slush Rush. Passive pre-Mega abilities do not count as active. |
| Terrain seed → matching terrain | Existing builder requirement, now included in support links | Seed activation itself does not require grounding. |
| Spit Up / Swallow → Stockpile | Same-set prerequisite | Inserted before filling remaining move slots. |
| Sleep Talk / Snore → Rest | Builder activation policy | Comatose is exempt. Opponent-dependent sleep-absorber sets are intentionally outside this automatic policy. |
| Rest with a sleep-preventing ability | Rejected | Insomnia, Vital Spirit, Sweet Veil, Comatose, Purifying Salt. Field interactions are not exhaustively simulated. |
| Light Clay, weather rocks, Throat Spray, Belch | Item-purpose checks | Screens, holder-supplied matching weather, a sound move, or a usable berry respectively. Light Clay and rocks allow Trick/Switcheroo purposes. |
| Body Press + Stamina / Defense setup | Soft preference | Body Press is not required on every Stamina set, and Defense setup is not required on every Body Press set. |
| Strong Jaw, Iron Fist, Mega Launcher, Sharpness, Punk Rock, Tough Claws | Soft preference | Uses retained move flags for the relevant attacks. |
| Technician, Skill Link, Prankster, Contrary | Soft preference | Low-base-power attacks, variable multihit attacks, status moves, and selected self-dropping attacks respectively. Contrary downweights self-boosting status moves. |
| Rest + Sleep Talk, Stored Power/Power Trip + setup, Unburden + Acrobatics | Soft preference | Modest heuristics using selected moves, active ability and item. No measured effect size is claimed. |
| Weather accuracy benefits | Soft preference | Rain favors Thunder/Hurricane; sun downweights them; snow favors Blizzard. |

All moves/items/abilities remain constrained by the existing observed option pool and legality filters. A rule does not authorize inventing an unsupported option. For example, a non-rain Archaludon can use another supported attack; this does not forcibly insert Thunderbolt when its retained rate is below the generator's threshold.

## Evidence sources

1. **Frozen Smogon distributions:** the exact references and hashes are retained in `public/snapshot-manifest.fdf855709a394ed4.json`. Species, move, ability, item, spread and teammate weights still come from these files. Move-slot weights are converted to per-appearance rates by the existing evidence logic. Marginals are not reinterpreted as joint observations.
2. **Frozen Showdown game metadata:** the manifest identifies the Champions mod, move flags, abilities, item availability and other source files. This supplies the mechanics fields used for ability/move matching and legality.
3. **Smogon Champions Archaludon VGC analysis:** https://www.smogon.com/dex/champions/pokemon/archaludon/vgc26-regulation-m-c/ — contextual support for the rain-based Electro Shot plan. The move's charge/rain behavior is also documented at https://www.smogon.com/dex/champions/pokemon/archaludon/; the singles sets there are not imported into this VGC builder.
4. **Pikalytics Champions tournament Archaludon page:** https://pikalytics.com/pokedex/championstournaments/Archaludon — reviewed team examples and teammate context for rain support. No live percentages or tournament records were merged into the frozen distribution. This is curated contextual evidence, not a new tournament-data ingestion pipeline.
5. **Expanding Force mechanics:** https://www.smogon.com/dex/champions/moves/expanding-force/ — terrain benefit depends on the user being grounded.
6. **Sneasler VGC analysis:** https://www.smogon.com/dex/champions/pokemon/sneasler/vgc26-regulation-m-c/ — context for Unburden, seeds and White Herb; existing activation rules are retained.
7. **Sleep Talk mechanics:** https://www.smogon.com/dex/sv/moves/sleep-talk/ — sleep requirement and restrictions. Requiring a self-provided sleep route is our builder policy, not a claim that Rest is always mechanically necessary.
8. **Champions mechanics research:** https://www.smogon.com/forums/threads/champions-battle-mechanics-research.3780372/page-4 — contextual mechanics for Stamina, Body Press and attack-boosting abilities.

Rule `source` keys in `synergy.js` name the corresponding mechanic; these are provenance labels, not imported statistical records. General move prerequisites and item checks are curated mechanics policies, not purported tournament correlations.

## Integration and safeguards

The engine derives requirements from the actual selected set. Requirements drive open-slot search and final validation. Move filtering, required moves, automatic high-usage inclusions, recorded cores and random fillers all pass through compatibility checks; same-set prerequisites reserve slots atomically. Full locks and single-card actions preserve the original team on failure.

The independent validator retains its separate legality logic. New synergy evaluation is intentionally shared to prevent policy drift; it is not an independent second implementation of those policies. Tests separately assert actual rain/terrain presence and exact lock preservation.

Team notes identify providers. The 15 possible four-member subsets are checked for closure under field dependencies, including dependencies of providers. Each team member must occur in at least one such subset. These are **field-support options**, not optimized matchup recommendations: speed control, pair positioning, weather uptime, opponent disruption, damage thresholds and win probabilities are not simulated. A provider that itself suppresses weather cannot satisfy a weather dependency; weather suppressors elsewhere receive a positioning note.

One-weather construction remains. Dual-weather tournament teams can be valid in play but are still outside this builder's construction model. Supporting every possible tactical exception is not claimed.

## Mega alternatives and four suggested cores

The roster now allows one or two Mega candidates. Unconstrained builds have a 25% attempt-level preference for reserving a second Mega when slots permit, falling back to one after half the search budget if necessary. This is a variety heuristic, not a measured usage rate or a promised output frequency. Two explicitly anchored or locked Megas are preserved; a third is rejected.

Each successful generated team has four distinct suggested four-member subsets. These preserve field support, Plus/Minus partners, and at least one safe ally for ally-damaging attacks. The ranking considers damage, support, speed control and diversity. Labels include weather, Trick Room, Tailwind, Psychic Terrain, offense and balance only when the selected four meet the corresponding checks. A one-Mega subset receives a preference; a no-Mega subset can still rank higher. With two Mega candidates, both must appear among the recommendations, in separate lineups. Subsets containing two evolved forms are excluded from recommendations rather than assuming both can Mega Evolve.

The rule allowing only one Mega Evolution per battle is stated in the official Regulation M-C announcement: https://champions-news.pokemon-home.com/en/page/816.html . Carrying both candidates into a real battle can still be legal, but evaluating the second candidate's unevolved battle role is outside these suggestions.

Cards show the chosen pre-Mega ability and the active Mega ability from the frozen form metadata. Exports retain the entry ability. No selected set is changed solely for display.

Soft weight multipliers are bounded engineering heuristics, not estimates of conditional probabilities. The teammate signal remains the original normalized, pairwise marginal association, now given a larger bounded influence. It does not distinguish tournament success from usage or establish a causal interaction.

## Future data work

Learning conditional move–move or move–ability probabilities requires retained complete team sheets, format/date tags, deduplication and source provenance. The uploaded archive contains zero complete joint records. This update does not fabricate that missing information or fetch newer legal options silently.
