import { createEngine } from './engine.js?v=20261129-core-fix1';

const DATA_TIMEOUT_MS = 45000;

function safeMessage(error, fallback) {
  return typeof error?.message === 'string' && error.message.trim() ? error.message : fallback;
}

async function fetchBytes(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DATA_TIMEOUT_MS);
  try {
    const response = await fetch(url, { cache: 'no-cache', signal: controller.signal });
    if (!response.ok) throw new Error(`Snapshot file could not be loaded (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function parseBytes(bytes) {
  const gzip = bytes.length > 1 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (gzip) {
    if (typeof DecompressionStream !== 'function') throw new Error('Compressed snapshot support is unavailable.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  // Some hosts decode Content-Encoding before fetch exposes the response body.
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function loadJSON(baseURL, path, compressedPath = null) {
  let compressedError;
  if (compressedPath && typeof DecompressionStream === 'function') {
    try { return await parseBytes(await fetchBytes(new URL(compressedPath, baseURL))); }
    catch (error) { compressedError = error; }
  }
  try { return await parseBytes(await fetchBytes(new URL(path, baseURL))); }
  catch (error) {
    const detail = safeMessage(error, safeMessage(compressedError, 'The bundled snapshot could not be read.'));
    throw new Error(detail);
  }
}

export async function createRuntime({ baseURL = new URL('./', import.meta.url).href, seed, onProgress = () => {} } = {}) {
  onProgress('Loading the frozen data snapshot…');
  const [poolData, metadata, evidence, manifest] = await Promise.all([
    loadJSON(baseURL, 'public/expanded_pool.fdf855709a394ed4.json', 'public/expanded_pool.fdf855709a394ed4.json.gz'),
    loadJSON(baseURL, 'public/game_metadata.fdf855709a394ed4.json', 'public/game_metadata.fdf855709a394ed4.json.gz'),
    loadJSON(baseURL, 'public/evidence.fdf855709a394ed4.json'),
    loadJSON(baseURL, 'public/snapshot-manifest.fdf855709a394ed4.json'),
  ]);
  if (!Array.isArray(poolData?.pokemon) || !poolData.pokemon.length) throw new Error('The snapshot contains no Pokémon records.');
  if (!metadata || typeof metadata !== 'object') throw new Error('The snapshot metadata is incomplete.');
  onProgress('Preparing supported Pokémon and sets…');
  const engine = createEngine({ poolData, metadata, evidence, ...(seed !== undefined ? { seed } : {}) });
  const catalog = await engine.catalog();
  if (!Array.isArray(catalog?.pokemon) || !Array.isArray(catalog?.moves)) throw new Error('The snapshot catalog could not be prepared.');
  return { engine, catalog, manifest };
}

const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
if (inWorker) {
  let runtime = null;
  let initializing = false;
  let executing = false;
  const send = (type, requestId, payload = {}) => globalThis.postMessage({ type, requestId, ...payload });
  globalThis.addEventListener('message', async event => {
    const request = event.data || {};
    const { type, requestId } = request;
    if (!Number.isSafeInteger(requestId)) return;
    if (type === 'init') {
      if (initializing || executing) {
        send('failure', requestId, { error: { code: 'BUSY', message: 'The builder is already preparing a request.' } });
        return;
      }
      initializing = true;
      try {
        runtime = await createRuntime({ ...(request.config || {}), onProgress: message => send('progress', requestId, { message }) });
        send('ready', requestId, { catalog: runtime.catalog, manifest: runtime.manifest });
      } catch (error) {
        runtime = null;
        send('failure', requestId, { error: { code: 'DATA_UNAVAILABLE', message: safeMessage(error, 'The bundled snapshot could not be loaded.') } });
      } finally { initializing = false; }
      return;
    }
    if (type !== 'build') return;
    if (!runtime || initializing) {
      send('failure', requestId, { error: { code: 'NOT_READY', message: 'The snapshot is not ready. Reload it before building.' } });
      return;
    }
    if (executing) {
      send('failure', requestId, { error: { code: 'BUSY', message: 'A team is already being built.' } });
      return;
    }
    executing = true;
    try {
      const result = await runtime.engine.build(request.payload || {});
      send('result', requestId, { result });
    } catch (error) {
      send('failure', requestId, { error: { code: 'ENGINE_ERROR', message: 'The builder could not finish this request. Your current team is unchanged.' } });
      console.error('Team generation failed:', error);
    } finally { executing = false; }
  });
}
