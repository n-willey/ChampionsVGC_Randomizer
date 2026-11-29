import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createEngine} from '../engine.js';
import {createValidator} from '../validation.js';
import {fieldRequirements, setSynergyIssues, teamSynergy, moveSynergyWeight} from '../synergy.js';

const read = name => JSON.parse(fs.readFileSync(new URL(`../public/${name}.fdf855709a394ed4.json`, import.meta.url)));
const data = {poolData:read('expanded_pool'),metadata:read('game_metadata'),evidence:read('evidence')};
const engine = createEngine({...data,seed:1}), validator = createValidator(data), metadata = data.metadata;
const clone = value => JSON.parse(JSON.stringify(value));
const set = (species, ability, moves, item='Leftovers') => ({pokemon:{species},ability,moves,item});
const rain = s => ['Drizzle','Primordial Sea'].includes(s.ability) || s.moves.includes('Rain Dance');
const build = (seed, preferences, extra={}) => {
  engine.resetSeed(seed);
  const result = engine.build({preferences,...extra});
  assert.equal(result.ok,true,JSON.stringify(result.error));
  assert.deepEqual(engine.validateTeam(result.team,preferences),[]);
  assert.deepEqual(validator.validateTeam(result.team,preferences),[]);
  return result;
};

test('Electro Shot requires rain even with unavailable Power Herb', () => {
  for (const item of ['Leftovers','Power Herb']) assert.ok(fieldRequirements(set('Archaludon','Stamina',['Electro Shot'],item),metadata).some(r=>r.value==='rain'));
  assert.equal(fieldRequirements(set('Archaludon','Stamina',['Flash Cannon']),metadata).length,0);
});

test('Solar Beam permits only an active, legal Power Herb exception', () => {
  const s=set('Charizard','Blaze',['Solar Beam'],'Power Herb');
  assert.ok(fieldRequirements(s,metadata).some(r=>r.value==='sun'));
  const legal={...metadata,items:{...metadata.items,powerherb:{...metadata.items.powerherb,isNonstandard:null}}};
  assert.equal(fieldRequirements(s,legal).length,0);
  s.ability='Klutz';
  assert.ok(fieldRequirements(s,legal).some(r=>r.value==='sun'));
});

test('Sleep Talk/Snore reserve Rest, with an explicit Comatose exception', () => {
  for (const move of ['Sleep Talk','Snore']) {
    assert.ok(setSynergyIssues(set('Snorlax','Thick Fat',[move]),metadata).some(x=>x.code==='SYNERGY_MOVE_DEPENDENCY'));
    assert.deepEqual(setSynergyIssues(set('Snorlax','Thick Fat',[move,'Rest']),metadata),[]);
    assert.deepEqual(setSynergyIssues(set('Komala','Comatose',[move]),metadata),[]);
  }
  assert.ok(setSynergyIssues(set('Komala','Comatose',['Rest']),metadata).some(x=>x.code==='SYNERGY_SLEEP_CONFLICT'));
});

test('Stockpile prerequisites and held-item purpose checks', () => {
  for (const move of ['Spit Up','Swallow']) {
    assert.ok(setSynergyIssues(set('Snorlax','Thick Fat',[move]),metadata).length);
    assert.deepEqual(setSynergyIssues(set('Snorlax','Thick Fat',[move,'Stockpile']),metadata),[]);
  }
  assert.ok(setSynergyIssues(set('Grimmsnarl','Prankster',['Spirit Break'],'Light Clay'),metadata).length);
  assert.deepEqual(setSynergyIssues(set('Grimmsnarl','Prankster',['Reflect'],'Light Clay'),metadata),[]);
  assert.deepEqual(setSynergyIssues(set('Grimmsnarl','Prankster',['Trick'],'Light Clay'),metadata),[]);
  assert.ok(setSynergyIssues(set('Snorlax','Thick Fat',['Belch']),metadata).length);
  assert.deepEqual(setSynergyIssues(set('Snorlax','Thick Fat',['Belch'],'Sitrus Berry'),metadata),[]);
});

