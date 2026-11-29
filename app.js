const byId = id => document.getElementById(id);
const ASSET_VERSION = '20261129-core-fix1';
const els = {
  gen: byId('generateBtn'), copy: byId('copyBtn'), slider: byId('metaWeight'), weight: byId('weightLabel'),
  grid: byId('teamGrid'), paste: byId('pasteText'), pastePanel: byId('pastePanel'), copyStatus: byId('copyStatus'),
  badge: byId('dataBadge'), snapshot: byId('snapshotLabel'), summary: byId('summary'), profile: byId('teamProfile'),
  identitySummary: byId('identitySummary'), identityNotes: byId('identityNotes'), lockCount: byId('lockCount'),
  coresPanel: byId('coresPanel'), coresGrid: byId('coresGrid'),
  pokemonSearch: byId('pokemonSearch'), pokemonOptions: byId('pokemonOptions'), pokemonAnchors: byId('pokemonAnchors'),
  rerollUnlocked: byId('rerollUnlockedBtn'),
  unlockAll: byId('unlockAllBtn'), generationStatus: byId('generationStatus'), dataDetailsContent: byId('dataDetailsContent'),
};
const state = {
  ready: false, busy: false, busyKind: '', team: [], locks: new Set(), identity: null,
  preferences: { pokemon: [], moves: [], weather: 'any', speed: 'any' }, usagePreference: 50,
  catalog: { pokemon: [], moves: [], snapshot: {} }, manifest: null,
};
const REQUEST_TIMEOUT_MS = 60000;
let backend = null;
let pending = null;
let sequence = 0;
let copyTimer;
let resolveReady;
let readyResolved = false;
const ready = new Promise(resolve => { resolveReady = resolve; });
const clone = value => typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
const toID = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
const messageError = (code, message) => Object.assign(new Error(message), { code });
const textValue = (value, fallback = '') => typeof value === 'string' && value.trim() ? value : fallback;
const meaningfulText = value => {
  const text = textValue(value).trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : '';
};
const genericEvidenceNote = 'Moves, items, abilities, and spreads are observed components; generated combinations are not claimed to be recorded tournament teams.';

