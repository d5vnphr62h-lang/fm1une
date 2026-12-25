const MAX_PORTS = 32;
const MAX_PACKET_BYTES = 3;

export function isFm1NativeMidiBridge(bridge) {
  return Boolean(bridge && bridge.version === 1 &&
    typeof bridge.requestPorts === 'function' &&
    typeof bridge.sendMidi === 'function' &&
    typeof bridge.setEventHandler === 'function');
}

function validatePorts(value) {
  if (!value || !Array.isArray(value.inputs) || !Array.isArray(value.outputs) ||
      value.inputs.length > MAX_PORTS || value.outputs.length > MAX_PORTS) {
    throw new TypeError('Native MIDI bridge returned an invalid port list');
  }
  for (const port of [...value.inputs, ...value.outputs]) {
    if (!port || typeof port.id !== 'string' || !port.id ||
        typeof port.name !== 'string' || port.id.length > 128 || port.name.length > 128) {
      throw new TypeError('Native MIDI bridge returned an invalid port descriptor');
    }
  }
  return value;
}

export async function createFm1NativeMidiAccess(bridge) {
  if (!isFm1NativeMidiBridge(bridge)) {
    throw new TypeError('FM1UNE native MIDI bridge protocol v1 is unavailable');
  }

  const inputs = new Map();
  const outputs = new Map();
  const access = { inputs, outputs, onstatechange: null, sysexEnabled: false };

  const syncPorts = async (notify = false) => {
    const ports = validatePorts(await bridge.requestPorts());
    const nextInputs = new Set(ports.inputs.map(port => port.id));
    const nextOutputs = new Set(ports.outputs.map(port => port.id));
    for (const id of inputs.keys()) if (!nextInputs.has(id)) inputs.delete(id);
    for (const id of outputs.keys()) if (!nextOutputs.has(id)) outputs.delete(id);

    for (const descriptor of ports.inputs) {
      const existing = inputs.get(descriptor.id);
      if (existing) {
        existing.name = descriptor.name;
        existing.state = 'connected';
      } else {
        inputs.set(descriptor.id, { id: descriptor.id, name: descriptor.name,
          state: 'connected', onmidimessage: null });
      }
    }

    for (const descriptor of ports.outputs) {
      const existing = outputs.get(descriptor.id);
      if (existing) {
        existing.name = descriptor.name;
        existing.state = 'connected';
      } else {
        outputs.set(descriptor.id, {
          id: descriptor.id, name: descriptor.name, state: 'connected',
          send(bytes) {
            if (!Array.isArray(bytes) && !(bytes instanceof Uint8Array)) {
              throw new TypeError('MIDI output expects a byte array');
            }
            const packet = Array.from(bytes);
            if (packet.length < 1 || packet.length > MAX_PACKET_BYTES ||
                packet.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
              throw new RangeError('Invalid MIDI packet');
            }
            const result = bridge.sendMidi({ portId: descriptor.id, bytes: packet,
              timestampUs: Math.round(performance.now() * 1000) });
            if (result && typeof result.catch === 'function') result.catch(() => {});
          }
        });
      }
    }
    if (notify) access.onstatechange?.({ type: 'statechange' });
  };

  await syncPorts();
  bridge.setEventHandler(event => {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'portsChanged') {
      void syncPorts(true).catch(() => access.onstatechange?.({ type: 'statechange', error: true }));
      return;
    }
    if (event.type !== 'midi' || typeof event.portId !== 'string' ||
        !Array.isArray(event.bytes) || event.bytes.length < 1 ||
        event.bytes.length > MAX_PACKET_BYTES ||
        event.bytes.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255)) return;
    const input = inputs.get(event.portId);
    if (!input || typeof input.onmidimessage !== 'function') return;
    input.onmidimessage({ data: Uint8Array.from(event.bytes),
      receivedTime: Number.isFinite(event.timestampUs) ? event.timestampUs / 1000 : performance.now() });
  });

  access.close = () => {
    for (const input of inputs.values()) input.onmidimessage = null;
    inputs.clear();
    outputs.clear();
    bridge.close?.();
  };
  return access;
}
