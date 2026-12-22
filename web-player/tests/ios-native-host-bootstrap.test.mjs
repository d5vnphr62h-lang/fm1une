import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const bootstrap = readFileSync(
  new URL('../../ios/NativeHost/FM1UNEHost/FM1MidiBridgeBootstrap.js', import.meta.url),
  'utf8'
);

function makeContext(origin = 'https://d5vnphr62h-lang.github.io', pathname = '/fm1une/') {
  const calls = [];
  const context = {
    location: { origin, pathname },
    window: {
      webkit: {
        messageHandlers: {
          fm1Midi: {
            postMessage(message) {
              calls.push(message);
              return Promise.resolve({ ok: true, message });
            }
          }
        }
      }
    }
  };
  vm.runInNewContext(bootstrap, context);
  return { context, calls };
}

test('trusted FM1UNE page receives the version-1 native bridge', async () => {
  const { context, calls } = makeContext();
  const bridge = context.window.fm1MidiBridge;
  assert.equal(bridge.version, 1);

  const access = await bridge.requestAccess({ sysex: false });
  assert.equal(access.ok, true);
  assert.equal(calls[0].type, 'requestAccess');
  assert.equal(calls[0].options.sysex, false);

  await bridge.send('port-1', [0x90, 60, 100]);
  assert.equal(calls[1].type, 'send');
  assert.deepEqual(Array.from(calls[1].bytes), [0x90, 60, 100]);

  await bridge.close();
  assert.equal(calls[2].type, 'close');
});

test('native events are routed to registered message and state handlers', () => {
  const { context } = makeContext();
  let receivedMessage = null;
  let receivedState = null;
  context.window.fm1MidiBridge.setMessageHandler(value => { receivedMessage = value; });
  context.window.fm1MidiBridge.setStateChangeHandler(value => { receivedState = value; });

  context.window.__fm1MidiNativeDispatch({ portId: 'in-1', data: [0x90, 60, 100] }, 'message');
  context.window.__fm1MidiNativeDispatch({ action: 'disconnected', port: { id: 'in-1' } }, 'state');

  assert.equal(receivedMessage.portId, 'in-1');
  assert.equal(receivedState.action, 'disconnected');
});

test('bridge is not installed outside the pinned FM1UNE origin and path', () => {
  assert.equal(makeContext('https://example.com').context.window.fm1MidiBridge, undefined);
  assert.equal(makeContext('https://d5vnphr62h-lang.github.io', '/other/').context.window.fm1MidiBridge, undefined);
});