function finishReady(result) {
  if (!readyResolved) { readyResolved = true; resolveReady(result); }
}
function setStatus(message, kind = 'success') {
  els.generationStatus.textContent = message;
  els.generationStatus.dataset.state = kind;
}
function preservedFailure(result) {
  let message = textValue(result?.error?.message, textValue(result?.message, 'No matching team was found. Try changing an anchor or unlocking a set.'));
  if (state.team.length && !/unchanged|preserv|kept/i.test(message)) message += ' Your current team and locks are unchanged.';
  setStatus(message, 'error');
}
function syncControls() {
  const blocked = state.busy || !state.ready;
  for (const control of document.querySelectorAll('[data-mutation]')) control.disabled = blocked;
  for (const control of els.grid.querySelectorAll('button')) {
    const slot = Number(control.dataset.lock ?? control.dataset.setReroll ?? control.dataset.reroll);
    control.disabled = blocked || (control.dataset.lock === undefined && state.locks.has(slot));
  }
  for (const control of document.querySelectorAll('.chip button')) control.disabled = blocked;
  els.gen.disabled = state.busy;
  els.gen.classList.toggle('is-building', state.busy);
  els.gen.textContent = state.busy ? (state.busyKind === 'loading' ? 'Loading…' : 'Building…') : state.ready ? 'Build team' : 'Retry loading';
  els.rerollUnlocked.disabled = blocked || !state.team.length || state.locks.size === state.team.length;
  els.rerollUnlocked.title = state.team.length && state.locks.size === state.team.length ? 'Unlock at least one Pokémon to reroll.' : '';
  els.unlockAll.disabled = blocked || !state.locks.size;
  // Copy remains available while a replacement team is being searched for.
  els.copy.disabled = !state.team.length;
  els.grid.setAttribute('aria-busy', String(state.busy && state.busyKind !== 'loading'));
  els.lockCount.textContent = `${state.locks.size} / 6 locked`;
}
function setBusy(value, kind = '') {
  state.busy = value;
  state.busyKind = value ? kind : '';
  document.body.dataset.builderState = value ? kind : state.ready ? 'ready' : 'unavailable';
  syncControls();
}
function disposeBackend() {
  if (backend?.kind === 'worker') backend.worker.terminate();
  backend = null;
}
function failBackend(error) {
  state.ready = false;
  disposeBackend();
  if (pending) {
    const waiting = pending;
    pending = null;
    clearTimeout(waiting.timer);
    waiting.reject(error);
  } else {
    setBusy(false);
    preservedFailure({ error: { code: error.code || 'WORKER_ERROR', message: error.message } });
  }
}
function makeWorker() {
  const worker = new Worker(new URL(`./worker.js?v=${ASSET_VERSION}`, import.meta.url), { type: 'module', name: 'champions-team-builder' });
  backend = { kind: 'worker', worker };
  worker.addEventListener('message', event => {
    if (backend?.worker !== worker) return;
    const data = event.data || {};
    if (!pending || data.requestId !== pending.id) return;
    if (data.type === 'progress') {
      if (pending.type === 'init') setStatus(textValue(data.message, 'Loading the snapshot…'), 'busy');
      return;
    }
    if (!['ready', 'result', 'failure'].includes(data.type)) return;
    const waiting = pending;
    pending = null;
    clearTimeout(waiting.timer);
    if (data.type === 'failure') {
      const error = messageError(data.error?.code || 'ENGINE_ERROR', textValue(data.error?.message, 'The builder could not finish this request.'));
      state.ready = false;
      disposeBackend();
      waiting.reject(error);
    } else waiting.resolve(data);
  });
  worker.addEventListener('error', event => {
    if (backend?.worker !== worker) return;
    event.preventDefault();
    failBackend(messageError('WORKER_ERROR', 'The builder stopped before it could finish. Reload the snapshot to try again.'));
  });
  worker.addEventListener('messageerror', () => {
    if (backend?.worker === worker) failBackend(messageError('WORKER_ERROR', 'The builder returned an unreadable response. Reload the snapshot to try again.'));
  });
}
async function sendRequest(type, payload = {}) {
  if (backend?.kind === 'main') {
    // Older environments without Worker can still run the bounded engine.
    // Yield before calling it so the busy announcement and disabled controls paint.
    await nextPaint();
    if (type === 'build') return { type: 'result', result: await backend.runtime.engine.build(payload) };
    return { type: 'ready', catalog: backend.runtime.catalog, manifest: backend.runtime.manifest };
  }
  if (!backend?.worker) throw messageError('NOT_READY', 'Reload the snapshot before building a team.');
  if (pending) throw messageError('BUSY', 'A request is already in progress.');
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending?.id !== id) return;
      failBackend(messageError('TIMEOUT', type === 'init' ? 'The snapshot took too long to load. Check your connection, then retry loading.' : 'The search took too long and was stopped. Reload the snapshot, then try a less constrained team.'));
    }, REQUEST_TIMEOUT_MS);
    pending = { id, type, resolve, reject, timer };
    try {
      backend.worker.postMessage(type === 'init' ? { type, requestId: id, config: payload } : { type, requestId: id, payload });
    } catch {
      failBackend(messageError('WORKER_ERROR', 'The builder could not start this request. Reload the snapshot to try again.'));
    }
  });
}
async function loadBackend() {
  disposeBackend();
  const baseURL = new URL('./', import.meta.url).href;
  if (typeof Worker === 'function') {
    makeWorker();
    return sendRequest('init', { baseURL });
  }
  const { createRuntime } = await import('./worker.js?v=20261129-core-fix1');
  await nextPaint();
  const runtime = await createRuntime({ baseURL, onProgress: message => setStatus(message, 'busy') });
  backend = { kind: 'main', runtime };
  return { type: 'ready', catalog: runtime.catalog, manifest: runtime.manifest };
}
function readableMonth(month) {
  const match = String(month || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(month || 'Bundled');
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return months[Number(match[2]) - 1] ? `${months[Number(match[2]) - 1]} ${match[1]}` : String(month);
}
function catalogName(row) { return textValue(row?.displayName, textValue(row?.species)); }
function getSpeciesRow(species) { return state.catalog.pokemon.find(row => toID(row.species) === toID(species)); }
function resolvePokemon(value) {
  const id = toID(value);
  if (!id) return null;
  return state.catalog.pokemon.find(row => {
    const aliases = [row.species, row.displayName];
    if (row.species === 'Floette-Eternal') aliases.push('Floette');
    if (row.species === 'Floette-Mega') aliases.push('Mega Floette', 'Floette Eternal Mega');
    return aliases.some(name => name && toID(name) === id);
  }) || null;
}
function renderCatalog() {
  const available = state.catalog.pokemon.filter(row => row.available !== false);
  els.pokemonOptions.innerHTML = [...available].sort((a, b) => catalogName(a).localeCompare(catalogName(b))).map(row => `<option value="${esc(catalogName(row))}"></option>`).join('');
  const snapshot = state.catalog.snapshot || {};
  const month = readableMonth(snapshot.month || state.manifest?.snapshotMonth);
  const regulation = textValue(snapshot.regulation, 'M-C').replace(/^Regulation\s+/i, '');
  els.snapshot.textContent = `${month} · Regulation ${regulation} · Fixed snapshot`;
  els.badge.textContent = `${available.length} available forms · ${available.filter(row => row.megaOnly).length} Megas`;
  const unavailable = state.catalog.pokemon.filter(row => row.available === false);
  const sourcesMonth = /^\d{4}-\d{2}$/.test(snapshot.month || '') ? snapshot.month : '2026-10';
  els.dataDetailsContent.innerHTML = `<p>This builder uses the fixed ${esc(month)} Champions Regulation ${esc(regulation)} snapshot. It does not fetch current metagame statistics.</p>
    <p>Moves, items, abilities, natures, and stat spreads come from the available evidence. Usage-derived combinations are not claimed to have appeared together on a recorded team. Recorded cores stay together and use matching observed spreads.</p>
    <p>The Pokémon preference slider changes species popularity, not the set-quality or team-coherence checks. Your anchors and locked sets can narrow which supported alternatives fit.</p>
    <p>Electro Shot requires rain support; Expanding Force requires Psychic Terrain and a grounded user. Move prerequisites and ability combinations are checked when building and rerolling. These are builder quality policies, not additional game-legality rules.</p>
    <p>Synergy preferences combine the retained usage and teammate records with curated mechanics and strategy guidance from <a href="https://www.smogon.com/dex/champions/pokemon/archaludon/vgc26-regulation-m-c/" target="_blank" rel="noopener noreferrer">Smogon</a> and <a href="https://pikalytics.com/pokedex/championstournaments/Archaludon" target="_blank" rel="noopener noreferrer">Pikalytics tournament examples</a>. These sources do not establish joint frequencies for newly generated sets.</p>
    <p>Team plans describe the selected sets. Weather, terrain, speed control, and role checks guide construction; they do not guarantee tournament performance. Missing data is never filled with a guessed build.</p>
    ${unavailable.length ? `<p><strong>Unavailable without complete set data:</strong> ${unavailable.map(row => esc(catalogName(row))).join(', ')}.</p>` : ''}
    <p class="source-links"><a href="https://www.smogon.com/stats/${sourcesMonth}/chaos/gen9championsvgc2026regmc-1500.json" target="_blank" rel="noopener noreferrer">1500-cutoff statistics</a> · <a href="https://www.smogon.com/stats/${sourcesMonth}/chaos/gen9championsvgc2026regmc-0.json" target="_blank" rel="noopener noreferrer">All-ladder statistics</a> · <a href="https://github.com/smogon/pokemon-showdown/tree/master/data/mods/champions" target="_blank" rel="noopener noreferrer">Champions game data</a> · <a href="https://www.pokemon-zone.com/champions/pokemon/palafin/" target="_blank" rel="noopener noreferrer">Recorded core source</a></p>`;
}
function renderPreferences() {
  els.pokemonAnchors.innerHTML = state.preferences.pokemon.map((species, index) => {
    const name = catalogName(getSpeciesRow(species)) || species;
    return `<span class="chip">${esc(name)}<button type="button" data-remove-pokemon="${index}" aria-label="Remove ${esc(name)} anchor">×</button></span>`;
  }).join('');
  syncControls();
}
function settingsChanged(message) {
  renderPreferences();
  renderTeam();
  setStatus(`${message} Build or reroll unlocked to apply.`, 'info');
}
function addPokemon() {
  if (state.busy || !state.ready) return;
  const value = els.pokemonSearch.value.trim();
  if (!value) { els.pokemonSearch.focus(); return; }
  const row = resolvePokemon(value);
  if (!row) return setStatus('Choose a Pokémon from the suggestions.', 'error');
  if (row.available === false) return setStatus(`${catalogName(row)} has no complete supported set in this snapshot.`, 'error');
  if (state.preferences.pokemon.includes(row.species)) return setStatus('That Pokémon is already an anchor.', 'warning');
  if (state.preferences.pokemon.length >= 6) return setStatus('Choose at most six Pokémon anchors.', 'error');
  if (row.megaOnly && state.preferences.pokemon.filter(name => getSpeciesRow(name)?.megaOnly).length >= 2) return setStatus('Choose at most two Mega anchors for this team.', 'error');
  state.preferences.pokemon.push(row.species);
  els.pokemonSearch.value = '';
  settingsChanged('Anchor added.');
  els.pokemonSearch.focus();
}
function formatPoints(spread) {
  const values = Array.isArray(spread) ? spread : spread?.evs || spread?.statPoints || [];
  return ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].map((label, index) => [Number(values[index]) || 0, label]).filter(([value]) => value > 0).map(([value, label]) => `${value} ${label}`).join(' / ') || '0 HP';
}
function setName(set) { return textValue(set?.pokemon?.displayName, catalogName(getSpeciesRow(set?.pokemon?.species)) || set?.pokemon?.species || 'Pokémon'); }
function exportTeam() {
  return state.team.map(set => {
    const pokemon = set.pokemon;
    const base = pokemon.pasteSpecies || pokemon.baseSpecies || (pokemon.species === 'Floette-Mega' ? 'Floette-Eternal' : pokemon.species.replace(/-Mega(?:-[XYZ])?$/i, ''));
    return [`${base} @ ${set.item}`, `Ability: ${set.ability}`, 'Level: 50', `EVs: ${formatPoints(set.spread)}`, `${set.spread.nature} Nature`, ...set.moves.map(move => `- ${move}`)].join('\n');
  }).join('\n\n');
}
function ensureCoresSection() {
  // A cached page may predate the cores section. Upgrade it in place so a
  // successful build never fails because optional presentation nodes are absent.
  els.coresPanel = byId('coresPanel');
  if (!els.coresPanel) {
    const panel = document.createElement('section');
    panel.id = 'coresPanel'; panel.className = 'cores-section panel'; panel.hidden = true;
    panel.setAttribute('aria-labelledby','coresHeading');
    panel.innerHTML = '<div class="section-head"><div><h2 id="coresHeading">Suggested four-Pokémon cores</h2><p class="section-note">Four ways to bring this team. Pick your lead for the matchup.</p></div></div>';
    const host = document.querySelector('main') || document.body;
    host.insertBefore(panel,host.querySelector('footer'));
    els.coresPanel = panel;
  }
  els.coresGrid = byId('coresGrid');
  if (!els.coresGrid) {
    const grid = document.createElement('div');
    grid.id = 'coresGrid'; grid.className = 'cores-grid';
    els.coresPanel.appendChild(grid); els.coresGrid = grid;
  }
  const legacy = byId('supportSelections');
  if (legacy) legacy.hidden = true;
}
function renderTeam() {
  ensureCoresSection();
  if (!state.team.length) {
    els.grid.innerHTML = '<div class="empty-state"><h3>Your next team starts here.</h3><p>Add a few choices above or build a team to explore.</p></div>';
    els.summary.hidden = true; els.pastePanel.hidden = true; els.coresPanel.hidden = true;
    els.coresGrid.innerHTML = ''; els.paste.textContent = '';
    syncControls(); return;
  }
  els.grid.innerHTML = state.team.map((set, index) => {
    const pokemon = set.pokemon;
    const name = setName(set), locked = state.locks.has(index), anchored = state.preferences.pokemon.includes(pokemon.species);
    const types = pokemon.types || getSpeciesRow(pokemon.species)?.types || [];
    const megaAbility = getSpeciesRow(pokemon.species)?.megaAbility;
    const abilityFacts = pokemon.megaOnly
      ? `<div class="set-fact"><dt>Pre-Mega ability</dt><dd>${esc(set.ability)}</dd></div><div class="set-fact mega-ability"><dt>Mega ability</dt><dd>${esc(megaAbility || 'Unavailable')}</dd></div>`
      : `<div class="set-fact"><dt>Ability</dt><dd>${esc(set.ability)}</dd></div>`;
    const sprite = pokemon.species.toLowerCase().replace(/[.'’]/g, '').replace(/\s+/g, '-');
    return `<article class="pokemon-card card${locked ? ' locked' : ''}${pokemon.megaOnly ? ' mega' : ''}" data-slot="${index}" aria-labelledby="pokemon-name-${index}">
      <div class="card-top"><span class="slot-label">Slot ${index + 1}${anchored ? ' · Anchor' : ''}</span><button class="lock-btn" type="button" data-lock="${index}" aria-pressed="${locked}" aria-label="${locked ? 'Unlock' : 'Lock'} ${esc(name)}">${locked ? 'Locked' : 'Lock'}</button></div>
      <div class="sprite-wrap"><span class="sprite-fallback" aria-hidden="true"></span><img class="sprite" src="https://play.pokemonshowdown.com/sprites/gen5/${encodeURIComponent(sprite)}.png" alt="" loading="lazy" decoding="async" width="96" height="96"></div>
      <h3 id="pokemon-name-${index}" class="pokemon-name">${esc(name)}</h3>
      <div class="type-pills">${types.map(type => `<span class="type-pill">${esc(type)}</span>`).join('')}${pokemon.megaOnly ? '<span class="mega-pill">Mega</span>' : ''}</div>
      <dl class="set-facts"><div class="set-fact"><dt>Item</dt><dd>${esc(set.item)}</dd></div>${abilityFacts}<div class="set-fact"><dt>Nature</dt><dd>${esc(set.spread.nature)}</dd></div></dl>
      <ul class="moves-list" aria-label="${esc(name)} moves">${set.moves.map(move => `<li>${esc(move)}</li>`).join('')}</ul>
      <div class="evs"><span>Stat points</span><strong>${esc(formatPoints(set.spread))}</strong></div>
      <p class="source-note">${set.sourceKind === 'build' ? 'Recorded core · observed spread' : 'Usage-derived set'}</p>
      <div class="card-actions"><button type="button" class="set-reroll-btn" data-set-reroll="${index}" aria-label="Change ${esc(name)} set"${locked ? ' disabled' : ''}>Change set</button><button type="button" class="reroll-btn" data-reroll="${index}" aria-label="Replace ${esc(name)}"${locked ? ' disabled' : ''}>Change Pokémon</button></div>
    </article>`;
  }).join('');
  for (const img of els.grid.querySelectorAll('.sprite')) {
    const reveal = () => { if (img.naturalWidth > 0) img.parentElement.classList.add('has-sprite'); };
    img.addEventListener('load', reveal, { once: true });
    img.addEventListener('error', () => { img.hidden = true; }, { once: true });
    if (img.complete) {
      if (img.naturalWidth > 0) reveal();
      else img.hidden = true;
    }
  }
  const identity = state.identity || {};
  els.profile.textContent = textValue(identity.title, 'Team ready');
  els.identitySummary.textContent = textValue(identity.summary, 'Review your team before choosing the four Pokémon to bring.');
  const notes = [...new Set((Array.isArray(identity.notes) ? identity.notes : []).map(meaningfulText).filter(note => note && note !== genericEvidenceNote))];
  els.identityNotes.innerHTML = notes.map(note => `<li>${esc(note)}</li>`).join('');
  els.identityNotes.hidden = notes.length === 0;
  const cores = Array.isArray(identity.suggestedCores) ? identity.suggestedCores : [];
  els.coresPanel.hidden = !cores.length;
  els.coresGrid.innerHTML = cores.map((core,index) => `<article class="core-card" aria-labelledby="core-title-${index}"><h3 id="core-title-${index}">${esc(core.label)}</h3><p>${esc(core.description)}</p><ul class="core-members">${core.slots.map(i => `<li><span class="core-slot" aria-label="Team slot ${i+1}">${i+1}</span><span>${esc(setName(state.team[i]))}</span></li>`).join('')}</ul></article>`).join('');
  els.summary.hidden = false;
  els.pastePanel.hidden = false;
  els.paste.textContent = exportTeam();
  syncControls();
}
function resultHasCompactTeam(result) {
  return Array.isArray(result?.team) && result.team.length === 6 && result.team.every(set => typeof set?.pokemon?.species === 'string' && Array.isArray(set.moves) && typeof set.ability === 'string' && typeof set.item === 'string' && Array.isArray(set.spread?.evs) && set.spread.evs.length === 6);
}
function restoreActionFocus(action, index) {
  const selector = action === 'reroll-set' ? `[data-set-reroll="${index}"]` : action === 'reroll-pokemon' ? `[data-reroll="${index}"]` : null;
  const target = selector ? els.grid.querySelector(selector) : action === 'reroll-unlocked' ? els.rerollUnlocked : els.gen;
  if (target && !target.disabled) target.focus({ preventScroll: true });
}
async function perform(action = 'build', index) {
  if (state.busy) return { ok: false, error: { code: 'BUSY', message: 'A request is already in progress.' } };
  if (!state.ready) return initialize({ autoBuild: !state.team.length });
  if ((action === 'build' || action === 'reroll-unlocked') && state.team.length === 6 && state.locks.size === 6) {
    const result = { ok: false, error: { code: 'ALL_LOCKED', message: 'All six sets are locked. Unlock at least one Pokémon to rebuild.' } };
    setStatus(result.error.message, 'warning'); return result;
  }
  if (action.startsWith('reroll-') && action !== 'reroll-unlocked') {
    if (!Number.isInteger(index) || !state.team[index]) return { ok: false, error: { code: 'INVALID_REQUEST', message: 'Choose an existing team slot.' } };
    if (state.locks.has(index)) { setStatus('Unlock this Pokémon before changing it.', 'warning'); return { ok: false }; }
    if (action === 'reroll-pokemon' && state.preferences.pokemon.includes(state.team[index].pokemon.species)) { setStatus('This Pokémon is an anchor. Change its set, or remove its anchor before replacing it.', 'warning'); return { ok: false }; }
  }
  updateWeight();
  const trigger = document.activeElement;
  const restoreFocus = Boolean(trigger?.matches?.('#generateBtn, #rerollUnlockedBtn, [data-set-reroll], [data-reroll]'));
  const snapshot = { preferences: clone(state.preferences), team: clone(state.team), locks: [...state.locks].sort((a, b) => a - b), usagePreference: state.usagePreference, action, ...(index !== undefined ? { index } : {}) };
  const previousIdentity = clone(state.identity);
  setBusy(true, 'building');
  setStatus(action === 'reroll-set' ? `Finding another supported ${setName(state.team[index])} set…` : 'Finding a coherent team around your choices…', 'busy');
  let result;
  try {
    const response = await sendRequest('build', snapshot);
    result = response.result;
    if (!result?.ok) { preservedFailure(result); return result || { ok: false }; }
    if (!resultHasCompactTeam(result)) throw messageError('INVALID_RESPONSE', 'The builder returned an incomplete team. Reload the snapshot to try again.');
    // Protect the display even if a future engine regression mishandles locks.
    for (const slot of snapshot.locks) if (JSON.stringify(result.team[slot]) !== JSON.stringify(snapshot.team[slot])) throw messageError('INVALID_RESPONSE', 'The builder could not preserve every locked set. Your current team is unchanged.');
    state.team = clone(result.team);
    state.identity = result.identity ? clone(result.identity) : null;
    renderTeam();
    setStatus(textValue(result.message, action === 'reroll-set' ? 'Set changed. The rest of your team is kept.' : action === 'reroll-pokemon' ? 'Pokémon changed. The other five sets are kept.' : state.locks.size ? `Team ready. ${state.locks.size} locked ${state.locks.size === 1 ? 'set was' : 'sets were'} kept.` : 'Team ready. Lock any sets you want to keep.'), 'success');
    return result;
  } catch (error) {
    state.team = clone(snapshot.team);
    state.identity = previousIdentity;
    try { renderTeam(); } catch { /* Preserve the original error and model state. */ }
    state.ready = false;
    disposeBackend();
    result = { ok: false, error: { code: error.code || 'ENGINE_ERROR', message: textValue(error.message, 'The builder could not finish this request.') } };
    preservedFailure(result);
    return result;
  } finally {
    setBusy(false);
    if (restoreFocus && (document.activeElement === trigger || document.activeElement === document.body)) restoreActionFocus(action, index);
  }
}
function toggleLock(index) {
  if (state.busy || !state.ready || !state.team[index]) return { ok: false };
  const locking = !state.locks.has(index);
  if (locking) state.locks.add(index); else state.locks.delete(index);
  renderTeam();
  els.grid.querySelector(`[data-lock="${index}"]`)?.focus({ preventScroll: true });
  setStatus(`${setName(state.team[index])} ${locking ? 'locked. Its exact set will be kept.' : 'unlocked.'}`, 'info');
  return { ok: true, locks: [...state.locks] };
}
function unlockAll() {
  if (state.busy || !state.ready) return { ok: false };
  state.locks.clear(); renderTeam(); setStatus('All sets unlocked.', 'info'); return { ok: true, locks: [] };
}
function updateWeight() {
  state.usagePreference = Math.max(0, Math.min(100, Number(els.slider.value) || 0));
  const value = state.usagePreference;
  const label = value < 15 ? 'Maximum variety' : value < 40 ? 'More variety' : value < 65 ? 'Balanced' : value < 85 ? 'Favor usage' : 'Common picks';
  els.weight.textContent = label;
  els.slider.setAttribute('aria-valuetext', `${value} of 100: ${label}. The same team checks apply at every setting.`);
}
function selectExport() {
  els.pastePanel.hidden = false;
  els.paste.focus();
  const selection = window.getSelection?.();
  if (!selection) return false;
  const range = document.createRange(); range.selectNodeContents(els.paste); selection.removeAllRanges(); selection.addRange(range);
  return true;
}
async function copyPaste() {
  const content = exportTeam(); if (!content) return { ok: false };
  clearTimeout(copyTimer);
  let copied = false;
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(content); copied = true; } } catch { /* A denied clipboard permission has a local fallback below. */ }
  if (!copied) {
    const previousFocus = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = content; textarea.readOnly = true; textarea.className = 'clipboard-helper'; textarea.setAttribute('aria-label', 'Team text for copying');
    document.body.appendChild(textarea); textarea.focus(); textarea.select(); textarea.setSelectionRange(0, content.length);
    try { copied = Boolean(document.execCommand?.('copy')); } catch { copied = false; }
    textarea.remove(); previousFocus?.focus?.({ preventScroll: true });
  }
  if (copied) {
    els.copyStatus.textContent = 'Team copied.';
    copyTimer = setTimeout(() => { els.copyStatus.textContent = ''; }, 2200);
    return { ok: true };
  }
  const selected = selectExport();
  els.copyStatus.textContent = selected ? 'Clipboard access is unavailable. The export is selected; use your browser’s Copy command.' : 'Clipboard access is unavailable. Select and copy the team export below.';
  return { ok: false, manualCopy: true };
}
async function initialize({ autoBuild = true } = {}) {
  if (state.busy) return { ok: false, error: { code: 'BUSY', message: 'A request is already in progress.' } };
  state.ready = false;
  setBusy(true, 'loading');
  setStatus('Loading the frozen data snapshot…', 'busy');
  let result;
  try {
    const response = await loadBackend();
    state.catalog = response.catalog;
    state.manifest = response.manifest || null;
    state.ready = true;
    renderCatalog(); renderPreferences(); updateWeight();
    result = { ok: true };
  } catch (error) {
    disposeBackend(); state.ready = false;
    result = { ok: false, error: { code: error.code || 'DATA_UNAVAILABLE', message: textValue(error.message, 'The bundled data could not be loaded.') } };
    els.badge.textContent = 'Snapshot unavailable';
    setStatus(`${result.error.message} Choose Retry loading to try again.${state.team.length ? ' Your team and locks are kept.' : ''}`, 'error');
  } finally { setBusy(false); }
  if (result.ok) {
    if (autoBuild && !state.team.length) result = await perform('build');
    else setStatus('Snapshot ready. Your current team and locks are kept.', 'success');
  }
  finishReady(result);
  return result;
}
function setPreferences(next = {}) {
  if (state.busy || !state.ready) return { ok: false, error: { code: 'BUSY', message: 'Wait for the current request before changing choices.' } };
  const updated = { pokemon: [...state.preferences.pokemon], moves: [], weather: 'any', speed: 'any' };
  if (next.pokemon) {
    const resolved = next.pokemon.map(resolvePokemon);
    if (resolved.some(row => !row || row.available === false)) return { ok: false, error: { code: 'INVALID_REQUEST', message: 'An anchor has no available set data.' } };
    updated.pokemon = [...new Set(resolved.map(row => row.species))];
  }
  state.preferences = updated; settingsChanged('Choices updated.'); return { ok: true, preferences: clone(updated) };
}

