import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/services/realtimeRefresh.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const listeners = new Map();
const surface = () => ({
  addEventListener(name, callback) { listeners.set(name, callback); },
  removeEventListener(name, callback) {
    if (listeners.get(name) === callback) listeners.delete(name);
  },
});
const document = { ...surface(), visibilityState: 'visible' };
const window = { ...surface(), setInterval, clearInterval };
let channel;
let removed = false;
const supabase = {
  channel() {
    channel = {
      handlers: [],
      on(_kind, _filter, callback) { this.handlers.push(callback); return this; },
      subscribe(callback) { this.connected = callback; return this; },
    };
    return channel;
  },
  removeChannel() { removed = true; },
};
const exports = {};
vm.runInNewContext(code, {
  exports,
  require: () => ({ supabase, isSupabaseConfigured: true }),
  document,
  window,
  setTimeout,
  clearTimeout,
  clearInterval,
  console,
});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let refreshes = 0;
const unsubscribe = exports.subscribeTableRefresh(['appointments'], () => { refreshes++; }, { pollIntervalMs: 300 });
channel.connected('SUBSCRIBED');
channel.handlers[0]();
await wait(200);
assert.equal(refreshes, 1, 'connect and row event are coalesced');
document.visibilityState = 'hidden';
channel.handlers[0]();
await wait(350);
assert.equal(refreshes, 1, 'hidden PWA does not poll or redraw');
document.visibilityState = 'visible';
listeners.get('visibilitychange')();
await wait(350);
assert.ok(refreshes >= 2, 'resumes in the background when visible');
unsubscribe();
const before = refreshes;
await wait(350);
assert.equal(refreshes, before, 'cleanup stops refreshes');
assert.equal(removed, true, 'cleanup removes Supabase channel');
let serialCalls = 0;
let releaseFirst;
const unsubscribeSerial = exports.subscribeTableRefresh(['appointments'], () => {
  serialCalls++;
  if (serialCalls === 1) return new Promise(resolve => { releaseFirst = resolve; });
});
channel.connected('SUBSCRIBED');
await wait(200);
channel.handlers[0]();
await wait(200);
assert.equal(serialCalls, 1, 'refreshes do not overlap');
releaseFirst();
await wait(200);
assert.equal(serialCalls, 2, 'missed event refreshes after the current request');
unsubscribeSerial();
console.log('Realtime refresh checks passed.');
