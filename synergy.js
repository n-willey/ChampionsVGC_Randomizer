/* Shared generation policies. These are not additional game-legality rules.
 * Sources and limitations: SYNERGY.md. No live data or invented joint frequencies.
 */
const id = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const FIELD_RULES = [
  {move:'electroshot', kind:'weather', value:'rain', label:'Electro Shot', source:'electro-shot'},
  {move:'solarbeam', kind:'weather', value:'sun', label:'Solar Beam', herb:true, source:'solar-beam'},
  {move:'solarblade', kind:'weather', value:'sun', label:'Solar Blade', herb:true, source:'solar-blade'},
  {move:'auroraveil', kind:'weather', value:'snow', label:'Aurora Veil', source:'aurora-veil'},
  {move:'expandingforce', kind:'terrain', value:'psychic', label:'Expanding Force', grounded:true, source:'expanding-force'},
];
export const MOVE_RULES = [
  {move:'spitup', requires:'stockpile', label:'Spit Up', source:'spit-up'},
  {move:'swallow', requires:'stockpile', label:'Swallow', source:'swallow'},
  {move:'sleeptalk', requires:'rest', unlessAbility:'comatose', label:'Sleep Talk', source:'sleep-talk'},
  {move:'snore', requires:'rest', unlessAbility:'comatose', label:'Snore', source:'snore'},
];
const seedTerrain = {grassyseed:'grassy', psychicseed:'psychic', electricseed:'electric', mistyseed:'misty'};
const abilityWeather = {swiftswim:'rain', chlorophyll:'sun', solarpower:'sun', sandrush:'sand', slushrush:'snow'};
const weatherAbility = {drizzle:'rain', primordialsea:'rain', drought:'sun', desolateland:'sun', sandstream:'sand', snowwarning:'snow'};
const weatherMove = {raindance:'rain', sunnyday:'sun', sandstorm:'sand', snowscape:'snow', chillyreception:'snow'};
const terrainAbility = {grassysurge:'grassy', psychicsurge:'psychic', electricsurge:'electric', mistysurge:'misty'};
const terrainMove = {grassyterrain:'grassy', psychicterrain:'psychic', electricterrain:'electric', mistyterrain:'misty'};
const flagAbilities = {strongjaw:'bite', ironfist:'punch', megalauncher:'pulse', sharpness:'slicing', punkrock:'sound', toughclaws:'contact'};
const rockWeather = {damprock:'rain', heatrock:'sun', smoothrock:'sand', icyrock:'snow'};
const sleepImmune = new Set(['insomnia','vitalspirit','sweetveil','comatose','purifyingsalt']);
const fail = (code, message, path = 'moves') => ({code, message, path, severity:'error'});

export function describeSet(set, metadata) {
  const form = metadata.pokedex[id(set?.pokemon?.species || set?.species)] || {};
  const mega = /-Mega(?:-[XYZ])?$/.test(form.name || set?.pokemon?.species || set?.species || '');
  const ability = mega ? id(Object.values(form.abilities || {})[0]) : id(set?.ability);
  const entryAbility = id(set?.ability), item = id(set?.item);
  const moves = new Set((Array.isArray(set?.moves) ? set.moves : []).map(id));
  const weather = new Set([entryAbility,ability].map(a => weatherAbility[a]).filter(Boolean));
  const terrain = new Set([entryAbility,ability].map(a => terrainAbility[a]).filter(Boolean));
  for (const m of moves) { if (weatherMove[m]) weather.add(weatherMove[m]); if (terrainMove[m]) terrain.add(terrainMove[m]); }
  // A retained Iron Ball is a deterministic grounding route; Gravity is temporal.
  const grounded = item === 'ironball' && ability !== 'klutz' ||
    !(form.types || []).includes('Flying') && !['levitate','eelevate'].includes(ability) && !(item === 'airballoon' && ability !== 'klutz');
  return {ability, entryAbility, item, moves, weather, terrain, grounded, form};
}