test('Expanding Force needs Psychic Terrain and deterministic grounding', () => {
  assert.ok(fieldRequirements(set('Armarouge','Flash Fire',['Expanding Force']),metadata).some(r=>r.value==='psychic'));
  for (const [species,ability,item] of [['Armarouge','Flash Fire','Air Balloon'],['Bronzong','Levitate','Leftovers'],['Charizard','Blaze','Leftovers']])
    assert.ok(setSynergyIssues(set(species,ability,['Expanding Force'],item),metadata).some(x=>x.code==='SYNERGY_GROUNDING'));
  assert.deepEqual(setSynergyIssues(set('Bronzong','Levitate',['Expanding Force'],'Iron Ball'),metadata),[]);
});

test('Post-Mega ability, rather than passive entry ability, determines requirements', () => {
  const s=set('Charizard-Mega-Y','Solar Power',['Heat Wave'],'Charizardite Y');
  assert.equal(fieldRequirements(s,metadata).length,0);
  const summary=teamSynergy([s,set('Venusaur','Chlorophyll',['Energy Ball'])],metadata);
  assert.deepEqual(summary.issues,[]);
  assert.deepEqual(summary.links[0].providers,[0]);
});

test('A weather-suppressing setter cannot satisfy a weather dependency', () => {
  const team=[set('Archaludon','Stamina',['Electro Shot']),set('Golduck','Cloud Nine',['Rain Dance'])];
  assert.ok(teamSynergy(team,metadata).issues.some(x=>x.code==='SYNERGY_FIELD_SUPPORT'));
  team.push(set('Pelipper','Drizzle',['Hurricane']));
  const supported=teamSynergy(team,metadata);
  assert.deepEqual(supported.issues,[]);
  assert.deepEqual(supported.links[0].providers,[2]);
  assert.ok(supported.notes.some(n=>n.includes('suppresses weather')));
});

test('New policies tolerate malformed sets while legality validation reports them', () => {
  assert.doesNotThrow(()=>setSynergyIssues(null,metadata));
  assert.doesNotThrow(()=>setSynergyIssues({moves:'Electro Shot'},metadata));
  assert.ok(validator.validateTeam([null]).length);
});

test('Ability and move pair preferences are bounded and conditional', () => {
  assert.ok(moveSynergyWeight('Body Press',{ability:'Stamina'},metadata)>moveSynergyWeight('Body Press',{ability:'Sturdy'},metadata));
  assert.ok(moveSynergyWeight('Body Press',{selected:['Iron Defense']},metadata)>1);
  assert.ok(moveSynergyWeight('Iron Defense',{selected:['Body Press']},metadata)>1);
  assert.ok(moveSynergyWeight('Psychic Fangs',{ability:'Strong Jaw'},metadata)>1);
  assert.equal(moveSynergyWeight('Psychic Fangs',{ability:'Iron Fist'},metadata),1);
  assert.ok(moveSynergyWeight('Bullet Seed',{ability:'Skill Link'},metadata)>1);
  assert.ok(moveSynergyWeight('Superpower',{ability:'Contrary'},metadata)>1);
  assert.ok(moveSynergyWeight('Swords Dance',{ability:'Contrary'},metadata)<1);
  assert.ok(moveSynergyWeight('Hurricane',{weather:'sun'},metadata)<1);
});

test('Required Electro Shot generates actual rain support', () => {
  const r=build(1,{pokemon:['Archaludon'],moves:['Electro Shot']});
  assert.ok(r.team.find(s=>s.pokemon.species==='Archaludon').moves.includes('Electro Shot'));
  assert.ok(r.team.some(rain));
  assert.ok(r.identity.notes.some(n=>n.includes('Electro Shot')));
});

test('Sun anchor yields Archaludon without Electro Shot', () => {
  const r=build(4,{pokemon:['Archaludon','Charizard-Mega-Y']});
  assert.ok(!r.team.find(s=>s.pokemon.species==='Archaludon').moves.includes('Electro Shot'));
});

test('Impossible sun + required Electro Shot request fails atomically', () => {
  const original=build(5,{pokemon:['Archaludon','Pelipper']}).team;
  engine.resetSeed(5);
  const r=engine.build({team:original,preferences:{pokemon:['Archaludon','Charizard-Mega-Y'],moves:['Electro Shot']}});
  assert.equal(r.ok,false);
  assert.deepEqual(r.team,original);
});

test('Both validators reject the original orphaned Electro Shot regression', () => {
  const good=build(7,{pokemon:['Archaludon'],moves:['Electro Shot']}).team;
  const orphan=clone(good);
  for (const s of orphan) { if (s.ability==='Drizzle') s.ability='Damp'; s.moves=s.moves.filter(m=>m!=='Rain Dance'); }
  assert.ok(!orphan.some(rain));
  assert.ok(engine.validateTeam(orphan).some(x=>x.code==='SYNERGY_FIELD_SUPPORT'));
  assert.ok(validator.validateTeam(orphan).some(x=>x.code==='SYNERGY_FIELD_SUPPORT'));
});