byId('addPokemonBtn').addEventListener('click', addPokemon);
els.pokemonSearch.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addPokemon(); } });
els.pokemonAnchors.addEventListener('click', event => {
  const button = event.target.closest('[data-remove-pokemon]'); if (!button || state.busy || !state.ready) return;
  state.preferences.pokemon.splice(Number(button.dataset.removePokemon), 1); settingsChanged('Anchor removed.'); els.pokemonSearch.focus();
});
byId('clearPreferencesBtn').addEventListener('click', () => { if (state.busy || !state.ready) return; state.preferences = { pokemon: [], moves: [], weather: 'any', speed: 'any' }; els.pokemonSearch.value = ''; settingsChanged('Choices cleared. Locks are kept.'); });
els.gen.addEventListener('click', () => state.ready ? perform('build') : initialize({ autoBuild: !state.team.length }));
els.rerollUnlocked.addEventListener('click', () => perform('reroll-unlocked'));
els.unlockAll.addEventListener('click', unlockAll);
els.copy.addEventListener('click', copyPaste);
els.slider.addEventListener('input', () => { if (!state.busy && state.ready) updateWeight(); });
els.grid.addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button || state.busy || !state.ready) return;
  if (button.dataset.lock !== undefined) toggleLock(Number(button.dataset.lock));
  else if (button.dataset.setReroll !== undefined) perform('reroll-set', Number(button.dataset.setReroll));
  else if (button.dataset.reroll !== undefined) perform('reroll-pokemon', Number(button.dataset.reroll));
});
window.ChampionsBuilder = {
  ready, getTeam: () => clone(state.team), getLocks: () => [...state.locks].sort((a, b) => a - b),
  getPreferences: () => clone(state.preferences), getIdentity: () => clone(state.identity),
  getStatus: () => ({ ready: state.ready, busy: state.busy, usagePreference: state.usagePreference, backend: backend?.kind || null }),
  getCatalog: () => clone(state.catalog), setPreferences, buildTeam: () => perform('build'),
  rerollUnlocked: () => perform('reroll-unlocked'), rerollSet: index => perform('reroll-set', index),
  rerollPokemon: index => perform('reroll-pokemon', index), toggleLock, unlockAll, exportTeam, copyPaste,
};
initialize();