export function fieldRequirements(set, metadata) {
  const f = describeSet(set, metadata), requirements = [];
  for (const rule of FIELD_RULES) if (f.moves.has(rule.move)) {
    if (rule.herb && f.item === 'powerherb' && f.ability !== 'klutz' && metadata.items.powerherb && !metadata.items.powerherb.isNonstandard) continue;
    requirements.push({...rule, reason:rule.label});
  }
  if (abilityWeather[f.ability]) requirements.push({kind:'weather',value:abilityWeather[f.ability],reason:metadata.abilities?.[f.ability]?.name || f.ability});
  if (seedTerrain[f.item]) requirements.push({kind:'terrain',value:seedTerrain[f.item],reason:metadata.items[f.item]?.name || f.item});
  return requirements;
}

export function requiredCompanions(move, ability) {
  return MOVE_RULES.filter(r => r.move === id(move) && r.unlessAbility !== id(ability)).map(r => r.requires);
}

export function setSynergyIssues(set, metadata) {
  const f = describeSet(set, metadata), out = [];
  for (const r of MOVE_RULES) if (f.moves.has(r.move) && r.unlessAbility !== f.ability && !f.moves.has(r.requires))
    out.push(fail('SYNERGY_MOVE_DEPENDENCY', `${r.label} needs ${metadata.moves[r.requires]?.name || r.requires} for this builder's activation plan.`));
  if (f.moves.has('rest') && sleepImmune.has(f.ability)) out.push(fail('SYNERGY_SLEEP_CONFLICT', 'Rest cannot activate with this active ability.'));
  if (f.moves.has('expandingforce') && !f.grounded) out.push(fail('SYNERGY_GROUNDING', 'Expanding Force needs a grounded user to benefit from Psychic Terrain.'));
  if (f.item === 'lightclay' && !['reflect','lightscreen','auroraveil','trick','switcheroo'].some(m => f.moves.has(m))) out.push(fail('SYNERGY_ITEM_PURPOSE', 'Light Clay needs a screen move or an item-transfer plan.', 'item'));
  if (rockWeather[f.item] && !f.weather.has(rockWeather[f.item]) && !['trick','switcheroo'].some(m => f.moves.has(m))) out.push(fail('SYNERGY_ITEM_PURPOSE', 'A weather-extending rock needs a matching setter on its holder or an item-transfer plan.', 'item'));
  if (f.item === 'throatspray' && ![...f.moves].some(m => metadata.moves[m]?.flags?.sound)) out.push(fail('SYNERGY_ITEM_PURPOSE', 'Throat Spray needs a sound move.', 'item'));
  if (f.moves.has('belch') && (!metadata.items[f.item]?.isBerry || f.ability === 'klutz')) out.push(fail('SYNERGY_ITEM_PURPOSE', 'Belch needs a usable berry for this builder’s activation plan.', 'item'));
  return out;
}

