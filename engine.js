/* Pure Champions builder. Source marginals are components, never joint sets. */
import {fieldRequirements, requiredCompanions, setSynergyIssues, moveSynergyWeight, teamSynergy} from './synergy.js';
const id = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const copy = value => JSON.parse(JSON.stringify(value));
const weight = row => Math.max(0, Number(Array.isArray(row) ? row[2] : row?.weight) || 0);
const mask = row => Number(Array.isArray(row) ? row[3] : row?.sourceMask) || 0;
const values = row => Array.isArray(row) ? row[1] : row?.evs || row?.statPoints;
const nature = row => Array.isArray(row) ? row[0] : row?.nature;
const spreadKey = row => `${nature(row)}:${(values(row) || []).join('/')}`;
const WEATHER = {rain:'Rain', sun:'Sun', sand:'Sand', snow:'Snow'};
const WEATHER_ABILITY = {drizzle:'rain', primordialsea:'rain', drought:'sun', desolateland:'sun', sandstream:'sand', snowwarning:'snow'};
const WEATHER_MOVE = {raindance:'rain', sunnyday:'sun', sandstorm:'sand', snowscape:'snow', chillyreception:'snow'};
const WEATHER_DEPENDENT = {swiftswim:'rain', chlorophyll:'sun', solarpower:'sun', sandrush:'sand', slushrush:'snow'};
const WEATHER_BENEFIT = {rain:new Set(['swiftswim','raindish','dryskin','hydration']), sun:new Set(['chlorophyll','solarpower','harvest','protosynthesis']), sand:new Set(['sandrush','sandforce','sandveil']), snow:new Set(['slushrush','icebody','snowcloak'])};
const TERRAIN_ABILITY = {grassysurge:'grassy', psychicsurge:'psychic', electricsurge:'electric', mistysurge:'misty'};
const TERRAIN_MOVE = {grassyterrain:'grassy', psychicterrain:'psychic', electricterrain:'electric', mistyterrain:'misty'};
const TERRAIN_SEED = {grassyseed:'grassy', psychicseed:'psychic', electricseed:'electric', mistyseed:'misty'};
const PROTECT = new Set(['protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark','obstruct']);
const SUPPORT = new Set(['fakeout','followme','ragepowder','helpinghand','partingshot','snarl','willowisp','thunderwave','encore','taunt','wideguard','quickguard','reflect','lightscreen','auroraveil','lifedew','healpulse','yawn','coaching','faketears','charm','instruct','decorate','chillyreception','pollenpuff']);
for (const m of ['leechseed','imprison','trickortreat','forestscurse','disable','torment','spite','meanlook','perishsong','haze','clearsmog','roar','whirlwind','knockoff','brickbreak','trick','switcheroo','entrainment','skillswap','soak','simplebeam','worryseed','gastroacid','aromatherapy','healbell','wish','batonpass']) SUPPORT.add(m);
const SUPPORT_ABILITY = new Set(['intimidate','friendguard','prankster','hospitality','healer','armortail','queenlymajesty']);
const SETUP_PROTECTION = new Set(['fakeout','followme','ragepowder','wideguard','quickguard']);
const SOFT_SPEED = new Set(['icywind','electroweb','thunderwave','nuzzle','scaryface','bulldoze','lowsweep','rocktomb','glare','stringshot']);
const SETUP = new Set(['swordsdance','bulkup','bellydrum','dragondance','coil','honeclaws','nastyplot','tailglow','calmmind','quiverdance','irondefense','acidarmor','shellsmash','victorydance']);
const NON_OWN_ATTACK = new Set(['bodypress','foulplay','seismictoss','nightshade','superfang','ruination','naturesmadness','endeavor','finalgambit','counter','mirrorcoat','metalburst','comeuppance']);
const UTILITY_DAMAGE = new Set(['fakeout','quickattack','feint','nuzzle','rapidspin','snarl','icywind','electroweb','strugglebug','bulldoze','uturn','flipturn','rocktomb','lowsweep']);
const DISPOSAL = new Set(['fling','trick','switcheroo']);
const SELF_DROP = new Set(['closecombat','superpower','leafstorm','overheat','dracometeor','headlongrush','dragonascent','armorcannon','clangingscales','spinout','hammerarm','icehammer','vcreate','shellsmash']);
const ATTACK_DOWN = new Set(['Bold','Timid','Modest','Calm']);
const SPECIAL_DOWN = new Set(['Adamant','Impish','Jolly','Careful']);
const DEFENSE_DOWN = new Set(['Lonely','Hasty','Mild','Gentle']);
const SPEED_UP = new Set(['Timid','Jolly','Hasty','Naive']);
const SPEED_DOWN = new Set(['Brave','Relaxed','Quiet','Sassy']);
const NATURES = new Set(['Hardy','Lonely','Brave','Adamant','Naughty','Bold','Docile','Relaxed','Impish','Lax','Timid','Hasty','Serious','Jolly','Naive','Modest','Mild','Quiet','Bashful','Rash','Calm','Gentle','Sassy','Careful','Quirky']);
const TYPE_ITEM = {silkscarf:'Normal', charcoal:'Fire', mysticwater:'Water', magnet:'Electric', miracleseed:'Grass', nevermeltice:'Ice', blackbelt:'Fighting', poisonbarb:'Poison', softsand:'Ground', sharpbeak:'Flying', twistedspoon:'Psychic', silverpowder:'Bug', hardstone:'Rock', spelltag:'Ghost', dragonfang:'Dragon', blackglasses:'Dark', metalcoat:'Steel', fairyfeather:'Fairy'};
const listText = entries => entries.length < 2 ? entries.join('') : entries.length === 2 ? entries.join(' and ') : `${entries.slice(0,-1).join(', ')}, and ${entries.at(-1)}`;
const ISSUE = (code, message, path) => ({code, message, ...(path ? {path} : {}), severity:'error'});

