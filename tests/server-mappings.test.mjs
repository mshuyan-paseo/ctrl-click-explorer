import assert from 'node:assert/strict';
import { test } from 'node:test';
import contribute from '../index.server.ts';
import { pathMappingsWatch } from '../shared/path-mapping.ts';

const settled = () => new Promise(resolve => setImmediate(resolve));

function host(initial) {
  const handlers = new Map();
  const listeners = new Set();
  let state = initial;
  const server = {
    handle(contract, handler) { handlers.set(contract.name, handler); },
    registerSettings(definition) {
      assert.equal(definition.id, 'path-mappings');
      return {
        read: async () => state,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      };
    },
  };
  const dispose = contribute(server);
  return {
    listeners,
    change(next) { state = next; for (const listener of listeners) listener(next); },
    subscribe() {
      const events = [];
      const controller = new AbortController();
      const cleanup = handlers.get(pathMappingsWatch.name)({}, { push: async event => { events.push(event); }, signal: controller.signal });
      // SDK 0.21.2+ keeps the subscription open and runs this cleanup on abort.
      assert.equal(typeof cleanup, 'function', 'the handler returns the cleanup that owns the subscription');
      return { events, close: () => { controller.abort(); cleanup(); } };
    },
    dispose,
  };
}

const ready = mappings => ({ status: 'ready', revision: String(mappings.length), values: { mappings } });

test('pushes current mappings, follows changes and stops after release', async () => {
  const h = host(ready([]));
  const sub = h.subscribe();
  await settled();
  assert.deepEqual(sub.events, [{ mappings: [] }]);

  h.change(ready([{ linux: '/e/', windows: 'E:\\' }]));
  assert.deepEqual(sub.events.at(-1), { mappings: [{ linux: '/e/', windows: 'E:\\' }] });

  h.change(ready([]));
  assert.deepEqual(sub.events.at(-1), { mappings: [] });

  sub.close();
  assert.equal(h.listeners.size, 0);
  h.dispose();
});

test('invalid settings intercept no Linux links', async () => {
  const h = host({ status: 'invalid', revision: 'r', error: 'bad' });
  const sub = h.subscribe();
  await settled();
  assert.deepEqual(sub.events, [{ mappings: [] }]);
  sub.close();
  h.dispose();
});
