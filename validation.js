/* Independent snapshot validator. This module does not import the team engine. */
// Legality checks remain independent; builder policies share one rule catalog.
import {setSynergyIssues, teamSynergy} from './synergy.js';
const id = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const statLabels = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const natures = 'Hardy Lonely Brave Adamant Naughty Bold Docile Relaxed Impish Lax Timid Hasty Serious Jolly Naive Modest Mild Quiet Bashful Rash Calm Gentle Sassy Careful Quirky'.split(' ');
const natureNames = new Map(natures.map(name => [id(name), name]));
const speedUp = new Set(['Timid', 'Jolly', 'Hasty', 'Naive']);
const speedDown = new Set(['Brave', 'Relaxed', 'Quiet', 'Sassy']);
const weatherSpeedAbility = {swiftswim:'rain', chlorophyll:'sun', sandrush:'sand', slushrush:'snow'};
const weatherAbility = {drizzle:'rain', primordialsea:'rain', drought:'sun', desolateland:'sun', sandstream:'sand', snowwarning:'snow'};
const weatherMove = {raindance:'rain', sunnyday:'sun', sandstorm:'sand', snowscape:'snow', chillyreception:'snow'};
const weatherBenefit = {rain:new Set(['swiftswim','raindish','dryskin','hydration']), sun:new Set(['chlorophyll','solarpower','harvest','protosynthesis']), sand:new Set(['sandrush','sandforce','sandveil']), snow:new Set(['slushrush','icebody','snowcloak'])};
const weatherMoveBenefit = {rain:new Set(['thunder','hurricane','electroshot','weatherball']), sun:new Set(['solarbeam','solarblade','weatherball','growth','hydrosteam']), sand:new Set(['weatherball']), snow:new Set(['blizzard','auroraveil','weatherball'])};
const terrainAbility = {grassysurge:'grassy', psychicsurge:'psychic', electricsurge:'electric', mistysurge:'misty'};
const terrainMove = {grassyterrain:'grassy', psychicterrain:'psychic', electricterrain:'electric', mistyterrain:'misty'};
const issue = (code, message, path = '') => ({code, message, path, severity:'error'});
const spreadValues = spread => Array.isArray(spread) ? spread[1] : spread?.evs || spread?.statPoints;
const spreadNature = spread => Array.isArray(spread) ? spread[0] : spread?.nature;
const sourceMask = row => Number(Array.isArray(row) ? row[3] : row?.sourceMask) || 0;
const sourceWeight = row => Number(Array.isArray(row) ? row[2] : row?.weight) || 0;
const spreadKey = (nature, values) => `${id(nature)}:${Array.isArray(values) ? values.join('/') : ''}`;
const sameMoves = (first, second) => Array.isArray(first) && Array.isArray(second) && first.length === second.length && first.map(id).sort().join('|') === second.map(id).sort().join('|');