// Modest relative sampling preferences, not probabilities or measured effect sizes.
export function moveSynergyWeight(move, {ability, item, selected = [], weather = 'any', terrain = new Set(), partnerMoves = new Set()} = {}, metadata) {
  const key = id(move), m = metadata.moves[key] || {}, a = id(ability), held = id(item), chosen = new Set(selected.map(id));
  const attacks = m.category && m.category !== 'Status';
  let weight = 1;
  if (attacks && flagAbilities[a] && m.flags?.[flagAbilities[a]]) weight *= 1.8;
  if (a === 'technician' && attacks && m.basePower > 0 && m.basePower <= 60) weight *= 1.5;
  if (a === 'skilllink' && Array.isArray(m.multihit) && m.multihit[1] === 5) weight *= 2;
  if (a === 'prankster' && m.category === 'Status') weight *= 1.25;
  if (a === 'contrary') {
    if (m.target === 'self' && Object.values(m.boosts || {}).some(v => v > 0)) weight *= .1;
    if (['superpower','leafstorm','overheat','dracometeor','closecombat','armorcannon'].includes(key)) weight *= 1.8;
  }
  if (key === 'bodypress' && (a === 'stamina' || [...chosen].some(k => metadata.moves[k]?.target === 'self' && metadata.moves[k]?.boosts?.def > 0))) weight *= 2;
  if (chosen.has('bodypress') && m.target === 'self' && m.boosts?.def > 0 && a !== 'contrary') weight *= 2;
  if (['storedpower','powertrip'].includes(key) && (a === 'speedboost' || [...chosen].some(k => metadata.moves[k]?.target === 'self' && Object.values(metadata.moves[k]?.boosts || {}).some(v => v > 0)))) weight *= 1.8;
  if (key === 'sleeptalk' && chosen.has('rest') || key === 'rest' && chosen.has('sleeptalk')) weight *= 2;
  if (key === 'acrobatics' && (a === 'unburden' && (metadata.items[held]?.isBerry || seedTerrain[held] || ['whiteherb','normalgem','focussash'].includes(held)))) weight *= 1.6;
  if (key === 'expandingforce' && terrain.has('psychic')) weight *= 2;
  if (['thunder','hurricane'].includes(key)) weight *= weather === 'rain' ? 1.8 : weather === 'sun' ? .25 : 1;
  if (key === 'blizzard' && weather === 'snow') weight *= 1.8;
  if (key === 'bodypress' && partnerMoves.has('coaching')) weight *= 1.5;
  return Math.max(.1, Math.min(weight, 4));
}

export function teamSynergy(team, metadata) {
  const profiles = team.map(s => describeSet(s, metadata));
  const issues = [], links = [], notes = [];
  team.forEach((set, index) => {
    for (const rule of fieldRequirements(set, metadata)) {
      const suppresses = p => ['cloudnine','airlock'].includes(p.ability);
      const providers = profiles.map((p,i) => p[rule.kind].has(rule.value) && !(rule.kind === 'weather' && (suppresses(p) || suppresses(profiles[index]))) ? i : -1).filter(i => i >= 0);
      if (!providers.length) issues.push(fail('SYNERGY_FIELD_SUPPORT', `${set?.pokemon?.species || set?.species}: ${rule.reason} needs team-provided ${rule.value} ${rule.kind === 'terrain' ? 'terrain' : 'weather'}.`, `team.${index}.moves`));
      else links.push({consumer:index, providers, kind:rule.kind, value:rule.value, reason:rule.reason});
    }
  });
  // Each focal set must have a support-closed bring-four option. Do not demand
  // that all six team members' different modes be simultaneously enabled.
  const bringFour = [];
  if (team.length === 6) for (let a=0;a<3;a++) for (let b=a+1;b<4;b++) for (let c=b+1;c<5;c++) for (let d=c+1;d<6;d++) {
    const slots = [a,b,c,d];
    if (links.some(l => slots.includes(l.consumer) && !l.providers.some(i => slots.includes(i)))) continue;
    bringFour.push(slots);
  }
  if (team.length === 6 && !issues.length) for (let i=0;i<6;i++) if (!bringFour.some(slots => slots.includes(i)))
    issues.push(fail('SYNERGY_BRING_FOUR', `${team[i]?.pokemon?.species || team[i]?.species} has no four-Pokémon selection containing its field support.`, `team.${i}`));
  for (const link of links) {
    const name = team[link.consumer].pokemon?.displayName || team[link.consumer].pokemon?.species || team[link.consumer].species;
    const providers = link.providers.map(i => team[i].pokemon?.displayName || team[i].pokemon?.species || team[i].species);
    notes.push(`${name}: ${link.reason} is supported by ${providers.join(' / ')} (${link.value}${link.kind === 'terrain' ? ' terrain' : ''}).`);
  }
  if (links.some(l => l.kind === 'weather') && profiles.some(p => ['cloudnine','airlock'].includes(p.ability))) notes.push('Cloud Nine or Air Lock suppresses weather effects while active; keep it off the field during the weather-dependent mode.');
  return {issues, links, bringFour, notes:[...new Set(notes)]};
}