export function createEngine({poolData, metadata, evidence = null, seed} = {}) {
  if (!Array.isArray(poolData?.pokemon) || !metadata?.pokedex || !metadata?.moves) throw new Error('The observed pool and game metadata are required.');
  const dex = metadata.pokedex, moveDex = metadata.moves, abilityDex = metadata.abilities || {}, itemDex = metadata.items || {};
  let randomState = 0, seeded = seed != null;
  function resetSeed(value) { seeded = value != null; randomState = (Number(value) || 0) >>> 0; }
  resetSeed(seed);
  function random() { if (!seeded) return Math.random(); let t = randomState += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  const canonicalSpecies = name => id(name) === 'floette' ? 'Floette-Eternal' : (dex[id(name)]?.name || String(name || ''));
  const canonicalMove = name => moveDex[id(name)]?.name || String(name || '');
  const canonicalAbility = name => abilityDex[id(name)]?.name || String(name || '');
  const canonicalItem = name => itemDex[id(name)]?.name || String(name || '');
  const mega = p => Boolean(p?.megaOnly || /-Mega(?:-[XYZ])?$/.test(p?.species || ''));
  function entrySpecies(p) { const name = typeof p === 'string' ? p : p.species, d = dex[id(name)]; if (!/-Mega(?:-[XYZ])?$/.test(name)) return canonicalSpecies(name); return canonicalSpecies(typeof d?.battleOnly === 'string' ? d.battleOnly : d?.changesFrom || name.replace(/-Mega(?:-[XYZ])?$/, '')); }
  function displayName(p) { const name = typeof p === 'string' ? p : p.species; return name === 'Floette-Mega' ? 'Mega Floette-Eternal' : name.replace(/^(.+)-Mega(?:-([XYZ]))?$/, (_, base, variant) => `Mega ${base}${variant ? ` ${variant}` : ''}`); }
  const knownAbilities = name => Object.values(dex[id(name)]?.abilities || {}).filter(x => typeof x === 'string');
  const legalItem = name => Boolean(itemDex[id(name)] && !itemDex[id(name)].isNonstandard);
  const isStone = name => Boolean(itemDex[id(name)]?.megaStone || itemDex[id(name)]?.megaEvolves);
  const pool = poolData.pokemon.map(row => {
    const p = {...row, species:canonicalSpecies(row.species)};
    p.megaOnly = mega(p); p.baseSpecies = p.megaOnly ? entrySpecies(p) : p.species; p.pasteSpecies = p.baseSpecies;
    p.dexNum = dex[id(p.species)]?.num || row.dexNum; p.types = [...(dex[id(p.species)]?.types || [])];
    p.megaStone = p.megaOnly ? canonicalItem(dex[id(p.species)]?.requiredItem || row.megaStone || '') : null;
    for (const key of ['moves','items','abilities','preMegaAbilities']) p[key] = (row[key] || []).map(r => ({...r, name:key === 'moves' ? canonicalMove(r.name) : key === 'items' ? canonicalItem(r.name) : canonicalAbility(r.name)}));
    p.spreads = row.spreads || []; p.builds = row.builds || [];
    return p;
  });
  const byName = new Map(pool.map(p => [id(p.species), p]));
  const aliases = new Map();
  for (const p of pool) for (const name of [p.species, displayName(p), ...(p.species === 'Floette-Eternal' ? ['Floette'] : []), ...(p.species === 'Floette-Mega' ? ['Mega Floette'] : [])]) aliases.set(id(name), p);
  const resolve = value => typeof value === 'string' ? aliases.get(id(value)) : byName.get(id(value?.species || value?.pokemon?.species));
  const speciesKey = p => String(dex[id(p.species)]?.num || p.dexNum || id(dex[id(p.species)]?.baseSpecies || p.baseSpecies));
  const records = new WeakMap(), cdfs = new WeakMap(), inspected = new WeakMap();
  const isObserved = row => Boolean(mask(row) & 3) && weight(row) > 0;
  function observedUsage(p) {
    const order = p.statSourceCutoff === 0 ? ['allLadderUsage','usage','usage1500'] : ['usage1500','usage','allLadderUsage'];
    for (const key of order) if (p[key] != null && Number.isFinite(Number(p[key])) && Number(p[key]) >= 0) return Number(p[key]);
    return 0;
  }
  const maxUsage = Math.max(...pool.map(observedUsage), 1e-9);
  function usageWeight(p, m = .5) { return Math.pow(Math.max(observedUsage(p) / maxUsage, 1e-6), 2 * clamp(m, 0, 1) ** 2); }
  function optionRate(p, row, kind) {
    const bit = mask(row), source = bit & 1 ? '1500' : bit & 2 ? '0' : null;
    if (!source) return 0;
    const e = evidence?.species?.[p.species]?.sources?.[source];
    const total = e?.fieldTotals?.[kind], appearances = e?.weightedAppearances;
    return total > 0 && appearances > 0 ? weight(row) * total / appearances : weight(row) * (kind === 'moves' ? 4 : 1);
  }
  function qualify(p, kind) {
    const floor = kind === 'abilities' ? .01 : kind === 'items' ? .005 : .01;
    return (p[kind] || []).filter(row => isObserved(row) && (kind === 'spreads' || optionRate(p, row, kind) + 1e-12 >= floor));
  }
  function trainedSpread(p, row, selectedAbility) { const v = values(row); return Boolean(v && (v.reduce((a,b) => a+b, 0) >= 60 || id(p.species) === 'ditto' && v[0] >= 30 && (!selectedAbility || id(selectedAbility) === 'imposter'))); }
  function baseAbilityRows(p) {
    if (!p.megaOnly) return qualify(p, 'abilities').filter(r => id(p.species) !== 'pelipper' || id(r.name) === 'drizzle');
    const known = new Set(knownAbilities(p.baseSpecies).map(id));
    let rows = p.preMegaAbilities.filter(r => known.has(id(r.name)));
    const observed = rows.filter(isObserved);
    if (observed.length) return observed.filter(r => weight(r) + 1e-12 >= .01);
    const base = byName.get(id(p.baseSpecies));
    if (base) { rows = qualify(base, 'abilities').filter(r => known.has(id(r.name))); if (rows.length) return rows; }
    return knownAbilities(p.baseSpecies).map(name => ({name, weight:1, sourceMask:8, source:'Canonical entry ability; observed frequency unavailable'}));
  }
  const attack = name => ['Physical','Special'].includes(moveDex[id(name)]?.category);
  const movesOf = set => new Set((set.moves || []).map(id));
  function offensiveProfile(moves) {
    let physical = false, special = false, bodyPress = false;
    for (const name of moves) { const m = id(name); if (m === 'bodypress') bodyPress = true; if (!attack(m) || NON_OWN_ATTACK.has(m) || UTILITY_DAMAGE.has(m)) continue; if (moveDex[m].category === 'Physical') physical = true; else special = true; }
    return {physical, special, bodyPress};
  }
  function spreadCompatible(row, profile) {
    const n = nature(row), v = values(row);
    if (!v || v.length !== 6) return false;
    if (profile.physical && !profile.special && (ATTACK_DOWN.has(n) || v[3] >= 16)) return false;
    if (profile.special && !profile.physical && (SPECIAL_DOWN.has(n) || v[1] >= 16)) return false;
    if (profile.bodyPress && !profile.physical && !profile.special && (DEFENSE_DOWN.has(n) || v[1] >= 16 || v[3] >= 16)) return false;
    return true;
  }
  function actualSpeed(p, row) { const base = Number(dex[id(p.species)]?.baseStats?.spe || 0), n = nature(row); return Math.floor((base + Number(values(row)?.[5] || 0) + 20) * (SPEED_UP.has(n) ? 1.1 : SPEED_DOWN.has(n) ? .9 : 1)); }
  function slowSpread(p, row, multiplier = 1) { return values(row)?.[5] <= 8 && !SPEED_UP.has(nature(row)) && Math.floor(actualSpeed(p,row) * multiplier) <= 95; }
  function speedMultiplier(item, activeAbility, weather = 'any', terrain = null) {
    let multiplier = activeAbility === 'klutz' ? 1 : id(item) === 'choicescarf' ? 1.5 : id(item) === 'ironball' ? .5 : 1;
    if (['swiftswim','chlorophyll','sandrush','slushrush'].includes(activeAbility) && WEATHER_DEPENDENT[activeAbility] === weather) multiplier *= 2;
    if (activeAbility === 'surgesurfer' && terrain === 'electric') multiplier *= 2;
    if (activeAbility === 'unburden' && TERRAIN_SEED[id(item)] && TERRAIN_SEED[id(item)] === terrain) multiplier *= 2;
    return multiplier;
  }
  function normalizeSpread(row) { return {nature:nature(row), evs:[...values(row)], statScale:'champions-sp', weight:weight(row), sourceMask:mask(row)}; }
  function distribution(rows) { let cached = cdfs.get(rows); if (cached) return cached; let total = 0; const cumulative = new Float64Array(rows.length); for (let i = 0; i < rows.length; i++) cumulative[i] = total += weight(rows[i]); cached = {cumulative, total}; cdfs.set(rows, cached); return cached; }
  function pick(rows, weights) {
    if (!rows.length) return null;
    if (weights) { let total = 0; for (const w of weights) total += Math.max(0, w); if (!(total > 0)) return rows[Math.floor(random() * rows.length)]; let cursor = random() * total; for (let i = 0; i < rows.length; i++) if ((cursor -= Math.max(0, weights[i])) < 0) return rows[i]; return rows.at(-1); }
    const {cumulative, total} = distribution(rows); if (!(total > 0)) return rows[Math.floor(random() * rows.length)]; const target = random() * total; let lo = 0, hi = rows.length - 1; while (lo < hi) { const mid = (lo + hi) >>> 1; if (cumulative[mid] > target) hi = mid; else lo = mid + 1; } return rows[lo];
  }
  function record(p) {
    let r = records.get(p); if (r) return r;
    const sourceSpreads = qualify(p, 'spreads');
    const q = {abilities:baseAbilityRows(p), items:qualify(p, 'items').filter(x => legalItem(x.name) && (p.megaOnly ? id(x.name) === id(p.megaStone) : !isStone(x.name))), moves:qualify(p, 'moves'), spreads:sourceSpreads.filter(row => trainedSpread(p, row))};
    const moveMap = new Map(q.moves.map(x => [id(x.name), x]));
    r = {q, sourceSpreads, moveMap, moveIds:new Set(moveMap.keys()), itemIds:new Set(q.items.map(x => id(x.name))), abilityIds:new Set(q.abilities.map(x => id(x.name))), groups:new Map(), signatures:null, key:speciesKey(p), active:p.megaOnly ? knownAbilities(p.species).map(id) : q.abilities.map(a => id(a.name)), entry:q.abilities.map(a => id(a.name)), usage:observedUsage(p), baseSpeed:Number(dex[id(p.species)]?.baseStats?.spe || 0), teammates:new Map(), index:pool.indexOf(p)};
    records.set(p, r);
    r.moveCount = id(p.species) === 'ditto' && r.moveIds.has('transform') ? 1 : 4;
    r.available = q.spreads.length > 0 && q.abilities.length > 0 && q.items.length > 0 && q.moves.length >= r.moveCount && (!p.megaOnly || Boolean(p.megaStone));
    r.types = p.types; r.hasSlow = q.spreads.some(row => slowSpread(p, row, q.items.some(x => id(x.name) === 'ironball') ? .5 : 1));
    r.weather = new Set([...r.entry, ...r.active].map(a => WEATHER_ABILITY[a]).filter(Boolean));
    r.terrain = new Set([...r.entry, ...r.active].map(a => TERRAIN_ABILITY[a]).filter(Boolean));
    r.dependent = new Set(r.active.map(a => WEATHER_DEPENDENT[a]).filter(Boolean));
    r.supportMoves = q.moves.filter(x => SUPPORT.has(id(x.name))); r.protectMoves = q.moves.filter(x => PROTECT.has(id(x.name)));
    r.speedMoves = q.moves.filter(x => id(x.name) === 'tailwind' || id(x.name) === 'trickroom' || SOFT_SPEED.has(id(x.name)));
    r.setupProtectionMoves = q.moves.filter(x => SETUP_PROTECTION.has(id(x.name)));
    r.damageMoves = q.moves.filter(x => { const m = id(x.name); return attack(m) && !UTILITY_DAMAGE.has(m) && (!NON_OWN_ATTACK.has(m) || ['bodypress','foulplay','seismictoss','nightshade'].includes(m)); });
    r.supportAbility = [...r.entry.filter(a => a === 'intimidate'), ...r.active].some(a => SUPPORT_ABILITY.has(a));
    for (const m of r.moveIds) { if (WEATHER_MOVE[m]) r.weather.add(WEATHER_MOVE[m]); if (TERRAIN_MOVE[m]) r.terrain.add(TERRAIN_MOVE[m]); }
    const maxTeam = Math.max(...(p.teammates || []).map(weight), 1e-12); for (const x of p.teammates || []) r.teammates.set(id(x.name), weight(x) / maxTeam);
    return r;
  }
  for (const p of pool) record(p);
  const available = pool.filter(p => record(p).available), ordinary = available.filter(p => !p.megaOnly), megas = available.filter(p => p.megaOnly);
  const speciesWeights = new Map();
  function cachedSpeciesWeights(level) { const k = clamp(Number(level) || 0, 0, 100); if (!speciesWeights.has(k)) { if (speciesWeights.size > 16) speciesWeights.clear(); speciesWeights.set(k, Float64Array.from(pool, p => usageWeight(p, k / 100))); } return speciesWeights.get(k); }
  function qualifiedOptions(p, kind) { return record(resolve(p) || p).q[kind] || []; }
  function abilityRows(p) { return record(resolve(p) || p).q.abilities; }
  function generationEligible(p) { const resolved = resolve(p); return Boolean(resolved && record(resolved).available); }

  function computeFacts(set) {
    const p = resolve(set.pokemon); if (!p) return null;
    const r = record(p), moveIds = new Set((set.moves || []).map(id)), entryAbility = id(set.ability), activeAbility = p.megaOnly ? r.active[0] : entryAbility;
    // Entry effects persist; passive pre-Mega abilities do not remain active.
    const entryEffects = new Set([entryAbility, activeAbility]), weather = new Set(), terrain = new Set(), needsWeather = new Set(), needsTerrain = new Set();
    for (const a of entryEffects) { if (WEATHER_ABILITY[a]) weather.add(WEATHER_ABILITY[a]); if (TERRAIN_ABILITY[a]) terrain.add(TERRAIN_ABILITY[a]); }
    for (const m of moveIds) { if (WEATHER_MOVE[m]) weather.add(WEATHER_MOVE[m]); if (TERRAIN_MOVE[m]) terrain.add(TERRAIN_MOVE[m]); }
    if (WEATHER_DEPENDENT[activeAbility]) needsWeather.add(WEATHER_DEPENDENT[activeAbility]);
    if (moveIds.has('auroraveil')) needsWeather.add('snow');
    if (id(set.item) !== 'powerherb' && (moveIds.has('solarbeam') || moveIds.has('solarblade'))) needsWeather.add('sun');
    if (TERRAIN_SEED[id(set.item)]) needsTerrain.add(TERRAIN_SEED[id(set.item)]);
    for (const need of fieldRequirements(set, metadata)) (need.kind === 'weather' ? needsWeather : needsTerrain).add(need.value);
    const profile = offensiveProfile(set.moves || []), damaging = [...moveIds].filter(attack), strong = damaging.filter(m => !UTILITY_DAMAGE.has(m) && (!NON_OWN_ATTACK.has(m) || ['bodypress','foulplay','seismictoss','nightshade'].includes(m)));
    const stats = values(set.spread) || [0,0,0,0,0,0], base = dex[id(p.species)]?.baseStats || {};
    const pressure = strong.length > 0, bodyPress = moveIds.has('bodypress');
    const winReady = pressure && ((profile.physical && (stats[1] >= 12 || base.atk >= 100)) || (profile.special && (stats[3] >= 12 || base.spa >= 100)) || (bodyPress && (stats[2] >= 12 || base.def >= 110)) || [...moveIds].some(m => SETUP.has(m)));
    const support = [...moveIds].some(m => SUPPORT.has(m)) || entryAbility === 'intimidate' || (SUPPORT_ABILITY.has(activeAbility) && activeAbility !== 'prankster');
    const setupProtection = [...moveIds].some(m => SETUP_PROTECTION.has(m)) || ['armortail','queenlymajesty','friendguard'].includes(activeAbility) || terrain.has('psychic');
    const benefits = {};
    for (const w of Object.keys(WEATHER)) {
      benefits[w] = WEATHER_BENEFIT[w].has(activeAbility);
      if (w === 'rain') benefits[w] ||= damaging.some(m => moveDex[m]?.type === 'Water') || ['thunder','hurricane','electroshot','weatherball'].some(m => moveIds.has(m));
      if (w === 'sun') benefits[w] ||= damaging.some(m => moveDex[m]?.type === 'Fire') || ['solarbeam','solarblade','weatherball','growth'].some(m => moveIds.has(m));
      if (w === 'sand') benefits[w] ||= p.types.includes('Rock') || moveIds.has('weatherball');
      if (w === 'snow') benefits[w] ||= p.types.includes('Ice') || moveIds.has('blizzard') || moveIds.has('auroraveil') || moveIds.has('weatherball');
    }
    const speedControl = [...moveIds].filter(m => m === 'tailwind' || m === 'trickroom' || SOFT_SPEED.has(m));
    const statSpeed = actualSpeed(p, set.spread), expectedWeather = [...weather, ...needsWeather][0] || 'any';
    const multiplier = speedMultiplier(set.item, activeAbility, expectedWeather, [...terrain][0] || [...needsTerrain][0]), speed = Math.floor(statSpeed * multiplier), slow = pressure && id(set.item) !== 'choicescarf' && slowSpread(p, set.spread, multiplier);
    const priority = damaging.some(m => Number(moveDex[m]?.priority) > 0 && m !== 'fakeout');
    const spreadRisk = damaging.filter(m => moveDex[m]?.target === 'allAdjacent');
    const roles = [];
    if (weather.size) roles.push('Weather setter'); if (terrain.size) roles.push('Terrain support');
    if (moveIds.has('trickroom')) roles.push('Trick Room setter'); if (moveIds.has('tailwind')) roles.push('Tailwind setter');
    if (slow) roles.push('Slow attacker'); if (pressure) roles.push('Damage'); if (support) roles.push('Support'); if (winReady) roles.push('Win condition'); if (id(p.species) === 'ditto') roles.push('Copying'); if (speedControl.some(m => SOFT_SPEED.has(m))) roles.push('Speed control');
    const abilityPartner = ['plus','minus'].includes(activeAbility) ? 'plus-minus' : null;
    if (abilityPartner) roles.push('Ability pairing');
    return {p, r, item:set.item, moveIds, entryAbility, activeAbility, abilityPartner, weather, terrain, needsWeather, needsTerrain, profile, damaging, strong, pressure, winReady, support, setupProtection, benefits, speedControl, statSpeed, speed, slow, priority, spreadRisk, protect:[...moveIds].some(m => PROTECT.has(m)), wideGuard:moveIds.has('wideguard'), roles};
  }
  function facts(set) { let f = inspected.get(set); if (!f) { f = computeFacts(set); if (f) inspected.set(set, f); } return f; }
  function inspectSet(set) {
    const f = computeFacts(set); if (!f) return {available:false, roles:[]};
    return {available:true, species:f.p.species, types:[...f.p.types], entryAbility:canonicalAbility(set.ability), activeAbility:canonicalAbility(f.activeAbility), moves:[...f.moveIds].map(canonicalMove), weather:[...f.weather], terrain:[...f.terrain], requiresWeather:[...f.needsWeather], requiresTerrain:[...f.needsTerrain], requiresAbilityPartner:f.abilityPartner, benefits:{...f.benefits}, physical:f.profile.physical || f.profile.bodyPress, special:f.profile.special, pressure:f.pressure, winReady:f.winReady, support:f.support, setupProtection:f.setupProtection, speedControl:f.speedControl.map(canonicalMove), statSpeed:f.statSpeed, actualSpeed:f.speed, slow:f.slow, priority:f.priority, protect:f.protect, roles:[...f.roles], spreadRisk:f.spreadRisk.map(canonicalMove)};
  }
  function consumable(item) { return Boolean(itemDex[id(item)]?.isBerry) || id(item) in TERRAIN_SEED || ['whiteherb','mentalherb','powerherb','normalgem','focussash','airballoon','ejectbutton','redcard','ejectpack','weaknesspolicy'].includes(id(item)); }
  function choiceForbidden(move) { return PROTECT.has(move) || SETUP.has(move) || ['recover','roost','slackoff','softboiled','milkdrink','moonlight','morningsun','synthesis','shoreup','rest','wish','aquaring','ingrain'].includes(move); }
  function qualityIssues(set, context = {}) {
    const f = computeFacts(set); if (!f) return [ISSUE('UNKNOWN_SPECIES', 'This species is absent from the data.')];
    const out = [], ms = f.moveIds, item = id(set.item), add = (code, message) => out.push(ISSUE(code, message));
    if (id(f.p.species) === 'pelipper' && f.entryAbility !== 'drizzle') add('ABILITY_ROLE', 'Pelipper requires Drizzle.');
    if ([...ms].filter(m => PROTECT.has(m)).length > 1) add('REDUNDANT_PROTECTION', 'Use one personal Protect variant.');
    if (item === 'assaultvest' && [...ms].some(m => !attack(m))) add('ITEM_MOVE_CONFLICT', 'Assault Vest cannot use status moves.');
    if (item.startsWith('choice') && [...ms].some(choiceForbidden)) add('ITEM_MOVE_CONFLICT', 'This Choice item conflicts with protection, setup, or recovery.');
    if (!spreadCompatible(set.spread, f.profile)) add('SPREAD_ROLE_CONFLICT', 'The observed nature or stat allocation conflicts with these attacks.');
    if (!trainedSpread(f.p, set.spread, f.entryAbility)) add('UNTRAINED_SPREAD', 'This allocation leaves too many stat points unused for automatic generation.');
    const ownPhysical = [...ms].some(m => moveDex[m]?.category === 'Physical' && !NON_OWN_ATTACK.has(m)), ownSpecial = [...ms].some(m => moveDex[m]?.category === 'Special' && !NON_OWN_ATTACK.has(m));
    const transfer = ms.has('trick') || ms.has('switcheroo');
    if (item === 'choiceband' && !ownPhysical && !transfer) add('ITEM_PURPOSE', 'Choice Band needs an own-Attack move or an item-transfer plan.');
    if (item === 'choicespecs' && !ownSpecial && !transfer) add('ITEM_PURPOSE', 'Choice Specs needs a special attack or an item-transfer plan.');
    if (f.activeAbility === 'klutz' && !transfer && !ms.has('entrainment') && !ms.has('skillswap')) add('ABILITY_ITEM_CONFLICT', 'Klutz needs a supported item-transfer or ability-transfer purpose.');
    if (item === 'blacksludge' && !f.p.types.includes('Poison') && !transfer) add('ITEM_PURPOSE', 'Black Sludge needs a Poison holder or an item-transfer plan.');
    if (ms.has('fling') && (f.activeAbility === 'klutz' || isStone(set.item))) add('ITEM_MOVE_CONFLICT', 'Fling cannot use this held item in the active ability state.');
    if ((ms.has('spitup') || ms.has('swallow')) && !ms.has('stockpile')) add('MOVE_DEPENDENCY', 'Spit Up and Swallow require Stockpile.');
    const boostType = TYPE_ITEM[item], knownWeather = context.weather && context.weather !== 'any' ? context.weather : [...f.weather, ...f.needsWeather][0];
    if (boostType && !transfer && !f.damaging.some(m => allyAttack(f,m,knownWeather).type === boostType)) {
      const conditionalBall = !context.complete && !knownWeather && ms.has('weatherball') && ['Fire','Water','Ice','Rock'].includes(boostType);
      if (!conditionalBall) add('ITEM_PURPOSE', `${set.item} needs a matching effective-type attack or an item-transfer plan.`);
    }
    if (!f.pressure && !f.support && !f.speedControl.length && !f.weather.size && !f.terrain.size && id(f.p.species) !== 'ditto') add('NO_SET_ROLE', 'This move combination has no supported damage, support, or field-control job.');
    if ([...ms].some(m => ['swordsdance','bellydrum','dragondance','honeclaws','victorydance'].includes(m)) && !ownPhysical) add('SETUP_NO_ATTACK', 'Physical setup needs an attack using the user’s Attack.');
    if ((ms.has('bulkup') || ms.has('coil')) && !ownPhysical && !ms.has('bodypress')) add('SETUP_NO_ATTACK', 'This setup needs an Attack or Defense based attack.');
    if ([...ms].some(m => ['nastyplot','tailglow','calmmind','quiverdance'].includes(m)) && !ownSpecial) add('SETUP_NO_ATTACK', 'Special setup needs a compatible special attack.');
    if (f.activeAbility === 'unburden') {
      if (!consumable(set.item) && ![...ms].some(m => DISPOSAL.has(m))) add('ABILITY_ITEM_CONFLICT', 'Unburden needs a consumable item or an item-disposal move.');
      if (item === 'whiteherb' && ![...ms].some(m => SELF_DROP.has(m)) && ![...ms].some(m => DISPOSAL.has(m))) add('ABILITY_ACTIVATION', 'White Herb Unburden needs its own activation route.');
      if (item === 'normalgem' && ![...ms].some(m => attack(m) && moveDex[m]?.type === 'Normal')) add('ITEM_MOVE_CONFLICT', 'Normal Gem needs a Normal attack.');
    }
    if (item === 'powerherb' && ![...ms].some(m => moveDex[m]?.flags?.charge)) add('ITEM_MOVE_CONFLICT', 'Power Herb needs a charge move.');
    if (new Set([...f.weather, ...f.needsWeather]).size > 1) add('WEATHER_CONFLICT', 'The set creates or requires incompatible weather.');
    return out.concat(setSynergyIssues(set, metadata));
  }
  function sourceSpreadSet(p) { const r = record(p); if (!r.signatures) r.signatures = new Set(r.sourceSpreads.map(spreadKey)); return r.signatures; }
  function validateSet(set) {
    const p = resolve(set?.pokemon); if (!p) return [ISSUE('UNKNOWN_SPECIES', 'This Pokémon is absent from the source snapshot.')];
    const r = record(p), out = [], add = (code, message, path) => out.push(ISSUE(code, message, path));
    if (!r.available) add('DATA_UNAVAILABLE', `${displayName(p)} has no complete observed option pool.`);
    if (!r.itemIds.has(id(set.item))) add('UNSUPPORTED_ITEM', 'The item has no qualifying observed support for this form.', 'item');
    if (!r.abilityIds.has(id(set.ability))) add('UNSUPPORTED_ABILITY', 'The entry ability is not supported for this form.', 'ability');
    if (!Array.isArray(set.moves) || set.moves.length !== r.moveCount || new Set(set.moves.map(id)).size !== r.moveCount) add('MOVE_COUNT', `This species needs ${r.moveCount} distinct supported moves.`, 'moves');
    for (const [i, m] of (set.moves || []).entries()) if (!r.moveIds.has(id(m))) add('UNSUPPORTED_MOVE', `${m} has no qualifying observed support for this form.`, `moves.${i}`);
    const v = values(set.spread);
    if (!NATURES.has(nature(set.spread)) || !Array.isArray(v) || v.length !== 6 || v.some(x => !Number.isInteger(x) || x < 0 || x > 32) || v.reduce((a,b) => a+b, 0) > 66) add('STAT_BOUNDS', 'Champions uses integer stat points, at most 32 per stat and 66 total.', 'spread');
    else if (!sourceSpreadSet(p).has(spreadKey(set.spread))) add('UNOBSERVED_SPREAD', 'This exact nature and stat allocation is absent from the observed data.', 'spread');
    if (set.ivs && Object.values(set.ivs).some(x => x !== 31)) add('INVALID_IVS', 'Champions uses maximum IVs.', 'ivs');
    if (p.megaOnly && id(set.item) !== id(p.megaStone)) add('MEGA_ITEM', 'The Mega form requires its exact stone.', 'item');
    if (Array.isArray(set.moves) && v?.length === 6) out.push(...qualityIssues(set));
    return out;
  }
  function spreadGroup(p, profile, requirements) {
    const r = record(p), mult = requirements.speedMultiplier || 1, key = [Number(profile.physical), Number(profile.special), Number(profile.bodyPress), requirements.slow ? 1 : 0, requirements.fast ? 1 : 0, requirements.nature || '', id(p.species) === 'ditto' ? id(requirements.ability) : '', mult, requirements.scarf ? 1 : 0].join(':');
    if (!r.groups.has(key)) r.groups.set(key, r.q.spreads.filter(row => trainedSpread(p,row,requirements.ability) && spreadCompatible(row, profile) && (!requirements.slow || !requirements.scarf && slowSpread(p, row, mult)) && (!requirements.fast || Math.floor(actualSpeed(p,row) * mult) >= 80) && (!requirements.nature || nature(row) === requirements.nature)));
    return r.groups.get(key);
  }
  function abilityWeather(p, ability) { const active = p.megaOnly ? record(p).active : [id(ability)]; return new Set([WEATHER_ABILITY[id(ability)], ...active.flatMap(a => [WEATHER_ABILITY[a], WEATHER_DEPENDENT[a]])].filter(Boolean)); }
  function speciesWeatherPossible(p, weather) {
    if (!weather || weather === 'any') return true;
    return record(p).q.abilities.some(a => [...abilityWeather(p, a.name)].every(w => w === weather));
  }
  function compactSet(p, item, ability, spread, moves, extra = {}) {
    return {pokemon:{species:p.species, displayName:displayName(p), baseSpecies:p.baseSpecies, pasteSpecies:p.pasteSpecies, megaOnly:p.megaOnly, megaStone:p.megaStone, dexNum:p.dexNum, types:[...p.types]}, item, ability, spread:normalizeSpread(spread), moves:[...moves], forceMega:p.megaOnly, sourceKind:'marginals', setSource:'Observed components; generated combination', evidenceTier:'observed-components', ...extra};
  }
  function allyAttack(attacker, move, weatherOverride) {
    let type = moveDex[id(move)]?.type;
    const weather = weatherOverride || [...(attacker.weather || []), ...(attacker.needsWeather || [])][0];
    if (id(move) === 'weatherball' && weather) type = {rain:'Water',sun:'Fire',sand:'Rock',snow:'Ice'}[weather] || type;
    const conversions = {aerilate:'Flying', pixilate:'Fairy', refrigerate:'Ice', galvanize:'Electric'};
    if (type === 'Normal' && conversions[attacker.activeAbility]) type = conversions[attacker.activeAbility];
    if (attacker.activeAbility === 'normalize') type = 'Normal';
    if (attacker.activeAbility === 'liquidvoice' && moveDex[id(move)]?.flags?.sound) type = 'Water';
    return {move:id(move), type, ignoreAbilities:['moldbreaker','teravolt','turboblaze'].includes(attacker.activeAbility)};
  }
  function blockedByPsychic(f, move, psychic) {
    if (!psychic) return false;
    const m = moveDex[id(move)]; if (!m || !['normal','adjacentFoe','allAdjacentFoes','randomNormal'].includes(m.target) || ['healpulse','decorate','coaching'].includes(id(move))) return false;
    const priority = Number(m.priority || 0) + (f.activeAbility === 'prankster' && m.category === 'Status' ? 1 : 0);
    return priority > 0;
  }
  function safePartner(set, attackInfo) {
    const f = facts(set); if (!f) return false;
    const info = typeof attackInfo === 'string' ? {move:attackInfo,type:moveDex[id(attackInfo)]?.type,ignoreAbilities:false} : attackInfo;
    const type = info?.type, abilityWorks = !info?.ignoreAbilities;
    if (f.protect || f.wideGuard || abilityWorks && f.activeAbility === 'telepathy') return true;
    if (type === 'Ground') return f.p.types.includes('Flying') || abilityWorks && ['levitate','eelevate','eartheater'].includes(f.activeAbility) || id(set.item) === 'airballoon' && f.activeAbility !== 'klutz';
    if (type === 'Electric') return f.p.types.includes('Ground') || abilityWorks && ['voltabsorb','lightningrod','motordrive'].includes(f.activeAbility);
    if (type === 'Water') return abilityWorks && ['waterabsorb','stormdrain','dryskin'].includes(f.activeAbility);
    if (type === 'Fire') return abilityWorks && ['flashfire','wellbakedbody'].includes(f.activeAbility);
    if (type === 'Poison') return f.p.types.includes('Steel');
    if (type === 'Normal' || type === 'Fighting') return f.p.types.includes('Ghost');
    return false;
  }
  function meets(set, req = {}) {
    const f = facts(set); if (!f) return false;
    if ((req.moves || []).some(m => !f.moveIds.has(id(m)))) return false;
    if (req.weather && req.weather !== 'any' && [...f.weather, ...f.needsWeather].some(w => w !== req.weather)) return false;
    if (req.setter && !f.weather.has(req.weather)) return false;
    if (req.terrain && !f.terrain.has(req.terrain)) return false;
    if (req.activeAbilities && !req.activeAbilities.includes(f.activeAbility)) return false;
    if (req.benefit && !f.benefits[req.benefit]) return false;
    if (req.pressure && !f.pressure || req.winReady && !f.winReady || req.slow && !f.slow || req.fast && !(f.pressure && f.speed >= 80)) return false;
    if (req.support && !usefulSupport(f,req.psychicTerrain)) return false;
    if (req.protection && !(f.setupProtection && (!req.psychicTerrain || [...f.moveIds].some(m => SETUP_PROTECTION.has(m) && m !== 'fakeout') || ['armortail','queenlymajesty','friendguard'].includes(f.activeAbility) || f.terrain.has('psychic')))) return false;
    if (req.speedControl && !f.speedControl.some(m => (req.speedControl === 'tailwind' ? m === 'tailwind' : req.speedControl === 'trick-room' ? m === 'trickroom' : m === 'tailwind' || SOFT_SPEED.has(m)) && !blockedByPsychic(f,m,req.psychicTerrain))) return false;
    if (req.safeFor && !safePartner(set, req.safeFor)) return false;
    if (req.allowNewDependencies === false) {
      for (const w of f.needsWeather) if (!f.weather.has(w) && !req.existingWeather?.has(w)) return false;
      for (const t of f.needsTerrain) if (!f.terrain.has(t) && !req.existingTerrain?.has(t)) return false;
      if (f.abilityPartner && !req.existingAbilities?.has('plus') && !req.existingAbilities?.has('minus')) return false;
    }
    return true;
  }
  function makeSet(input, usedItems = new Set(), forceMega, requirements = {}) {
    const p = resolve(input) || input; if (!p || !record(p).available) return null;
    const r = record(p), req = {moves:[], weather:'any', ...requirements}, used = new Set([...usedItems].map(id));
    const requested = [...new Map(req.moves.map(m => [id(m), canonicalMove(m)])).values()];
    if (requested.length > r.moveCount || requested.some(m => !r.moveIds.has(id(m)))) return null;
    const abilities = r.q.abilities.filter(a => {
      const active = p.megaOnly ? r.active[0] : id(a.name);
      if (req.activeAbilities && !req.activeAbilities.includes(active)) return false;
      if (['plus','minus'].includes(active) && req.allowNewDependencies === false && !req.existingAbilities?.has('plus') && !req.existingAbilities?.has('minus')) return false;
      return [...abilityWeather(p, a.name)].every(w => req.weather === 'any' || w === req.weather);
    });
    if (!abilities.length) return null;
    const sourceItems = r.q.items.filter(x => !used.has(id(x.name)) && !(id(x.name) === 'assaultvest' && requested.some(m => !attack(m))) && !(id(x.name).startsWith('choice') && requested.some(m => choiceForbidden(id(m)))));
    if (!sourceItems.length) return null;
    const cores = p.builds.filter(b => r.itemIds.has(id(b.item)) && r.abilityIds.has(id(b.ability)) && !used.has(id(b.item)) && Array.isArray(b.moves) && b.moves.length === r.moveCount && b.moves.every(m => r.moveIds.has(id(m))) && requested.every(m => b.moves.some(x => id(x) === id(m))));
    for (let attempt = 0; attempt < 12; attempt++) {
      if (cores.length && random() < .35) {
        const core = pick(cores), moves = core.moves.map(canonicalMove), active = p.megaOnly ? r.active[0] : id(core.ability), group = spreadGroup(p, offensiveProfile(moves), {...req, nature:core.nature, ability:core.ability, speedMultiplier:speedMultiplier(core.item,active,req.weather), scarf:id(core.item) === 'choicescarf'});
        const sp = pick(group); if (sp) {
          const set = compactSet(p, canonicalItem(core.item), canonicalAbility(core.ability), sp, moves, {sourceKind:'build', evidenceTier:'recorded-core', setSource:'Supplied recorded core; independently observed matching spread', recordedCoreSource:core.source || 'Supplied archive'});
          if (meets(set, req) && !qualityIssues(set).length) return set;
        }
      }
      const ability = pick(abilities, abilities.map(a => {
        const active = p.megaOnly ? r.active[0] : id(a.name), supplied = [WEATHER_ABILITY[id(a.name)], WEATHER_ABILITY[active]].filter(Boolean);
        return weight(a) * (!req.setter && supplied.some(w => req.existingWeather?.has(w) || req.reservedWeather?.has(w)) ? .45 : 1);
      })).name, active = p.megaOnly ? r.active[0] : id(ability);
      const intrinsic = new Set([WEATHER_ABILITY[id(ability)], WEATHER_ABILITY[active], WEATHER_DEPENDENT[active]].filter(Boolean));
      const weather = req.weather !== 'any' ? req.weather : (intrinsic.size === 1 ? [...intrinsic][0] : 'any');
      const activeTerrain = new Set([TERRAIN_ABILITY[id(ability)], TERRAIN_ABILITY[active]].filter(Boolean));
      const items = sourceItems.filter(x => {
        const key = id(x.name), seedTerrain = TERRAIN_SEED[key];
        if (active === 'unburden' && !consumable(x.name) && ![...r.moveIds].some(m => DISPOSAL.has(m))) return false;
        if (seedTerrain && req.allowedTerrains && !req.allowedTerrains.has(seedTerrain) && !activeTerrain.has(seedTerrain) && ![...r.moveIds].some(m => TERRAIN_MOVE[m] === seedTerrain)) return false;
        if (seedTerrain && req.allowNewDependencies === false && !req.existingTerrain?.has(seedTerrain) && !activeTerrain.has(seedTerrain) && ![...r.moveIds].some(m => TERRAIN_MOVE[m] === seedTerrain)) return false;
        return true;
      });
      const itemRow = pick(items); if (!itemRow) continue;
      const item = itemRow.name, itemId = id(item), choice = itemId.startsWith('choice');
      const rows = r.q.moves.filter(x => {
        const m = id(x.name); if (itemId === 'assaultvest' && !attack(m)) return false;
        if (choice && (choiceForbidden(m) || !attack(m) && !['trick','switcheroo','sleeptalk','transform'].includes(m) && !requested.some(n => id(n) === m))) return false;
        if (weather !== 'any' && WEATHER_MOVE[m] && WEATHER_MOVE[m] !== weather) return false;
        if (weather !== 'any' && weather !== 'sun' && itemId !== 'powerherb' && ['solarbeam','solarblade'].includes(m)) return false;
        if (weather !== 'any' && weather !== 'snow' && m === 'auroraveil') return false;
        const proposal = {pokemon:{species:p.species}, ability, item, moves:[x.name]};
        for (const need of fieldRequirements(proposal, metadata)) {
          if (need.kind === 'weather' && weather !== 'any' && need.value !== weather) return false;
          if (need.kind === 'weather' && req.allowNewDependencies === false && !req.existingWeather?.has(need.value) && ![id(ability),active].some(a => WEATHER_ABILITY[a] === need.value) && !(req.setter && req.weather === need.value)) return false;
          if (need.kind === 'terrain' && req.allowedTerrains && !req.allowedTerrains.has(need.value) && !activeTerrain.has(need.value)) return false;
          if (need.kind === 'terrain' && req.allowNewDependencies === false && !req.existingTerrain?.has(need.value) && !activeTerrain.has(need.value) && req.terrain !== need.value) return false;
        }
        if (setSynergyIssues(proposal, metadata).some(issue => ['SYNERGY_GROUNDING','SYNERGY_SLEEP_CONFLICT'].includes(issue.code))) return false;
        return true;
      });
      const map = new Map(rows.map(x => [id(x.name), x])), selected = [], selectedIds = new Set();
      // Add a move and its same-set prerequisites atomically, including core moves.
      const additions = name => {
        const pending = new Set(), visit = key => { if (selectedIds.has(key) || pending.has(key)) return; pending.add(key); for (const companion of requiredCompanions(key,active)) visit(companion); };
        visit(id(name));
        if (selected.length + pending.size > r.moveCount || [...pending].some(key => !map.has(key))) return null;
        if ([...selectedIds,...pending].filter(key => PROTECT.has(key)).length > 1) return null;
        return [...pending];
      };
      const add = name => { const pending = additions(name); if (!pending) return false; for (const key of pending) { selected.push(map.get(key).name); selectedIds.add(key); } return true; };
      const synergyWeight = name => moveSynergyWeight(name, {ability:active,item,selected,weather,terrain:new Set([...activeTerrain,...(req.existingTerrain || []),...(req.terrain ? [req.terrain] : [])]),partnerMoves:req.partnerMoves}, metadata);
      const has = predicate => selected.some(name => predicate(id(name)));
      const addMatching = predicate => { if (has(predicate)) return true; const options = rows.filter(x => predicate(id(x.name)) && !selectedIds.has(id(x.name)) && additions(x.name)); const chosen = pick(options,options.map(x => weight(x) * synergyWeight(x.name))); return Boolean(chosen && add(chosen.name)); };
      if (!requested.every(add)) continue;
      if (req.setter && ![id(ability), active].some(a => WEATHER_ABILITY[a] === weather) && !addMatching(m => WEATHER_MOVE[m] === weather)) continue;
      if (req.terrain && !activeTerrain.has(req.terrain) && !addMatching(m => TERRAIN_MOVE[m] === req.terrain)) continue;
      if (req.speedControl && !addMatching(m => (req.speedControl === 'tailwind' ? m === 'tailwind' : req.speedControl === 'trick-room' ? m === 'trickroom' : m === 'tailwind' || SOFT_SPEED.has(m)) && !blockedByPsychic({activeAbility:active},m,req.psychicTerrain))) continue;
      if (req.protection && !['armortail','queenlymajesty','friendguard'].includes(active) && !activeTerrain.has('psychic') && !addMatching(m => SETUP_PROTECTION.has(m) && (!req.psychicTerrain || m !== 'fakeout'))) continue;
      if (req.support && !(id(ability) === 'intimidate' || SUPPORT_ABILITY.has(active) && active !== 'prankster') && !addMatching(m => SUPPORT.has(m) && !blockedByPsychic({activeAbility:active},m,req.psychicTerrain))) continue;
      if (req.benefit && !WEATHER_BENEFIT[req.benefit].has(active) && !(req.benefit === 'sand' && p.types.includes('Rock')) && !(req.benefit === 'snow' && p.types.includes('Ice'))) {
        if (!addMatching(m => req.benefit === 'rain' ? moveDex[m]?.type === 'Water' || ['thunder','hurricane','electroshot','weatherball'].includes(m) : req.benefit === 'sun' ? moveDex[m]?.type === 'Fire' || ['solarbeam','solarblade','weatherball','growth'].includes(m) : req.benefit === 'snow' ? ['blizzard','auroraveil','weatherball'].includes(m) : m === 'weatherball')) continue;
      }
      if (active === 'unburden' && itemId === 'whiteherb' && !addMatching(m => SELF_DROP.has(m) || DISPOSAL.has(m))) continue;
      if (active === 'unburden' && !consumable(item) && !addMatching(m => DISPOSAL.has(m))) continue;
      if (active === 'klutz' && !addMatching(m => ['trick','switcheroo','entrainment','skillswap'].includes(m))) continue;
      if (itemId === 'powerherb' && !addMatching(m => Boolean(moveDex[m]?.flags?.charge))) continue;
      if (itemId === 'lightclay' && !addMatching(m => ['reflect','lightscreen','auroraveil'].includes(m))) continue;
      if (itemId === 'throatspray' && !addMatching(m => Boolean(moveDex[m]?.flags?.sound))) continue;
      const rock = {damprock:'rain', heatrock:'sun', smoothrock:'sand', icyrock:'snow'}[itemId];
      if (rock && ![id(ability), active].some(a => WEATHER_ABILITY[a] === rock) && !addMatching(m => WEATHER_MOVE[m] === rock)) continue;
      const seedTerrain = TERRAIN_SEED[itemId];
      if (seedTerrain && req.allowNewDependencies === false && !activeTerrain.has(seedTerrain) && !req.existingTerrain?.has(seedTerrain) && !addMatching(m => TERRAIN_MOVE[m] === seedTerrain)) continue;
      // Core moves are conditional on item and requested slots, never inserted by overwriting them.
      for (const row of rows) if (optionRate(p, row, 'moves') >= .95 && selected.length < r.moveCount) add(row.name);
      if ((req.pressure || req.slow || req.fast || req.winReady) && !addMatching(m => r.damageMoves.some(x => id(x.name) === m))) continue;
      if (req.safeFor) {
        const provisional = compactSet(p, item, ability, r.q.spreads[0], selected);
        if (!safePartner(provisional, req.safeFor) && !addMatching(m => PROTECT.has(m) || m === 'wideguard')) continue;
      }
      while (selected.length < r.moveCount) {
        const remaining = rows.filter(x => !selectedIds.has(id(x.name)) && additions(x.name));
        if (!remaining.length) break;
        const row = pick(remaining, remaining.map(x => {
          const m = id(x.name); let w = weight(x) * synergyWeight(x.name);
          if (!has(attack) && attack(m)) w *= 1.5;
          if (PROTECT.has(m) && !choice) w *= 1.2;
          if (blockedByPsychic({activeAbility:active},m,req.psychicTerrain)) w *= .25;
          if (WEATHER_MOVE[m] && !requested.some(n => id(n) === m) && !req.setter) {
            const alreadySupplied = req.existingWeather?.has(WEATHER_MOVE[m]) || req.reservedWeather?.has(WEATHER_MOVE[m]) || [id(ability),active].some(a => WEATHER_ABILITY[a] === WEATHER_MOVE[m]);
            w *= m === 'chillyreception' ? .75 : alreadySupplied ? .08 : .35;
          }
          if (m === 'trickroom' && req.speedPlan !== 'trick-room' && req.speedControl !== 'trick-room' && !requested.some(n => id(n) === m) && (req.slowPartners || 0) < 2) w *= .35;
          if ((m === 'tailwind' || m === 'trickroom') && req.existingSpeedMoves?.has(m) && !requested.some(n => id(n) === m)) w *= .75;
          return w;
        }));
        if (!row || !add(row.name)) break;
      }
      if (selected.length !== r.moveCount) continue;
      const group = spreadGroup(p, offensiveProfile(selected), {...req, ability, speedMultiplier:speedMultiplier(item,active,weather,req.terrain || seedTerrain), scarf:itemId === 'choicescarf'}), sp = pick(group); if (!sp) continue;
      const set = compactSet(p, item, ability, sp, selected, {abilityEvidence:mask(abilities.find(x => x.name === ability)) & 3 ? 'observed-entry-ability' : 'canonical-entry-ability'});
      if (meets(set, req) && !qualityIssues(set,{weather}).length) return set;
    }
    return null;
  }
  function preferences(input = {}) {
    return {pokemon:[...new Set((input.pokemon || []).map(n => resolve(n)?.species || String(n)))], moves:[...new Map((input.moves || []).map(m => [id(m), canonicalMove(m)])).values()], weather:input.weather || 'any', speed:input.speed || 'any'};
  }
  function dominantWeather(p) {
    const r = record(p);
    if (p.megaOnly) return r.active.map(a => WEATHER_ABILITY[a] || WEATHER_DEPENDENT[a]).find(Boolean) || null;
    const conditions = r.q.abilities.map(a => WEATHER_ABILITY[id(a.name)] || WEATHER_DEPENDENT[id(a.name)]);
    return conditions.length && conditions.every(w => w && w === conditions[0]) ? conditions[0] : null;
  }
  function intrinsicTerrain(p) {
    const r = record(p), choices = r.q.abilities.map(a => TERRAIN_ABILITY[id(a.name)] || (p.megaOnly ? r.active.map(x => TERRAIN_ABILITY[x]).find(Boolean) : null));
    return choices.length && choices.every(t => t && t === choices[0]) ? choices[0] : null;
  }
  function guaranteedSetters(p) {
    const r = record(p), result = new Set(p.megaOnly ? r.active.map(a => WEATHER_ABILITY[a]).filter(Boolean) : []);
    const entry = r.q.abilities.map(a => WEATHER_ABILITY[id(a.name)]);
    if (entry.length && entry.every(w => w && w === entry[0])) result.add(entry[0]);
    return result;
  }
  // Reserved rows guide sampling only. They never satisfy an actual field need.
  function reservedWeather(pendingRows = [], excludedCandidate) {
    const excluded = resolve(excludedCandidate);
    return [...new Set(pendingRows.map(resolve).filter(p => p && p !== excluded).flatMap(p => [...guaranteedSetters(p)]))];
  }
  function compatibility(candidate, selected, {forced = false, reservedWeather:reserved = []} = {}) {
    if (forced) return {multiplier:1, reasons:[]};
    const f = computeFacts(candidate), others = selected.map(computeFacts).filter(Boolean), reasons = [];
    if (!f) return {multiplier:1, reasons:[]};
    let multiplier = 1;
    const penalize = (code, factor, detail) => { multiplier *= factor; reasons.push({code, factor, detail}); };
    const existingWeather = new Set(others.flatMap(x => [...x.weather]));
    const anticipatedWeather = new Set([...existingWeather, ...reserved]);
    const overlap = [...f.weather].filter(w => anticipatedWeather.has(w));
    if (overlap.length) {
      const intrinsic = [f.entryAbility,f.activeAbility].some(a => overlap.includes(WEATHER_ABILITY[a]));
      penalize('REDUNDANT_WEATHER', !intrinsic && f.moveIds.has('chillyreception') ? .7 : .45, overlap);
    }
    const ownWeather = new Set([f.entryAbility,f.activeAbility].map(a => WEATHER_ABILITY[a]).filter(Boolean));
    if ([...f.moveIds].some(m => m !== 'chillyreception' && ownWeather.has(WEATHER_MOVE[m]))) penalize('REDUNDANT_MANUAL_WEATHER', .65, 'An intrinsic setter already supplies this weather.');
    for (const move of ['tailwind','trickroom']) if (f.moveIds.has(move) && others.some(x => x.moveIds.has(move))) penalize('REPEATED_SPEED_SETTER', .88, canonicalMove(move));
    if (['reflect','lightscreen','auroraveil'].some(m => f.moveIds.has(m) && others.some(x => x.moveIds.has(m)))) penalize('REPEATED_SCREEN', .85, 'Existing screen coverage.');
    const suppressesWeather = x => ['cloudnine','airlock'].includes(x.activeAbility);
    if (suppressesWeather(f) && (existingWeather.size || others.some(x => x.needsWeather.size)) || others.some(suppressesWeather) && (f.weather.size || f.needsWeather.size)) penalize('WEATHER_SUPPRESSION', .65, 'An active ability suppresses weather effects.');
    const screens = x => ['reflect','lightscreen','auroraveil'].some(m => x.moveIds.has(m));
    const clearsScreens = x => x.entryAbility === 'screencleaner';
    if (clearsScreens(f) && others.some(screens) || screens(f) && others.some(clearsScreens)) penalize('SCREEN_CLEANER_OVERLAP', .8, 'Screen Cleaner removes screens on entry.');
    return {multiplier:Math.max(.12,multiplier), reasons};
  }
  function fieldContext(sets) {
    const fs = sets.map(facts), weather = new Set(fs.flatMap(f => [...f.weather, ...f.needsWeather])), setters = new Set(fs.flatMap(f => [...f.weather])), terrain = new Set(fs.flatMap(f => [...f.terrain])), terrainNeeds = new Set(fs.flatMap(f => [...f.needsTerrain]));
    return {fs, weather, setters, terrain, terrainNeeds, psychic:terrain.has('psychic')};
  }
  function usefulSupport(f, psychic) { return f.support && (!psychic || [...f.moveIds].some(m => SUPPORT.has(m) && !blockedByPsychic(f,m,psychic)) || f.entryAbility === 'intimidate' || (SUPPORT_ABILITY.has(f.activeAbility) && f.activeAbility !== 'prankster')); }
  function protectsSetup(context) {
    if (context.fs.some(f => [...f.moveIds].some(m => SETUP_PROTECTION.has(m) && (!context.psychic || m !== 'fakeout')) || ['armortail','queenlymajesty','friendguard'].includes(f.activeAbility))) return true;
    return context.psychic && context.fs.some(f => f.moveIds.has('trickroom') && !f.p.types.includes('Flying') && !['levitate','eelevate'].includes(f.activeAbility) && id(f.item) !== 'airballoon');
  }
  function planFrom(sets, pref, anchors = [], chosenMega = null, randomize = false) {
    const c = fieldContext(sets), requiredWeather = new Set(pref.moves.map(m => WEATHER_MOVE[id(m)]).filter(Boolean));
    if (pref.weather !== 'any') requiredWeather.add(pref.weather);
    for (const w of c.weather) requiredWeather.add(w);
    for (const p of [...anchors, ...(chosenMega ? [chosenMega] : [])]) { const w = dominantWeather(p); if (w) requiredWeather.add(w); }
    let speed = pref.speed;
    if (speed === 'any' && pref.moves.some(m => id(m) === 'trickroom')) speed = 'trick-room';
    if (speed === 'any' && pref.moves.some(m => id(m) === 'tailwind')) speed = 'tailwind';
    if (speed === 'any') {
      if (c.fs.some(f => f.moveIds.has('trickroom')) && c.fs.filter(f => f.slow).length >= 2) speed = 'trick-room';
      else if (c.fs.some(f => f.moveIds.has('tailwind')) && c.fs.filter(f => f.pressure && f.speed >= 80).length >= 2) speed = 'tailwind';
      else if (randomize && [...anchors, ...(chosenMega ? [chosenMega] : [])].some(p => record(p).hasSlow && record(p).baseSpeed <= 50 && record(p).damageMoves.length)) speed = 'trick-room';
      else speed = 'balanced';
    }
    return {weather:requiredWeather.size === 1 ? [...requiredWeather][0] : 'any', speed, conflictingWeather:[...requiredWeather], primaryTerrain:c.terrain.size === 1 ? [...c.terrain][0] : null};
  }
  function needsFor(sets, pref, plan) {
    const c = fieldContext(sets), needs = [];
    for (const m of pref.moves) if (!c.fs.some(f => f.moveIds.has(id(m)))) needs.push({kind:'move', move:m});
    const weather = plan.weather !== 'any' ? plan.weather : (c.weather.size === 1 ? [...c.weather][0] : 'any');
    if (weather !== 'any' && !c.setters.has(weather)) needs.push({kind:'weather', weather});
    if (weather !== 'any' && c.fs.filter(f => f.benefits[weather]).length < 2) needs.push({kind:'benefit', weather});
    for (const t of c.terrainNeeds) if (!c.terrain.has(t)) needs.push({kind:'terrain', terrain:t});
    for (let i = 0; i < c.fs.length; i++) if (c.fs[i].abilityPartner && !c.fs.some((f,j) => j !== i && ['plus','minus'].includes(f.activeAbility))) needs.push({kind:'abilityPartner', abilities:['plus','minus']});
    if (plan.speed === 'trick-room') {
      if (!c.fs.some(f => f.moveIds.has('trickroom'))) needs.push({kind:'speed', speed:'trick-room'});
      if (c.fs.filter(f => f.slow).length < 2) needs.push({kind:'slow'});
      if (!protectsSetup(c)) needs.push({kind:'protection'});
    } else if (plan.speed === 'tailwind') {
      if (!c.fs.some(f => f.moveIds.has('tailwind'))) needs.push({kind:'speed', speed:'tailwind'});
      if (c.fs.filter(f => f.pressure && f.speed >= 80).length < 2) needs.push({kind:'fast'});
    } else if (!c.fs.some(f => f.speedControl.some(m => (m === 'tailwind' || SOFT_SPEED.has(m)) && !blockedByPsychic(f,m,c.psychic)))) needs.push({kind:'speed', speed:'balanced'});
    if (c.fs.filter(f => f.pressure).length < 2) needs.push({kind:'pressure'});
    if (!c.fs.some(f => f.winReady)) needs.push({kind:'win'});
    if (!c.fs.some(f => usefulSupport(f, c.psychic))) needs.push({kind:'support'});
    for (let i = 0; i < c.fs.length; i++) for (const m of c.fs[i].spreadRisk) { const attackInfo = allyAttack(c.fs[i],m); if (!sets.some((s,j) => j !== i && safePartner(s,attackInfo))) needs.push({kind:'safe', move:m, attack:attackInfo}); }
    return [...new Map(needs.map(n => [JSON.stringify(n), n])).values()];
  }
  function supports(p, need) {
    if (!need) return true;
    const r = record(p);
    if (need.kind === 'move') return r.moveIds.has(id(need.move));
    if (need.kind === 'weather') return r.weather.has(need.weather);
    if (need.kind === 'terrain') return r.terrain.has(need.terrain);
    if (need.kind === 'abilityPartner') return r.active.some(a => need.abilities.includes(a));
    if (need.kind === 'speed') return r.speedMoves.some(x => need.speed === 'tailwind' ? id(x.name) === 'tailwind' : need.speed === 'trick-room' ? id(x.name) === 'trickroom' : id(x.name) === 'tailwind' || SOFT_SPEED.has(id(x.name)));
    if (need.kind === 'slow') return r.hasSlow && r.damageMoves.length > 0;
    if (need.kind === 'fast') return r.baseSpeed + 52 >= 80 && r.damageMoves.length > 0;
    if (need.kind === 'pressure' || need.kind === 'win') return r.damageMoves.length > 0;
    if (need.kind === 'support') return r.supportAbility || r.supportMoves.length > 0;
    if (need.kind === 'protection') return r.setupProtectionMoves.length > 0 || r.active.some(a => ['armortail','queenlymajesty','friendguard'].includes(a)) || r.terrain.has('psychic');
    if (need.kind === 'safe') return r.protectMoves.length > 0 || r.moveIds.has('wideguard') || r.active.some(a => ['telepathy','levitate','voltabsorb','lightningrod','motordrive','waterabsorb','stormdrain','dryskin','flashfire','wellbakedbody','eartheater'].includes(a)) || p.types.some(t => ['Flying','Ground','Steel','Ghost'].includes(t));
    if (need.kind === 'benefit') {
      const w = need.weather;
      if (r.active.some(a => WEATHER_BENEFIT[w].has(a)) || w === 'sand' && p.types.includes('Rock') || w === 'snow' && p.types.includes('Ice')) return true;
      return [...r.moveIds].some(m => w === 'rain' ? moveDex[m]?.type === 'Water' || ['thunder','hurricane','electroshot','weatherball'].includes(m) : w === 'sun' ? moveDex[m]?.type === 'Fire' || ['solarbeam','solarblade','weatherball','growth'].includes(m) : w === 'snow' ? ['blizzard','auroraveil','weatherball'].includes(m) : m === 'weatherball');
    }
    return false;
  }
  function requestFor(p, need, sets, pref, plan, futureSlots, pendingRows) {
    const c = fieldContext(sets), r = record(p), weather = plan.weather !== 'any' ? plan.weather : (c.weather.size === 1 ? [...c.weather][0] : 'any');
    const req = {moves:[], weather, speedPlan:plan.speed, slowPartners:c.fs.filter(f => f.slow).length, existingSpeedMoves:new Set(c.fs.flatMap(f => f.speedControl)), psychicTerrain:c.psychic, existingWeather:c.setters, reservedWeather:new Set(reservedWeather(pendingRows,p)), existingTerrain:c.terrain, existingAbilities:new Set(c.fs.map(f => f.activeAbility)), allowNewDependencies:futureSlots > 0};
    req.partnerMoves = new Set(c.fs.flatMap(f => [...f.moveIds]));
    for (const m of pref.moves) if (!c.fs.some(f => f.moveIds.has(id(m))) && r.moveIds.has(id(m)) && req.moves.length < 2) req.moves.push(m);
    if (need?.kind === 'move' && !req.moves.some(m => id(m) === id(need.move))) req.moves.unshift(need.move);
    if (need?.kind === 'weather') { req.weather = need.weather; req.setter = true; }
    if (need?.kind === 'terrain') req.terrain = need.terrain;
    if (need?.kind === 'abilityPartner') req.activeAbilities = need.abilities;
    if (need?.kind === 'speed') req.speedControl = need.speed;
    if (need?.kind === 'slow') { req.slow = true; req.pressure = true; }
    if (need?.kind === 'fast') { req.fast = true; req.pressure = true; }
    if (need?.kind === 'pressure') req.pressure = true;
    if (need?.kind === 'win') { req.pressure = true; req.winReady = true; }
    if (need?.kind === 'support') req.support = true;
    if (need?.kind === 'protection') req.protection = true;
    if (need?.kind === 'benefit') req.benefit = need.weather;
    if (need?.kind === 'safe') req.safeFor = need.attack || need.move;
    if (plan.speed === 'trick-room' && r.hasSlow && r.damageMoves.length && c.fs.filter(f => f.slow).length < 2) { req.slow = true; req.pressure = true; }
    if (req.weather !== 'any' && !c.setters.has(req.weather) && !req.reservedWeather.has(req.weather) && r.weather.has(req.weather)) req.setter = true;
    const blocked = new Set(sets.map(s => record(resolve(s.pokemon)).key));
    req.allowedTerrains = new Set(c.terrain);
    if (futureSlots > 0) for (const t of ['grassy','psychic','electric','misty']) if ([...pendingRows, ...ordinary].some(x => !blocked.has(record(x).key) && record(x).terrain.has(t))) req.allowedTerrains.add(t);
    return req;
  }
  function strategyIssues(team, pref, explicitPlan) {
    const plan = explicitPlan || planFrom(team, pref), c = fieldContext(team), out = [];
    if (c.weather.size > 1 || plan.conflictingWeather?.length > 1) out.push(ISSUE('WEATHER_CONFLICT', 'These sets require incompatible weather.'));
    if (pref.weather !== 'any' && [...c.weather].some(w => w !== pref.weather)) out.push(ISSUE('WEATHER_CONFLICT', 'A set conflicts with the selected weather.'));
    const sharedWeather = plan.weather !== 'any' ? plan.weather : c.weather.size === 1 ? [...c.weather][0] : 'any';
    for (const set of team) for (const problem of qualityIssues(set,{weather:sharedWeather,complete:true})) if (problem.code === 'ITEM_PURPOSE') out.push(problem);
    for (const need of needsFor(team, pref, plan)) {
      const messages = {move:`Missing required move: ${need.move}.`, weather:`A real ${WEATHER[need.weather]?.toLowerCase()} setter is needed.`, benefit:`The ${WEATHER[need.weather]?.toLowerCase()} plan needs two actual beneficiaries.`, terrain:`A selected move or item needs a matching ${need.terrain} terrain setter.`, speed:need.speed === 'trick-room' ? 'The plan needs a Trick Room setter.' : need.speed === 'tailwind' ? 'The plan needs a Tailwind setter.' : 'The team needs an actual speed-control move.', slow:'Trick Room needs two actual slow attackers with supported low-Speed spreads.', fast:'Tailwind needs two damage-capable partners with useful Speed.', pressure:'The team needs at least two damage-capable sets.', win:'The team needs an offensive set that can act as a win condition.', support:'The team needs actual support beyond its damage moves.', protection:'Trick Room needs a real setup-protection option.', safe:`${canonicalMove(need.move)} needs a partner that can avoid or block its ally damage.`};
      out.push(ISSUE(`STRATEGY_${need.kind.toUpperCase()}`, need.kind === 'abilityPartner' ? 'Plus or Minus needs another actually active Plus or Minus partner.' : messages[need.kind] || 'A strategy requirement is missing.'));
    }
    return out;
  }
  function validateTeam(team, prefInput = {}) {
    const pref = preferences(prefInput), out = [];
    if (!Array.isArray(team) || team.length !== 6) return [ISSUE('TEAM_SIZE', 'A complete team has six Pokémon.')];
    for (const set of team) if (set && typeof set === 'object') inspected.delete(set);
    const species = new Set(), items = new Set(); let megaCount = 0;
    for (let i = 0; i < team.length; i++) {
      const p = resolve(team[i]?.pokemon); out.push(...validateSet(team[i]).map(x => ({...x, path:`team.${i}${x.path ? `.${x.path}` : ''}`})));
      if (!p) continue;
      if (species.has(record(p).key)) out.push(ISSUE('SPECIES_CLAUSE', 'Use one form of each species.', `team.${i}`)); species.add(record(p).key);
      const item = id(team[i].item); if (items.has(item)) out.push(ISSUE('ITEM_CLAUSE', 'Held items must be distinct.', `team.${i}.item`)); items.add(item);
      megaCount += p.megaOnly ? 1 : 0;
    }
    if (megaCount < 1 || megaCount > 2) out.push(ISSUE('MEGA_COUNT', 'This builder uses one or two Mega candidates.'));
    for (const name of pref.pokemon) if (!team.some(s => id(s.pokemon?.species) === id(name))) out.push(ISSUE('MISSING_ANCHOR', `Missing anchor: ${name}.`));
    if (team.every(s => resolve(s.pokemon))) {
      out.push(...strategyIssues(team, pref), ...teamSynergy(team,metadata).issues);
      if (!out.length) {
        const cores = suggestedCores(team);
        if (cores.length < 4 || team.some((s,i) => resolve(s.pokemon).megaOnly && !cores.some(c => c.slots.includes(i)))) out.push(ISSUE('CORE_OPTIONS', 'The team needs four distinct supported bring-four options covering its Mega candidates. Unlock a slot to rebuild.'));
      }
    }
    return out;
  }
  function suggestedCores(team) {
    if (team.length !== 6) return [];
    const candidates = [];
    for (const slots of teamSynergy(team,metadata).bringFour) {
      const sets = slots.map(i => team[i]), c = fieldContext(sets), fs = c.fs;
      const megaSlots = slots.filter(i => resolve(team[i].pokemon).megaOnly);
      // Separate Mega modes: never evaluate two evolved forms in one core.
      if (megaSlots.length > 1) continue;
      if (fs.some((f,i) => f.abilityPartner && !fs.some((g,j) => i !== j && g.abilityPartner))) continue;
      if (fs.some((f,i) => f.spreadRisk.some(m => !sets.some((s,j) => i !== j && safePartner(s,allyAttack(f,m)))))) continue;
      const pressure = fs.filter(f => f.pressure).length, support = fs.some(f => usefulSupport(f,c.psychic));
      const tailwind = fs.some(f => f.moveIds.has('tailwind')) && fs.filter(f => f.pressure && f.speed >= 80).length >= 2;
      const room = fs.some(f => f.moveIds.has('trickroom')) && fs.filter(f => f.slow).length >= 2 && protectsSetup(c);
      const speed = tailwind || room || fs.some(f => f.speedControl.some(m => SOFT_SPEED.has(m) && !blockedByPsychic(f,m,c.psychic)));
      const modes = [];
      for (const w of c.setters) if (fs.filter(f => f.benefits[w]).length >= 2 && !fs.some(f => ['cloudnine','airlock'].includes(f.activeAbility)))
        modes.push({kind:w,label:`${WEATHER[w]} core`,description:'Weather support + matching attackers.'});
      if (room) modes.push({kind:'room',label:'Trick Room core',description:'Protected setup + slow attackers.'});
      if (tailwind) modes.push({kind:'tailwind',label:'Tailwind core',description:'Speed support + offensive pressure.'});
      if (c.psychic && fs.some(f => f.moveIds.has('expandingforce'))) modes.push({kind:'psychic',label:'Psychic Terrain core',description:'Terrain support + Expanding Force.'});
      if (pressure >= 3) modes.push({kind:'offense',label:'Offense core',description:'Three or more damage options.'});
      modes.push({kind:'balance',label:'Balance core',description:support ? 'Attackers + supporting utility.' : 'Flexible four-Pokémon selection.'});
      candidates.push({slots,megaSlot:megaSlots[0] ?? null,modes,score:Math.min(pressure,3) + Number(support) + Number(speed) + Number(room || tailwind) + (megaSlots.length === 1 ? 1.4 : 0)});
    }
    // Prefer supported plans, then vary the label and the selected Pokémon.
    // Ranking is deterministic and does not change generation's random stream.
    const chosen = [], usedModes = new Set();
    const megaSlots = team.map((s,i) => resolve(s.pokemon).megaOnly ? i : -1).filter(i => i >= 0);
    while (chosen.length < 4 && candidates.length) {
      const uncovered = megaSlots.filter(i => !chosen.some(core => core.slots.includes(i)));
      const available = 4-chosen.length <= uncovered.length ? candidates.filter(c => uncovered.includes(c.megaSlot)) : candidates;
      if (!available.length) break;
      const ranked = available.map(candidate => {
        const mode = candidate.modes.find(m => !usedModes.has(m.kind)) || candidate.modes[0];
        const overlap = chosen.length ? Math.max(...chosen.map(core => core.slots.filter(i => candidate.slots.includes(i)).length)) : 0;
        return {candidate,mode,rank:candidate.score + (!usedModes.has(mode.kind) ? 1.5 : 0) + (uncovered.includes(candidate.megaSlot) ? 1 : 0) - overlap * .35};
      }).sort((a,b) => b.rank-a.rank || a.candidate.slots.join('').localeCompare(b.candidate.slots.join('')));
      const {candidate,mode} = ranked[0];
      chosen.push({slots:[...candidate.slots],megaSlot:candidate.megaSlot,...mode}); usedModes.add(mode.kind);
      candidates.splice(candidates.indexOf(candidate),1);
    }
    return chosen;
  }
  function identityFor(team, pref) {
    const c = fieldContext(team), weather = c.setters.size === 1 ? [...c.setters][0] : 'any';
    const usable = f => f.speedControl.filter(m => !blockedByPsychic(f,m,c.psychic));
    const tailwind = c.fs.some(f => usable(f).includes('tailwind'));
    const trickRoom = c.fs.some(f => f.moveIds.has('trickroom'));
    const slowAttackers = c.fs.filter(f => f.slow).length;
    const fastAttackers = c.fs.filter(f => f.pressure && f.speed >= 110).length;
    const supportedRoom = trickRoom && slowAttackers >= 2 && protectsSetup(c);
    const roomDenial = c.fs.some(f => f.moveIds.has('trickroom') && f.moveIds.has('imprison'));
    const otherSpeed = [...new Set(c.fs.flatMap(usable).filter(m => SOFT_SPEED.has(m)))].slice(0,2);
    let title, summary;
    if (tailwind && supportedRoom) {
      title = weather === 'any' ? 'Mixed speed' : `${WEATHER[weather]} with mixed speed`;
      summary = 'Has both Tailwind and a supported Trick Room mode, allowing faster or slower pairings depending on the matchup.';
    } else if (supportedRoom) {
      title = weather === 'any' ? 'Trick Room team' : `${WEATHER[weather]} Trick Room`;
      summary = `Uses Trick Room around several slow attackers and supporting options.${fastAttackers ? ' Faster damage options remain available while Trick Room is inactive.' : ''}`;
    } else if (tailwind) {
      title = trickRoom ? (weather === 'any' ? 'Flexible balance' : `${WEATHER[weather]} balance`) : (weather === 'any' ? 'Tailwind team' : `${WEATHER[weather]} with Tailwind`);
      summary = 'Uses Tailwind alongside a flexible mix of damage and utility.';
      if (trickRoom) summary += roomDenial ? ' Imprison with Trick Room can deny opposing Trick Room.' : ' Trick Room is also present, but the selected sets offer limited support for a slow mode.';
    } else {
      title = weather === 'any' ? 'Flexible balance' : `${WEATHER[weather]} balance`;
      summary = otherSpeed.length ? `Uses ${listText(otherSpeed.map(canonicalMove))} alongside a flexible mix of damage and utility.` : 'Combines damage with supporting and flexible matchup options.';
      if (trickRoom) summary += roomDenial ? ' Imprison with Trick Room can deny opposing Trick Room.' : ' Trick Room is present without a full slow mode.';
    }
    const synergy = teamSynergy(team,metadata), notes = [...synergy.notes];
    if (team.filter(s => resolve(s.pokemon).megaOnly).length === 2) notes.push('Two Mega options: choose one for each battle. The suggested cores offer separate Mega lineups.');
    if (c.terrain.size > 1) notes.push('Only one of the selected terrains can be active at a time.');
    if (c.psychic && c.fs.some(f => [...f.moveIds].some(m => blockedByPsychic(f,m,true)))) notes.push('Psychic Terrain limits priority attacks and Prankster status moves aimed at grounded foes.');
    const weatherSetterCount = weather === 'any' ? 0 : c.fs.filter(f => f.weather.has(weather)).length;
    if (weatherSetterCount > 1) notes.push(`More than one set supplies ${WEATHER[weather].toLowerCase()}.`);
    return {title, summary, speedPlan:supportedRoom && !tailwind ? 'trick-room' : tailwind ? 'tailwind' : 'balanced', weather, notes, synergyLinks:synergy.links, supportedSelections:synergy.bringFour, suggestedCores:suggestedCores(team),
      speedModes:[...(tailwind ? ['tailwind'] : []), ...(supportedRoom ? ['trick-room'] : []), ...(otherSpeed.length ? ['other-control'] : [])],
      incidentalTrickRoom:trickRoom && !supportedRoom, terrainModes:[...c.terrain], weatherSetterCount};
  }
  const setSignature = set => [id(set.pokemon?.species), id(set.item), id(set.ability), spreadKey(set.spread), [...(set.moves || [])].map(id).sort().join('/')].join('|');
  function buildRequest(request = {}) {
    const started = globalThis.performance?.now?.() || Date.now();
    const original = Array.isArray(request.team) ? copy(request.team) : [];
    const diagnostics = {attempts:0, setAttempts:0, candidateDraws:0};
    const fail = (code, message, details = []) => ({ok:false, team:original, message, error:{code, message, details}, diagnostics:{...diagnostics, milliseconds:(globalThis.performance?.now?.() || Date.now())-started}});
    if (original.length !== 0 && original.length !== 6) return fail('INVALID_REQUEST', 'Provide a complete six-Pokémon team, or start with an empty team.');
    if (request.preferences && (!Array.isArray(request.preferences.pokemon || []) || !Array.isArray(request.preferences.moves || []))) return fail('INVALID_REQUEST', 'Pokémon anchors and required moves must be lists.');
    const pref = preferences(request.preferences), action = request.action || 'build', index = request.index;
    if (!['build','reroll-unlocked','reroll-set','reroll-pokemon'].includes(action)) return fail('INVALID_REQUEST', 'This team action is not supported.');
    if (!['any','rain','sun','sand','snow'].includes(pref.weather) || !['any','trick-room','tailwind','balanced'].includes(pref.speed)) return fail('INVALID_REQUEST', 'Choose a supported weather and speed plan.');
    if (pref.pokemon.length > 6 || pref.moves.length > 12) return fail('INVALID_REQUEST', 'Choose at most six Pokémon anchors and twelve required moves.');
    const anchors = [];
    for (const name of pref.pokemon) {
      const p = resolve(name); if (!p || !record(p).available) return fail('DATA_UNAVAILABLE', `${name} has no complete supported option pool in this snapshot.`, [{species:name}]);
      anchors.push(p);
    }
    for (const move of pref.moves) if (!available.some(p => record(p).moveIds.has(id(move)))) return fail('DATA_UNAVAILABLE', `${move} has no qualifying observed support in this snapshot.`, [{move}]);
    if (new Set(anchors.map(p => record(p).key)).size !== anchors.length) return fail('CONSTRAINT_CONFLICT', 'The selected anchors include two forms of the same species.');
    if (anchors.filter(p => p.megaOnly).length > 2) return fail('CONSTRAINT_CONFLICT', 'Choose at most two Mega anchors for this team.');
    const locks = new Set(request.locks || []);
    if ([...locks].some(i => !Number.isInteger(i) || i < 0 || i > 5 || !original[i])) return fail('INVALID_REQUEST', 'A locked slot does not contain an existing Pokémon.');
    const single = action === 'reroll-set' || action === 'reroll-pokemon';
    if (single && (original.length !== 6 || !Number.isInteger(index) || index < 0 || index > 5)) return fail('INVALID_REQUEST', 'Choose an existing card to reroll.');
    if (single && locks.has(index)) return fail('CONSTRAINT_CONFLICT', 'Unlock this Pokémon before changing it.', [{slot:index}]);
    if (action === 'reroll-pokemon' && pref.pokemon.some(name => id(name) === id(original[index].pokemon?.species))) return fail('CONSTRAINT_CONFLICT', 'Remove this Pokémon’s anchor before replacing its species.', [{slot:index}]);
    const fixed = Array.from({length:6}, (_, i) => single ? (i === index ? null : original[i]) : locks.has(i) ? original[i] : null);
    const fixedSets = fixed.filter(Boolean), fixedSpecies = new Set(), fixedItems = new Set();
    for (let slot = 0; slot < 6; slot++) if (fixed[slot]) {
      const set = fixed[slot], problems = validateSet(set);
      if (problems.length) return fail('CONSTRAINT_CONFLICT', `The fixed set in slot${slot+1} no longer meets the supported-set rules. Unlock it to rebuild.`, problems.map(x => ({...x, slot})));
      const key = record(resolve(set.pokemon)).key, item = id(set.item);
      if (fixedSpecies.has(key) || fixedItems.has(item)) return fail('CONSTRAINT_CONFLICT', 'The fixed sets conflict with Species Clause or Item Clause.');
      fixedSpecies.add(key); fixedItems.add(item);
    }
    for (const p of anchors) if (fixedSets.some(s => record(resolve(s.pokemon)).key === record(p).key && id(s.pokemon.species) !== id(p.species))) return fail('CONSTRAINT_CONFLICT', `A locked form conflicts with ${displayName(p)}. Unlock it or remove the anchor.`);
    let required = anchors.filter(p => !fixedSets.some(s => id(s.pokemon.species) === id(p.species)));
    const pinned = action === 'reroll-set' ? resolve(original[index].pokemon) : null;
    if (pinned && !required.includes(pinned)) required.push(pinned);
    const open = fixed.map((s,i) => s ? -1 : i).filter(i => i >= 0);
    if (required.length > open.length) return fail('CONSTRAINT_CONFLICT', 'The anchors and fixed sets need more than six slots.');
    const fixedMegas = fixedSets.filter(s => resolve(s.pokemon).megaOnly);
    if (fixedMegas.length + required.filter(p => p.megaOnly).length > 2) return fail('CONSTRAINT_CONFLICT', 'The fixed and requested sets contain more than two Mega candidates.');
    if (!open.length) {
      const issues = validateTeam(original, pref);
      if (issues.length) return fail('CONSTRAINT_CONFLICT', 'All sets are locked, but the requested strategy is not satisfied. Unlock a slot or change the constraints.', issues);
      return {ok:true, team:original, identity:identityFor(original,pref), message:'All six sets are locked and have been kept.', diagnostics:{...diagnostics, milliseconds:(globalThis.performance?.now?.() || Date.now())-started}};
    }
    const initialPlan = planFrom(fixedSets, pref, required);
    if (initialPlan.conflictingWeather.length > 1) return fail('CONSTRAINT_CONFLICT', 'The selected anchors, moves, or fixed sets require conflicting weather.', initialPlan.conflictingWeather.map(weather => ({weather})));
    const chosenRequiredMega = required.find(p => p.megaOnly) || (fixedMegas[0] && resolve(fixedMegas[0].pokemon));
    if (!chosenRequiredMega && required.length === open.length) return fail('CONSTRAINT_CONFLICT', 'Reserve one open slot for a Mega, or choose a Mega form as an anchor.');
    const occupied = new Set([...fixedSpecies, ...required.map(p => record(p).key)]), excludedName = action === 'reroll-pokemon' ? id(original[index].pokemon.species) : null;
    const optionsMega = chosenRequiredMega ? [chosenRequiredMega] : megas.filter(p => !occupied.has(record(p).key) && !fixedItems.has(id(p.megaStone)) && speciesWeatherPossible(p, initialPlan.weather) && id(p.species) !== excludedName);
    if (!optionsMega.length) return fail('CONSTRAINT_CONFLICT', 'No supported Mega fits the anchors, fixed items, and weather.');
    if (chosenRequiredMega && !speciesWeatherPossible(chosenRequiredMega, initialPlan.weather)) return fail('CONSTRAINT_CONFLICT', `${displayName(chosenRequiredMega)} cannot support the selected weather plan.`);
    const level = clamp(Number(request.usagePreference ?? 50), 0, 100), globalWeights = cachedSpeciesWeights(level);
    const plannedSetters = new Set([...fieldContext(fixedSets).setters, ...required.flatMap(p => [...guaranteedSetters(p)])]);
    const drawMega = () => pick(optionsMega, optionsMega.map(p => globalWeights[record(p).index] * ([...guaranteedSetters(p)].some(w => plannedSetters.has(w)) ? .55 : 1)));
    let selectedMega = chosenRequiredMega || drawMega(), lastIssues = [], lastNeed = null;
    // Occasionally reserve an alternative Mega, without a UI setting. This is
    // a variety heuristic, not an observed tournament frequency. Constrained
    // requests can fall back to one Mega after half of the search budget.
    const preferSecondMega = !single && fixedMegas.length + required.filter(p => p.megaOnly).length < 2 && open.length > required.length + Number(!chosenRequiredMega) && random() < .25;
    const maxAttempts = 32;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      diagnostics.attempts++;
      // An unconstrained Mega is retried before resampling; all eligible Megas
      // have equal usage-based weight at zero; existing anchors and locked
      // weather setters can still affect contextual compatibility.
      if (!chosenRequiredMega && attempt > 0 && attempt % 8 === 0) selectedMega = drawMega();
      const trial = fixed.slice(), pending = new Map(), plannedRows = [...required];
      if (!chosenRequiredMega && !plannedRows.includes(selectedMega)) plannedRows.unshift(selectedMega);
      if (preferSecondMega && attempt < 16) {
        const used = new Set([...fixedSpecies,...plannedRows.map(p => record(p).key)]);
        const stones = new Set([...fixedItems,...plannedRows.filter(p => p.megaOnly).map(p => id(p.megaStone))]);
        const alternatives = megas.filter(p => !used.has(record(p).key) && !stones.has(id(p.megaStone)) && planFrom(fixedSets,pref,[...plannedRows,p],selectedMega).conflictingWeather.length <= 1);
        const second = pick(alternatives,alternatives.map(p => globalWeights[record(p).index] * (1 + (record(selectedMega).teammates.get(id(p.species)) || 0))));
        if (second) plannedRows.push(second);
      }
      const freeSlots = [...open];
      if (pinned) { pending.set(index, pinned); freeSlots.splice(freeSlots.indexOf(index),1); }
      for (const p of plannedRows) if (p !== pinned) pending.set(freeSlots.shift(), p);
      const plan = planFrom(fixedSets, pref, plannedRows, selectedMega, true);
      if (plan.conflictingWeather.length > 1) { lastIssues = [ISSUE('WEATHER_CONFLICT','A sampled Mega requires incompatible weather.')]; continue; }
      let failed = false;
      while (trial.some(s => !s)) {
        const selected = trial.filter(Boolean), context = fieldContext(selected);
        if (context.weather.size > 1) { failed = true; break; }
        if (plan.weather === 'any' && context.weather.size === 1) plan.weather = [...context.weather][0];
        if (!plan.primaryTerrain && context.terrain.size === 1) plan.primaryTerrain = [...context.terrain][0];
        const usedSpecies = new Set(selected.map(s => record(resolve(s.pokemon)).key)), usedItems = new Set(selected.map(s => id(s.item))), pendingSpecies = new Set([...pending.values()].map(p => record(p).key));
        const vacant = trial.map((s,i) => s ? -1 : i).filter(i => i >= 0), genericSlots = vacant.filter(i => !pending.has(i));
        const feasible = p => !usedSpecies.has(record(p).key) && speciesWeatherPossible(p,plan.weather) && record(p).q.items.some(x => !usedItems.has(id(x.name))) && !(single && action === 'reroll-pokemon' && id(p.species) === excludedName);
        const forcedCandidates = [...pending].filter(([,p]) => feasible(p)).map(([slot,p]) => ({p, slot, forced:true}));
        const genericCandidates = genericSlots.length ? ordinary.filter(p => !pendingSpecies.has(record(p).key) && feasible(p) && (!plan.primaryTerrain || !intrinsicTerrain(p) || intrinsicTerrain(p) === plan.primaryTerrain)).map(p => ({p, slot:genericSlots[0], forced:false})) : [];
        const candidates = [...forcedCandidates, ...genericCandidates], pendingRows = [...pending.values()];
        const reservations = new Map(candidates.map(c => [c.p,new Set(reservedWeather(pendingRows,c.p))]));
        if (!candidates.length) { failed = true; lastIssues = [ISSUE('NO_CANDIDATES','No remaining Pokémon fits the reserved species and items.')]; break; }
        const missing = needsFor(selected, pref, plan);
        let need = null, eligible = candidates;
        if (missing.length) {
          const ranked = missing.map(n => ({need:n, options:candidates.filter(c => supports(c.p,n))})).sort((a,b) => a.options.length-b.options.length);
          if (!ranked[0].options.length) { failed = true; lastNeed = ranked[0].need; break; }
          need = ranked[0].need; eligible = ranked[0].options;
        } else if (forcedCandidates.length) eligible = forcedCandidates;
        let accepted = false, fallback = null;
        for (let draw = 0; eligible.length && draw < 10; draw++) {
          diagnostics.candidateDraws++;
          // Fulfill a missing field with an already-reserved guaranteed setter
          // first. If its actual set fails, ordinary candidates remain available.
          const scheduled = need?.kind === 'weather' ? eligible.filter(c => c.forced && guaranteedSetters(c.p).has(need.weather)) : [];
          const drawPool = scheduled.length ? scheduled : eligible;
          const candidate = pick(drawPool, drawPool.map(c => {
            const r = record(c.p); let w = globalWeights[r.index] * (c.forced ? 3 : 1);
            const coverage = missing.reduce((sum,n) => sum + Number(supports(c.p,n)), 0); w *= 1 + Math.min(coverage,3) * .12;
            if (!required.includes(c.p) && ([...guaranteedSetters(c.p)].some(weather => context.setters.has(weather) || reservations.get(c.p).has(weather)) || need?.kind === 'weather' && reservations.get(c.p).has(need.weather))) w *= .55;
            if (selected.length) {
              let signal = 0; for (const s of selected) { const other = resolve(s.pokemon), or = record(other); signal += Math.max(r.teammates.get(id(other.species)) || r.teammates.get(id(other.baseSpecies)) || 0, or.teammates.get(id(c.p.species)) || or.teammates.get(id(c.p.baseSpecies)) || 0); }
              w *= 1 + (missing.length ? .7 : .35) * signal / selected.length;
              const types = selected.flatMap(s => resolve(s.pokemon).types); if (c.p.types.some(t => types.filter(x => x === t).length >= 3)) w *= .8;
            }
            return Math.max(w, 1e-12);
          }));
          const req = requestFor(candidate.p, need, selected, pref, plan, vacant.length-1, [...pending.values()].filter(p => p !== candidate.p));
          diagnostics.setAttempts++;
          const set = makeSet(candidate.p, usedItems, candidate.p.megaOnly, req);
          if (set && !(action === 'reroll-set' && candidate.slot === index && setSignature(set) === setSignature(original[index]))) {
            const f = facts(set), combinedWeather = new Set([...context.weather, ...f.weather, ...f.needsWeather]);
            // Automatic partners do not accidentally replace an established terrain.
            const terrainConflict = !candidate.forced && plan.primaryTerrain && [...f.terrain].some(t => t !== plan.primaryTerrain);
            if (combinedWeather.size <= 1 && !terrainConflict) {
              const fit = compatibility(set,selected,{forced:required.includes(candidate.p),reservedWeather:req.reservedWeather});
              if (!fallback || fit.multiplier > fallback.fit) fallback = {candidate,set,fit:fit.multiplier};
              if (scheduled.includes(candidate) || random() < fit.multiplier) { trial[candidate.slot] = set; pending.delete(candidate.slot); accepted = true; break; }
            }
          }
          eligible = eligible.filter(c => c !== candidate);
        }
        if (!accepted && fallback) { trial[fallback.candidate.slot] = fallback.set; pending.delete(fallback.candidate.slot); accepted = true; }
        if (!accepted) { failed = true; lastNeed = need; break; }
      }
      if (failed) continue;
      const issues = validateTeam(trial,pref);
      if (issues.length) { lastIssues = issues; continue; }
      // Retain complete locked snapshots and positions, including their source notes.
      if ([...locks].some(slot => JSON.stringify(trial[slot]) !== JSON.stringify(original[slot]))) return fail('ENGINE_ERROR','A locked set could not be preserved exactly.');
      return {ok:true, team:trial.map(copy), identity:identityFor(trial,pref), message:single ? 'Updated the selected card; every other set was kept.' : locks.size ? `Team ready; ${locks.size} locked ${locks.size === 1 ? 'set was' : 'sets were'} kept.` : 'Team ready.', diagnostics:{...diagnostics, milliseconds:(globalThis.performance?.now?.() || Date.now())-started}};
    }
    const details = lastIssues.length ? lastIssues : lastNeed ? [{need:lastNeed}] : [];
    return fail('SEARCH_EXHAUSTED', 'No complete supported team was found within the search budget. Your current team is unchanged; try unlocking a slot or using fewer Pokémon anchors.', details);
  }
  function catalog() {
    return {pokemon:pool.map(p => ({species:p.species, displayName:displayName(p), baseSpecies:p.baseSpecies, available:record(p).available, megaOnly:p.megaOnly, megaAbility:p.megaOnly ? canonicalAbility(record(p).active[0]) : null, types:[...p.types], usage:observedUsage(p), ...(!record(p).available ? {unavailableReason:'No complete observed option pool is available for this form.'} : {})})), moves:[...new Set(available.flatMap(p => record(p).q.moves.map(x => x.name)))].sort(), snapshot:{month:poolData.month, regulation:poolData.regulation, speciesCount:pool.length, availableCount:available.length, megaCount:megas.length, source:poolData.source || 'Bundled observed statistics', sourceUrls:poolData.sourceUrls || {}, statScale:'champions-sp'}};
  }
  return {catalog, getPool:() => pool, resetSeed,
    build:request => buildRequest(request), validateTeam:(team, prefs) => validateTeam(team, prefs), validateSet:set => validateSet(set), inspectSet:set => inspectSet(set), makeSet:(...args) => makeSet(...args),
    debug:{qualifiedOptions, abilityRows, generationEligible, usageWeight, observedUsage, normalizeSpread, slowSpread, spreadCompatible, offensiveProfile, speciesKey, displayName, optionRate, trainedSpread, qualityIssues, meets, compatibility, reservedWeather,
      describeTeam:(team,pref={}) => { for (const set of team) inspected.delete(set); return identityFor(team,preferences(pref)); },
      allyAttack:(set,move) => allyAttack(computeFacts(set),move), safePartner,
      blockedByPsychic:(set,move,psychic=true) => blockedByPsychic(computeFacts(set),move,psychic),
      protectsSetup:sets => protectsSetup(fieldContext(sets)), effectiveSpeed:set => computeFacts(set)?.speed,
      usableSpeedControl:(set,psychic=false) => { const f=computeFacts(set); return f.speedControl.filter(m=>!blockedByPsychic(f,m,psychic)).map(canonicalMove); },
      usefulSupport:(set,psychic=false) => usefulSupport(computeFacts(set),psychic)
    }
  };
}