export function createValidator({poolData, metadata, evidence = null} = {}) {
  if (!Array.isArray(poolData?.pokemon) || !metadata?.pokedex || !metadata?.learnsets || !metadata?.moves || !metadata?.items) throw new TypeError('Independent validation requires the frozen pool, exact form metadata, and Champions learnsets.');
  const dex = metadata.pokedex, moves = metadata.moves, items = metadata.items, abilities = metadata.abilities || {};
  const rows = new Map(poolData.pokemon.map(row => [id(row.species), row]));
  const rules = metadata.statRules || {};
  if (rules.perStatMaximum !== 32 || rules.totalMaximum !== 66 || rules.ivs !== 31 || rules.level !== 50) throw new TypeError('Unsupported or missing Champions stat rules.');
  const compiled = new WeakMap();
  const isMega = row => /(?:^|-)Mega(?:-[XYZ])?$/.test(dex[id(row?.species)]?.forme || row?.species || '');
  const canonicalSpecies = name => dex[id(name)]?.name || String(name || '');
  const canonicalItem = name => items[id(name)]?.name || String(name || '');
  const entryName = row => {
    const form = dex[id(row.species)] || {};
    return canonicalSpecies(typeof form.battleOnly === 'string' ? form.battleOnly : isMega(row) ? form.changesFrom || form.baseSpecies : row.species);
  };
  const resolve = set => rows.get(id(typeof set === 'string' ? set : set?.pokemon?.species || set?.species));
  const natureOf = set => natureNames.get(id(spreadNature(set?.spread) || set?.nature));
  const pointsOf = set => {
    const points = spreadValues(set?.spread) || set?.statPoints || set?.evs;
    return Array.isArray(points) ? points : points && typeof points === 'object' ? stats.map(stat => points[stat] ?? 0) : null;
  };
  function learnsetFor(row) {
    const form = dex[id(row.species)] || {};
    for (const candidate of [row.species, entryName(row), form.changesFrom, form.baseSpecies]) {
      const found = metadata.learnsets[id(candidate)]?.learnset;
      if (found && Object.keys(found).length) return found;
    }
    return null;
  }
  function support(row) {
    let data = compiled.get(row);
    if (data) return data;
    data = {moves:new Map(), items:new Map(), abilities:new Map(), entryAbilities:new Map(), spreads:new Map(), learnset:learnsetFor(row)};
    for (const field of ['moves', 'items', 'abilities']) for (const component of row[field] || []) data[field].set(id(component.name), component);
    for (const component of row.preMegaAbilities || []) data.entryAbilities.set(id(component.name), component);
    for (const spread of row.spreads || []) data.spreads.set(spreadKey(spreadNature(spread), spreadValues(spread)), spread);
    for (const core of row.builds || []) {
      for (const move of core.moves || []) if (!data.moves.has(id(move))) data.moves.set(id(move), {name:move, sourceMask:4, weight:0, recordedCore:true});
      for (const [field, value] of [['items', core.item], ['abilities', core.ability]]) if (value && !data[field].has(id(value))) data[field].set(id(value), {name:value, sourceMask:4, weight:0, recordedCore:true});
      // Full exact spreads may only be used when explicitly present in the core.
      const values = spreadValues(core.spread) || core.statPoints;
      if (Array.isArray(values) && values.length === 6 && core.nature) data.spreads.set(spreadKey(core.nature, values), [core.nature, values, 0, 4]);
    }
    compiled.set(row, data);
    return data;
  }
  function stoneTarget(item, entry) {
    const mapping = items[id(item)]?.megaStone;
    return typeof mapping === 'string' ? mapping : mapping && typeof mapping === 'object' ? mapping[entry] : null;
  }
  function validateSet(set) {
    const out = [];
    if (!set || typeof set !== 'object') return [issue('set.invalid', 'A set must be an object.')];
    const suppliedName = set.pokemon?.species || set.species;
    const row = resolve(set);
    if (!row) {
      if (id(suppliedName) === 'floette') return [issue('form.floette', 'Use Floette-Eternal; ordinary Floette is not the entry form in this snapshot.', 'pokemon.species')];
      return [issue('form.unsupported', `No supported snapshot row for ${suppliedName || 'the selected form'}.`, 'pokemon.species')];
    }
    const form = dex[id(row.species)], entry = entryName(row), entryForm = dex[id(entry)], mega = isMega(row), data = support(row);
    if (!form || !entryForm) return [issue('form.metadata', `Exact entry and battle-form metadata is missing for ${row.species}.`, 'pokemon.species')];
    if (form.isNonstandard || entryForm.isNonstandard) out.push(issue('form.unavailable', `${row.species} is unavailable in the retained Champions format metadata.`, 'pokemon.species'));
    if (row.available === false) out.push(issue('source.incomplete', `${row.species} lacks a complete supported option pool.`, 'pokemon.species'));
    if (!mega && form.battleOnly) out.push(issue('form.battle_only', `${row.species} cannot be selected as an entry form.`, 'pokemon.species'));
    for (const [path, value] of [['pokemon.pasteSpecies', set.pokemon?.pasteSpecies], ['entrySpecies', set.entrySpecies]]) if (value != null && id(value) !== id(entry)) out.push(issue('form.entry_mismatch', `${row.species} must enter battle as ${entry}.`, path));
    if (typeof set.pokemon?.megaOnly === 'boolean' && set.pokemon.megaOnly !== mega) out.push(issue('form.mega_flag', 'The supplied Mega flag disagrees with exact form metadata.', 'pokemon.megaOnly'));
    if (set.pokemon?.dexNum != null && Number(set.pokemon.dexNum) !== form.num) out.push(issue('form.number', 'The supplied species number disagrees with form metadata.', 'pokemon.dexNum'));

    const held = items[id(set.item)];
    if (!held || held.isNonstandard) out.push(issue('item.illegal', `The item ${set.item || '(missing)'} is not available in this Champions snapshot.`, 'item'));
    else {
      if (!data.items.has(id(set.item))) out.push(issue('item.unsupported', `${held.name} has no retained source support for ${row.species}.`, 'item'));
      if (mega) {
        if (id(stoneTarget(held.name, entry)) !== id(row.species) || id(form.requiredItem) !== id(held.name)) out.push(issue('form.stone', `${row.species} requires its exact entry-form Mega Stone mapping.`, 'item'));
      } else if (held.megaStone || held.megaEvolves) out.push(issue('form.unrepresented_mega', 'A held Mega Stone must be represented by its corresponding Mega form row.', 'item'));
    }
    const knownEntryAbilities = new Set(Object.values(entryForm.abilities || {}).map(id));
    if (!knownEntryAbilities.has(id(set.ability))) out.push(issue('ability.illegal', `${set.ability || '(missing)'} is not an entry-form ability of ${entry}.`, 'ability'));
    else if (!mega && !data.abilities.has(id(set.ability))) out.push(issue('ability.unsupported', `${set.ability} has no retained source support for ${row.species}.`, 'ability'));
    if (!abilities[id(set.ability)]) out.push(issue('ability.metadata', 'The ability has no canonical metadata record.', 'ability'));

    const chosenMoves = Array.isArray(set.moves) ? set.moves : [];
    if (id(row.species) === 'ditto') {
      if (chosenMoves.length !== 1 || id(chosenMoves[0]) !== 'transform') out.push(issue('moves.ditto', 'The builder represents Ditto with its sole supported move, Transform.', 'moves'));
    } else if (chosenMoves.length !== 4) out.push(issue('moves.count', 'Builder policy requires four moves for this Pokémon.', 'moves'));
    if (new Set(chosenMoves.map(id)).size !== chosenMoves.length) out.push(issue('moves.duplicate', 'A set cannot contain duplicate moves.', 'moves'));
    if (!data.learnset) out.push(issue('moves.learnset_missing', `Exact Champions learnset metadata is missing for ${row.species}.`, 'moves'));
    chosenMoves.forEach((name, index) => {
      const move = moves[id(name)], path = `moves[${index}]`;
      if (!move || move.isNonstandard) out.push(issue('move.illegal', `${name} is not an available Champions move.`, path));
      else {
        if (data.learnset && !Object.hasOwn(data.learnset, id(name))) out.push(issue('move.learnset', `${entry} cannot learn ${move.name} in the exact Champions learnset.`, path));
        if (!data.moves.has(id(name))) out.push(issue('move.unsupported', `${move.name} has no retained source support for ${row.species}.`, path));
      }
    });

    const nature = natureOf(set), points = pointsOf(set);
    if (!nature) out.push(issue('spread.nature', 'A recognized nature is required.', 'spread.nature'));
    const scale = set.spread?.statScale || set.statScale;
    if (scale && scale !== 'champions-sp') out.push(issue('spread.scale', 'Spreads must use native Champions stat points.', 'spread.statScale'));
    const validPoints = Array.isArray(points) && points.length === 6 && points.every(value => Number.isInteger(value) && value >= 0 && value <= rules.perStatMaximum);
    if (!validPoints) out.push(issue('spread.bounds', 'Use six integer stat points, each between 0 and 32.', 'spread.evs'));
    else {
      if (points.reduce((total, value) => total + value, 0) > rules.totalMaximum) out.push(issue('spread.total', 'Champions permits at most 66 total stat points.', 'spread.evs'));
      if (nature && !data.spreads.has(spreadKey(nature, points))) out.push(issue('spread.unsupported', 'This exact nature and stat-point allocation is absent from retained source evidence.', 'spread'));
    }
    if (set.level != null && Number(set.level) !== rules.level) out.push(issue('stats.level', 'This builder uses adjusted level 50.', 'level'));
    if (set.ivs != null) {
      const ivs = Array.isArray(set.ivs) ? set.ivs : stats.map(stat => set.ivs?.[stat] ?? rules.ivs);
      if (ivs.length !== 6 || ivs.some(value => value !== rules.ivs)) out.push(issue('stats.ivs', 'Champions uses fixed 31 IVs for every stat.', 'ivs'));
    }
    if (set.teraType || set.gigantamax) out.push(issue('mechanic.unsupported', 'Terastallization and Gigantamax are not part of this Champions snapshot.', set.teraType ? 'teraType' : 'gigantamax'));
    return out.concat(setSynergyIssues(set, metadata));
  }

  function mechanicalProfile(set, context = {}) {
    const row = resolve(set);
    if (!row) return null;
    const form = dex[id(row.species)] || {}, mega = isMega(row), chosen = Array.isArray(set.moves) ? set.moves : [], points = pointsOf(set), nature = natureOf(set);
    const battleAbilities = mega ? Object.values(form.abilities || {}) : [set.ability];
    const active = new Set(battleAbilities.map(id)), allAbilities = new Set([...active, id(set.ability)]);
    const weather = new Set([...allAbilities].map(ability => weatherAbility[ability]).filter(Boolean));
    const terrain = new Set([...allAbilities].map(ability => terrainAbility[ability]).filter(Boolean));
    for (const move of chosen) {
      if (weatherMove[id(move)]) weather.add(weatherMove[id(move)]);
      if (terrainMove[id(move)]) terrain.add(terrainMove[id(move)]);
    }
    const benefits = new Set();
    for (const kind of Object.keys(weatherBenefit)) {
      if ([...active].some(ability => weatherBenefit[kind].has(ability))) benefits.add(kind);
      if (chosen.some(name => weatherMoveBenefit[kind].has(id(name)))) benefits.add(kind);
      if (chosen.some(name => moves[id(name)]?.category !== 'Status' && moves[id(name)]?.type === (kind === 'rain' ? 'Water' : kind === 'sun' ? 'Fire' : null))) benefits.add(kind);
      if (kind === 'sand' && form.types?.includes('Rock') || kind === 'snow' && form.types?.includes('Ice')) benefits.add(kind);
    }
    const baseSpeed = Number(form.baseStats?.spe), speedPoints = points?.[5];
    const statSpeed = Number.isFinite(baseSpeed) && Number.isFinite(speedPoints) ? Math.floor((baseSpeed + speedPoints + 20) * (speedUp.has(nature) ? 110 : speedDown.has(nature) ? 90 : 100) / 100) : null;
    // The printed stat excludes held-item and conditional field modifiers.
    // Starting effective Speed is evaluated before stat stages/Tailwind/status;
    // weather doubles Speed only when that weather is explicitly in context.
    const itemActive = !active.has('klutz'), item = id(set.item);
    let speedModifier = itemActive && item === 'choicescarf' ? 1.5 : itemActive && item === 'ironball' ? .5 : 1;
    if ([...active].some(ability => weatherSpeedAbility[ability] && weatherSpeedAbility[ability] === context.weather)) speedModifier *= 2;
    if (active.has('surgesurfer') && context.terrain === 'electric') speedModifier *= 2;
    const speed = statSpeed == null ? null : Math.floor(statSpeed * speedModifier);
    return {
      species:row.species, entrySpecies:entryName(row), battleSpecies:row.species, mega,
      speciesClauseKey:String(form.num), item:id(set.item),
      entryAbility:set.ability, battleAbilities, types:[...(form.types || [])],
      weather:[...weather], terrain:[...terrain], weatherBenefits:[...benefits],
      trickRoom:chosen.some(name => id(name) === 'trickroom'), tailwind:chosen.some(name => id(name) === 'tailwind'),
      slowAttacker:speed != null && speed <= 95 && speedPoints <= 8 && !speedUp.has(nature) && item !== 'choicescarf' && chosen.some(name => ['Physical', 'Special'].includes(moves[id(name)]?.category)),
      speed, actualSpeed:speed, statSpeed, baseSpeed,
    };
  }

  function validateTeam(team, preferences = {}) {
    if (!Array.isArray(team)) return [issue('team.invalid', 'A team must be an array.', 'team')];
    const out = [];
    if (team.length !== 6) out.push(issue('team.size', 'This builder produces exactly six Pokémon.', 'team'));
    team.forEach((set, index) => out.push(...validateSet(set).map(error => ({...error, path:`team[${index}]${error.path ? `.${error.path}` : ''}`}))));
    const fieldProfiles = team.map(set => mechanicalProfile(set)).filter(Boolean);
    const selectedWeather = [...new Set(fieldProfiles.flatMap(profile => profile.weather))];
    const selectedTerrain = [...new Set(fieldProfiles.flatMap(profile => profile.terrain))];
    const speedWeather = Object.hasOwn(weatherBenefit, preferences.weather || '') ? preferences.weather : selectedWeather.length === 1 ? selectedWeather[0] : null;
    const speedTerrain = selectedTerrain.length === 1 ? selectedTerrain[0] : null;
    const profiles = team.map(set => mechanicalProfile(set, {weather:speedWeather, terrain:speedTerrain})).filter(Boolean), species = new Set(), held = new Set();
    for (const [index, set] of team.entries()) {
      const profile = mechanicalProfile(set);
      if (!profile) continue;
      if (species.has(profile.speciesClauseKey)) out.push(issue('team.species_clause', `${profile.species} duplicates a species number already on the team.`, `team[${index}].pokemon.species`));
      species.add(profile.speciesClauseKey);
      if (profile.item && held.has(profile.item)) out.push(issue('team.item_clause', `${set.item} is already held by another team member.`, `team[${index}].item`));
      held.add(profile.item);
    }
    const megaCount = profiles.filter(profile => profile.mega).length;
    if (megaCount < 1 || megaCount > 2) out.push(issue('team.mega_policy', 'Builder policy requires one or two Mega candidates.', 'team'));
    for (const anchor of preferences.pokemon || []) {
      const target = typeof anchor === 'string' ? anchor : anchor?.species;
      if (!team.some(set => id(set.pokemon?.species || set.species) === id(target))) out.push(issue('preference.pokemon', `The requested Pokémon ${target} is missing.`, 'preferences.pokemon'));
    }
    for (const move of preferences.moves || []) if (!team.some(set => set.moves?.some(name => id(name) === id(move)))) out.push(issue('preference.move', `The requested move ${move} is missing.`, 'preferences.moves'));
    const weather = preferences.weather;
    if (weather && weather !== 'any') {
      if (!Object.hasOwn(weatherBenefit, weather)) out.push(issue('preference.weather_unknown', 'Unknown weather preference.', 'preferences.weather'));
      else {
        if (!profiles.some(profile => profile.weather.includes(weather))) out.push(issue('preference.weather_setter', `A selected ability or move must actually set ${weather}.`, 'preferences.weather'));
        if (profiles.filter(profile => profile.weatherBenefits.includes(weather)).length < 2) out.push(issue('preference.weather_beneficiaries', `Builder weather policy requires at least two selected sets that benefit from ${weather}.`, 'preferences.weather'));
        if (profiles.some(profile => profile.weather.some(other => other !== weather))) out.push(issue('preference.weather_conflict', 'A selected ability or move sets conflicting weather.', 'preferences.weather'));
      }
    }
    const speed = preferences.speed;
    if (speed === 'trickroom' || speed === 'trick-room' || speed === 'trick_room') {
      if (!profiles.some(profile => profile.trickRoom)) out.push(issue('preference.trick_room', 'The selected moves must include Trick Room.', 'preferences.speed'));
      if (profiles.filter(profile => profile.slowAttacker).length < 2) out.push(issue('preference.slow_attackers', 'Builder Trick Room policy requires at least two attackers with effective starting Speed at most 95, at most 8 Speed points, no Speed-raising nature, and no Choice Scarf.', 'preferences.speed'));
    } else if (speed === 'tailwind' && !profiles.some(profile => profile.tailwind)) out.push(issue('preference.tailwind', 'The selected moves must include Tailwind.', 'preferences.speed'));
    return out.concat(teamSynergy(team,metadata).issues);
  }

  function componentEvidence(row, component, field, useEntry = false) {
    if (!component) return {tier:'unsupported', sourceMask:0, frequency:null};
    const bit = sourceMask(component), source = bit & 1 ? '1500' : bit & 2 ? '0' : bit & 4 ? 'seed' : null;
    const evidenceSpecies = useEntry ? entryName(row) : row.species;
    const sourceInfo = evidence?.species?.[evidenceSpecies]?.sources?.[source];
    const total = sourceInfo?.fieldTotals?.[field], appearances = sourceInfo?.weightedAppearances;
    const empirical = source === '1500' || source === '0';
    return {
      tier:bit & 1 ? 'observed1500' : bit & 2 ? 'observedAllLadder' : bit & 4 ? 'legacyArchive' : bit & 8 ? 'canonicalEntryAbility' : 'unsupported',
      sourceMask:bit, weightSource:source, evidenceSpecies,
      rawFieldWeight:empirical && total > 0 ? sourceWeight(component) * total : null,
      perAppearanceRate:empirical && total > 0 && appearances > 0 ? sourceWeight(component) * total / appearances : null,
      rawAppearances:empirical ? sourceInfo?.rawAppearances ?? null : null,
    };
  }
  function evidenceForSet(set) {
    const row = resolve(set);
    if (!row) return {tier:'unsupported', fullJoint:false};
    const data = support(row), mega = isMega(row), entryAbility = mega ? data.entryAbilities.get(id(set.ability)) || {name:set.ability, sourceMask:8, weight:0} : data.abilities.get(id(set.ability));
    const matched = (row.builds || []).flatMap((core, index) => id(core.ability) === id(set.ability) && id(core.item) === id(set.item) && id(core.nature) === id(natureOf(set)) && sameMoves(core.moves, set.moves) ? [index] : []);
    return {
      tier:matched.length ? 'recordedCore' : 'generatedMarginals', fullJoint:false, recordedCoreIndices:matched,
      explanation:matched.length ? 'The retained core matches; its exact associated stat spread was not jointly recorded.' : 'Each choice is checked separately against source evidence; this combination is not claimed to have been observed as a complete set.',
      components:{
        ability:componentEvidence(row, entryAbility, 'abilities', mega), item:componentEvidence(row, data.items.get(id(set.item)), 'items'),
        moves:(set.moves || []).map(name => ({name, ...componentEvidence(row, data.moves.get(id(name)), 'moves')})),
        spread:componentEvidence(row, data.spreads.get(spreadKey(natureOf(set), pointsOf(set))), 'spreads'),
      },
    };
  }

  function exportTeam(team) {
    if (!Array.isArray(team)) throw new TypeError('A team must be an array.');
    return team.map(set => {
      const row = resolve(set);
      if (!row || validateSet(set).length) throw new TypeError('Cannot export an unsupported or invalid set.');
      const points = pointsOf(set);
      return [`${entryName(row)} @ ${canonicalItem(set.item)}`, `Ability: ${abilities[id(set.ability)]?.name || set.ability}`, 'Level: 50', `EVs: ${points.map((value, index) => value ? `${value} ${statLabels[index]}` : null).filter(Boolean).join(' / ') || '0 HP'}`, `${natureOf(set)} Nature`, ...set.moves.map(name => `- ${moves[id(name)]?.name || name}`)].join('\n');
    }).join('\n\n');
  }
  function parseExport(text) {
    const team = [], out = [];
    if (typeof text !== 'string' || !text.trim()) return {team, issues:[issue('export.empty', 'The team export is empty.', 'export')]};
    const blocks = text.replace(/\r/g, '').trim().split(/\n\s*\n/);
    for (const [index, block] of blocks.entries()) {
      const lines = block.split('\n').map(line => line.trim()).filter(Boolean), header = lines.shift();
      const at = header.lastIndexOf(' @ ');
      let name = (at >= 0 ? header.slice(0, at) : header).replace(/\s+\([MF]\)$/, '').trim();
      const nicknameSpecies = name.match(/\(([^()]+)\)$/);
      if (nicknameSpecies) name = nicknameSpecies[1];
      const item = at >= 0 ? header.slice(at + 3).trim() : '';
      const actualEntry = canonicalSpecies(name), target = stoneTarget(item, actualEntry);
      let row = rows.get(id(target || actualEntry));
      if (id(name) === 'floette') out.push(issue('export.floette', 'The export must name Floette-Eternal explicitly.', `team[${index}].species`));
      if (row && isMega(row) && id(name) === id(row.species)) out.push(issue('export.battle_form', `Export ${entryName(row)}, the entry form, instead of ${row.species}.`, `team[${index}].species`));
      if (target && (!row || id(entryName(row)) !== id(actualEntry))) out.push(issue('export.stone_mapping', 'The export entry form does not match the held Mega Stone mapping.', `team[${index}].item`));
      const set = {pokemon:{species:row?.species || actualEntry, ...(row ? {pasteSpecies:entryName(row), megaOnly:isMega(row)} : {})}, item:canonicalItem(item), ability:'', level:50, moves:[], spread:{nature:'', evs:[0, 0, 0, 0, 0, 0], statScale:'champions-sp'}};
      let hadSpread = false, hadNature = false;
      const duplicateFields = new Set();
      for (const line of lines) {
        if (line.startsWith('- ')) { set.moves.push(moves[id(line.slice(2))]?.name || line.slice(2)); continue; }
        let match = line.match(/^(Ability|Level|EVs|SP|IVs|Tera Type):\s*(.*)$/i);
        if (match) {
          const field = match[1].toLowerCase(), value = match[2];
          if (duplicateFields.has(field)) out.push(issue('export.duplicate_field', `Repeated ${match[1]} field.`, `team[${index}]`));
          duplicateFields.add(field);
          if (field === 'ability') set.ability = abilities[id(value)]?.name || value;
          else if (field === 'level') set.level = /^\d+$/.test(value) ? Number(value) : NaN;
          else if (field === 'tera type') set.teraType = value;
          else {
            const values = field === 'ivs' ? [31, 31, 31, 31, 31, 31] : [0, 0, 0, 0, 0, 0], seen = new Set();
            for (const part of value.split('/')) {
              const pair = part.trim().match(/^(\d+)\s+(HP|Atk|Def|SpA|SpD|Spe)$/i), statIndex = pair ? stats.indexOf(pair[2].toLowerCase()) : -1;
              if (!pair || statIndex < 0 || seen.has(statIndex)) out.push(issue('export.stats', `Malformed or repeated stat component: ${part.trim()}.`, `team[${index}]`));
              else { values[statIndex] = Number(pair[1]); seen.add(statIndex); }
            }
            if (field === 'ivs') set.ivs = values;
            else { if (hadSpread) out.push(issue('export.duplicate_spread', 'Only one native stat allocation is allowed.', `team[${index}].spread`)); set.spread.evs = values; hadSpread = true; }
          }
        } else if ((match = line.match(/^([A-Za-z]+) Nature$/))) {
          if (hadNature) out.push(issue('export.duplicate_nature', 'Only one nature is allowed.', `team[${index}].spread.nature`));
          set.spread.nature = natureNames.get(id(match[1])) || match[1]; hadNature = true;
        } else out.push(issue('export.unknown_line', `Unsupported export line: ${line}.`, `team[${index}]`));
      }
      if (!hadSpread) out.push(issue('export.spread_missing', 'An explicit native Champions stat allocation is required.', `team[${index}].spread`));
      team.push(set);
    }
    return {team, issues:out};
  }
  function validateExport(text, preferences = {}) { const result = parseExport(text); return [...result.issues, ...validateTeam(result.team, preferences)]; }
  function roundTrip(team) {
    let text;
    try { text = exportTeam(team); }
    catch (error) { return {ok:false, issues:[issue('export.invalid_input', error.message, 'team')], text:'', team:[]}; }
    const parsed = parseExport(text), out = [...parsed.issues];
    const signature = set => JSON.stringify([id(set.pokemon?.species || set.species), id(set.item), id(set.ability), set.moves?.map(id), natureOf(set), pointsOf(set), Number(set.level ?? 50)]);
    team.forEach((set, index) => { if (signature(set) !== signature(parsed.team[index])) out.push(issue('export.round_trip', 'A semantic set field changed through export and import.', `team[${index}]`)); });
    return {ok:out.length === 0, issues:out, text, team:parsed.team};
  }

  return {validateSet, validateTeam, parseExport, validateExport, exportTeam, roundTrip, evidenceForSet, mechanicalProfile};
}