test('Required Expanding Force generates actual Psychic Terrain', () => {
  const r=build(8,{pokemon:['Armarouge'],moves:['Expanding Force']});
  assert.ok(r.team.some(s=>s.ability==='Psychic Surge'||s.moves.includes('Psychic Terrain')));
  assert.ok(r.identity.synergyLinks.some(l=>l.reason==='Expanding Force'));
});

test('Move selection reserves prerequisite slots before filling the set', () => {
  const candidates=engine.getPool().filter(p=>{
    const names=engine.debug.qualifiedOptions(p,'moves').map(x=>x.name);
    return names.includes('Sleep Talk')&&names.includes('Rest')&&engine.debug.generationEligible(p);
  });
  let generated=0;
  for (const p of candidates) {
    engine.resetSeed(14);
    const s=engine.makeSet(p,new Set(),false,{moves:['Sleep Talk']});
    if (!s) continue;
    generated++;
    assert.ok(s.moves.includes('Rest')||engine.inspectSet(s).activeAbility==='Comatose');
    assert.equal(new Set(s.moves).size,s.moves.length);
    assert.deepEqual(engine.validateSet(s),[]);
    if (generated===5) break;
  }
  assert.ok(generated>=2);
});

test('Rerolling with locked Electro Shot preserves it and its support', () => {
  const original=build(11,{pokemon:['Archaludon'],moves:['Electro Shot']}).team;
  const index=original.findIndex(s=>s.pokemon.species==='Archaludon');
  const r=build(12,{pokemon:['Archaludon']},{action:'reroll-unlocked',team:original,locks:[index]});
  assert.deepEqual(r.team[index],original[index]);
  assert.ok(r.team.some(rain));
});

test('Single-card replacements either preserve support or return the unchanged team', () => {
  const original=build(18,{pokemon:['Archaludon'],moves:['Electro Shot']}).team;
  const index=original.findIndex(rain);
  for (const action of ['reroll-set','reroll-pokemon']) {
    engine.resetSeed(19);
    const r=engine.build({action,index,team:original,preferences:{pokemon:['Archaludon']}});
    if (r.ok) {
      assert.deepEqual(engine.validateTeam(r.team),[]);
      assert.ok(r.team.some(rain));
      for(let i=0;i<6;i++) if(i!==index) assert.deepEqual(r.team[i],original[i]);
    } else assert.deepEqual(r.team,original);
  }
});

test('All-locked unsupported team fails without editing any slot', () => {
  const r=build(22,{pokemon:['Archaludon','Charizard-Mega-Y']});
  const invalid=clone(r.team), arch=invalid.find(s=>s.pokemon.species==='Archaludon');
  arch.moves[0]='Electro Shot';
  const failed=engine.build({team:invalid,locks:[0,1,2,3,4,5]});
  assert.equal(failed.ok,false);
  assert.deepEqual(failed.team,invalid);
});

test('Bring-four options include all field providers needed by their consumers', () => {
  const r=build(27,{pokemon:['Archaludon','Armarouge'],moves:['Electro Shot','Expanding Force']});
  assert.ok(r.identity.supportedSelections.length);
  for (const slots of r.identity.supportedSelections) {
    assert.equal(new Set(slots).size,4);
    const four=slots.map(i=>r.team[i]);
    assert.deepEqual(teamSynergy(four,metadata).issues,[]);
  }
  for(let i=0;i<6;i++) assert.ok(r.identity.supportedSelections.some(slots=>slots.includes(i)));
});

test('Generated-team audit across seeds, anchors and popularity settings', () => {
  let count=0;
  for(const anchors of [[],['Archaludon'],['Armarouge'],['Sneasler'],['Malamar'],['Archaludon','Pelipper']])
    for(const usagePreference of [0,50,100]) for(let seed=1;seed<=5;seed++) {
      const r=build(seed,{pokemon:anchors},{usagePreference});
      for(const s of r.team) if(s.moves.includes('Electro Shot')) assert.ok(r.team.some(rain));
      assert.ok(validator.roundTrip(r.team).ok);
      count++;
    }
  assert.equal(count,90);
});
