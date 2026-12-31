const BRIDGE_VERSION = 1;

function asBytes(data) {
  if (!Array.isArray(data) && !(data instanceof Uint8Array)) {
    throw new TypeError('MIDI data must be an array of bytes');
  }
  const bytes = Array.from(data);
  if (bytes.length !== 3 || bytes[0] < 0x80 || bytes[0] >= 0xF0 ||
      bytes[1] > 127 || bytes[2] > 127 ||
      bytes.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
    throw new RangeError('Only three-byte channel-voice MIDI messages are supported by this bridge');
  }
  return bytes;
}

function makePort(descriptor, type, postMessage) {
  const port = {
    id: String(descriptor.id),
    name: String(descriptor.name || descriptor.id),
    manufacturer: String(descriptor.manufacturer || ''),
    groupId: descriptor.groupId ? String(descriptor.groupId) : '',
    type,
    state: descriptor.state === 'disconnected' ? 'disconnected' : 'connected',
    connection: 'open',
    onmidimessage: null
  };
  if (type === 'output') {
    port.send = data => {
      if (port.state !== 'connected') throw new Error('MIDI output is disconnected');
      postMessage({ version: BRIDGE_VERSION, type: 'send', portId: port.id, data: asBytes(data) });
    };
  }
  return port;
}

function createNativeAccess(windowRef, timeoutMs) {
  const handler = windowRef?.webkit?.messageHandlers?.fm1Midi;
  if (!handler || typeof handler.postMessage !== 'function') return null;

  const inputs = new Map();
  const outputs = new Map();
  const pending = new Map();
  let nextRequestId = 1;
  let stateHandler = null;
  let closed = false;

  const postMessage = message => {
    if (closed) throw new Error('MIDI bridge is closed');
    handler.postMessage(message);
  };

  function updatePorts(target, descriptors, type) {
    const next = new Map();
    for (const descriptor of Array.isArray(descriptors) ? descriptors : []) {
      if (!descriptor || descriptor.id === undefined || descriptor.id === null) continue;
      const id = String(descriptor.id);
      const old = target.get(id);
      const port = old || makePort(descriptor, type, postMessage);
      port.name = String(descriptor.name || id);
      port.manufacturer = String(descriptor.manufacturer || '');
      port.groupId = descriptor.groupId ? String(descriptor.groupId) : '';
      port.state = descriptor.state === 'disconnected' ? 'disconnected' : 'connected';
      next.set(id, port);
    }
    for (const [id, port] of target) {
      if (!next.has(id)) port.state = 'disconnected';
    }
    target.clear();
    for (const [id, port] of next) target.set(id, port);
  }

  const access = {
    inputs,
    outputs,
    onstatechange: null,
    sysexEnabled: false,
    close() {
      try { handler.postMessage({ version: BRIDGE_VERSION, type: 'close' }); } catch {}
      closed = true;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('MIDI bridge closed'));
      }
      pending.clear();
      if (windowRef.fm1MidiBridge?.receive === receive) delete windowRef.fm1MidiBridge;
    }
  };

  function receive(message) {
    if (!message || message.version !== BRIDGE_VERSION || typeof message.type !== 'string') return;
    if (message.type === 'accessGranted' || message.type === 'accessDenied') {
      const entry = pending.get(message.requestId);
      if (!entry) return;
      pending.delete(message.requestId);
      clearTimeout(entry.timer);
      if (message.type === 'accessDenied') {
        entry.reject(Object.assign(new Error(message.reason || 'MIDI permission denied'), {
          name: message.reason === 'denied' ? 'NotAllowedError' : 'OperationError'
        }));
        return;
      }
      updatePorts(inputs, message.inputs, 'input');
      updatePorts(outputs, message.outputs, 'output');
      entry.resolve(access);
      return;
    }
    if (message.type === 'midi') {
      const port = inputs.get(String(message.portId));
      if (!port || port.state !== 'connected' || !Array.isArray(message.data)) return;
      const data = message.data;
      if (data.length < 1 || data.length > 3 ||
          data.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return;
      port.onmidimessage?.({
        data: Uint8Array.from(data),
        target: port,
        currentTarget: port,
        timeStamp: Number.isFinite(message.timeStamp) ? message.timeStamp : Date.now()
      });
      return;
    }
    if (message.type === 'portsChanged') {
      const before = new Map([
        ...[...inputs].map(([id, port]) => ['input:' + id, { port, state: port.state }]),
        ...[...outputs].map(([id, port]) => ['output:' + id, { port, state: port.state }])
      ]);
      updatePorts(inputs, message.inputs, 'input');
      updatePorts(outputs, message.outputs, 'output');
      const after = new Map([
        ...[...inputs].map(([id, port]) => ['input:' + id, port]),
        ...[...outputs].map(([id, port]) => ['output:' + id, port])
      ]);
      for (const [key, previous] of before) {
        const current = after.get(key);
        if (!current || previous.state !== current.state) {
          const port = current || previous.port;
          if (!current) port.state = 'disconnected';
          stateHandler?.({ port, type: 'statechange' });
          access.onstatechange?.({ port, type: 'statechange' });
        }
      }
      for (const [key, port] of after) {
        if (!before.has(key)) {
          stateHandler?.({ port, type: 'statechange' });
          access.onstatechange?.({ port, type: 'statechange' });
        }
      }
    }
  }

  windowRef.fm1MidiBridge = { receive };
  access.setStateHandler = callback => { stateHandler = callback; };
  access.request = () => new Promise((resolve, reject) => {
    const requestId = nextRequestId++;
    const timer = setTimeout(() => {
      pending.delete(requestId);
      const error = new Error('Native MIDI bridge access timed out');
      error.name = 'TimeoutError';
      reject(error);
    }, timeoutMs);
    pending.set(requestId, { resolve, reject, timer });
    try {
      postMessage({ version: BRIDGE_VERSION, type: 'requestAccess', requestId, sysex: false });
    } catch (error) {
      clearTimeout(timer);
      pending.delete(requestId);
      reject(error);
    }
  });

  return access;
}

export function createMidiAccess({ navigatorRef = globalThis.navigator,
  windowRef = globalThis.window, timeoutMs = 5000 } = {}) {
  const nativeAccess = createNativeAccess(windowRef, timeoutMs);
  if (nativeAccess) {
    return {
      mode: 'ios-coremidi-bridge',
      async requestAccess() {
        const access = await nativeAccess.request();
        return access;
      },
      close() { nativeAccess.close(); }
    };
  }

  return {
    mode: 'web-midi',
    async requestAccess() {
      if (typeof navigatorRef?.requestMIDIAccess !== 'function') {
        const error = new Error('Web MIDI and native iOS MIDI bridge are unavailable');
        error.name = 'NotSupportedError';
        throw error;
      }
      return navigatorRef.requestMIDIAccess({ sysex: false });
    },
    close() {}
  };
}

/**
 * Select a deterministic MIDI output without guessing between unrelated devices.
 * Prefer the unique output paired with an available input; a lone output is safe
 * as a fallback. Multiple unpaired/ambiguous outputs require explicit selection.
 */
export function selectMidiOutput(inputs = [], outputs = []) {
  const availableInputs = inputs.filter(port => port?.state !== 'disconnected');
  const availableOutputs = outputs.filter(port => port?.state !== 'disconnected');
  if (availableOutputs.length === 1) return availableOutputs[0];
  const paired = availableOutputs.filter(output => output.groupId &&
    availableInputs.some(input => input.groupId && input.groupId === output.groupId));
  return paired.length === 1 ? paired[0] : null;
}
