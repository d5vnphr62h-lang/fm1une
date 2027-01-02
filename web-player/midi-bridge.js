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

function makePort(descriptor, type, sendMessage) {
  const port = {
    id: String(descriptor.id),
    name: String(descriptor.name || descriptor.id),
    manufacturer: String(descriptor.manufacturer || ''),
    profileId: descriptor.profileId ? String(descriptor.profileId) : null,
    groupId: descriptor.groupId ? String(descriptor.groupId) : '',
    type,
    state: descriptor.state === 'disconnected' ? 'disconnected' : 'connected',
    connection: 'open',
    onmidimessage: null
  };
  if (type === 'output') {
    port.send = data => {
      if (port.state !== 'connected') throw new Error('MIDI output is disconnected');
      return sendMessage(port.id, asBytes(data));
    };
  }
  return port;
}

function createInjectedHostAccess(windowRef) {
  const bridge = windowRef?.fm1MidiBridge;
  if (bridge?.version !== BRIDGE_VERSION ||
      typeof bridge.requestAccess !== 'function' ||
      typeof bridge.send !== 'function' ||
      typeof bridge.setMessageHandler !== 'function' ||
      typeof bridge.setStateChangeHandler !== 'function' ||
      typeof bridge.close !== 'function') return null;

  const inputs = new Map();
  const outputs = new Map();
  let closed = false;

  function updatePorts(target, descriptors, type, notify = false) {
    const next = new Map();
    for (const descriptor of Array.isArray(descriptors) ? descriptors : []) {
      if (!descriptor || descriptor.id === undefined || descriptor.id === null) continue;
      const id = String(descriptor.id);
      const old = target.get(id);
      const port = old || makePort(descriptor, type,
        (portId, bytes) => bridge.send(portId, bytes));
      port.name = String(descriptor.name || id);
      port.manufacturer = String(descriptor.manufacturer || '');
      port.profileId = descriptor.profileId ? String(descriptor.profileId) : null;
      // The native host deliberately does not invent a pair ID when CoreMIDI
      // cannot prove that its input and output endpoints are paired.
      port.groupId = descriptor.groupId ? String(descriptor.groupId) : '';
      port.state = descriptor.state === 'disconnected' ? 'disconnected' : 'connected';
      next.set(id, port);
      if (notify && (!old || old.state !== port.state)) {
        access.onstatechange?.({ port, type: 'statechange' });
      }
    }
    for (const [id, port] of target) {
      if (!next.has(id)) {
        port.state = 'disconnected';
        if (notify) access.onstatechange?.({ port, type: 'statechange' });
      }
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
      if (closed) return;
      closed = true;
      bridge.setMessageHandler(null);
      bridge.setStateChangeHandler(null);
      bridge.close();
      for (const port of [...inputs.values(), ...outputs.values()]) {
        port.state = 'disconnected';
      }
      inputs.clear();
      outputs.clear();
    }
  };

  bridge.setMessageHandler(message => {
    if (closed || !message || typeof message !== 'object') return;
    const port = inputs.get(String(message.portId));
    if (!port || port.state !== 'connected') return;
    let data;
    try { data = asBytes(message.data); } catch { return; }
    port.onmidimessage?.({
      data: Uint8Array.from(data),
      target: port,
      currentTarget: port,
      timeStamp: Number.isFinite(message.receivedTime) ? message.receivedTime : Date.now()
    });
  });

  bridge.setStateChangeHandler(event => {
    if (closed || !event || !event.port) return;
    const type = event.port.type === 'input' ? 'input' :
      event.port.type === 'output' ? 'output' : null;
    if (!type) return;
    const target = type === 'input' ? inputs : outputs;
    const id = String(event.port.id);
    if (event.action === 'disconnected') {
      const port = target.get(id);
      if (!port) return;
      port.state = 'disconnected';
      target.delete(id);
      access.onstatechange?.({ port, type: 'statechange' });
      return;
    }
    if (event.action === 'connected') {
      const descriptor = event.port;
      if (descriptor.id === undefined || descriptor.id === null) return;
      const id = String(descriptor.id);
      const oldPort = target.get(id);
      const port = oldPort || makePort(descriptor, type,
        (portId, bytes) => bridge.send(portId, bytes));
      port.name = String(descriptor.name || id);
      port.manufacturer = String(descriptor.manufacturer || '');
      port.profileId = descriptor.profileId ? String(descriptor.profileId) : null;
      port.groupId = descriptor.groupId ? String(descriptor.groupId) : '';
      port.state = 'connected';
      target.set(id, port);
      access.onstatechange?.({ port, type: 'statechange' });
    }
  });

  access.request = async () => {
    if (closed) throw new Error('MIDI bridge is closed');
    const descriptors = await bridge.requestAccess({ sysex: false });
    if (closed) throw new Error('MIDI bridge closed during access request');
    updatePorts(inputs, descriptors?.inputs, 'input');
    updatePorts(outputs, descriptors?.outputs, 'output');
    return access;
  };

  return access;
}

// Compatibility path for hosts implementing the earlier postMessage/receive
// envelope. New native hosts should expose the injected object contract above.
function createMessageHostAccess(windowRef, timeoutMs) {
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
      const port = old || makePort(descriptor, type,
        (portId, bytes) => postMessage({ version: BRIDGE_VERSION, type: 'send', portId, data: bytes }));
      port.name = String(descriptor.name || id);
      port.manufacturer = String(descriptor.manufacturer || '');
      port.profileId = descriptor.profileId ? String(descriptor.profileId) : null;
      port.groupId = descriptor.groupId ? String(descriptor.groupId) : '';
      port.state = descriptor.state === 'disconnected' ? 'disconnected' : 'connected';
      next.set(id, port);
    }
    for (const [id, port] of target) if (!next.has(id)) port.state = 'disconnected';
    target.clear();
    for (const [id, port] of next) target.set(id, port);
  }

  const access = {
    inputs, outputs, onstatechange: null, sysexEnabled: false,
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
      if (!port || port.state !== 'connected') return;
      let data;
      try { data = asBytes(message.data); } catch { return; }
      port.onmidimessage?.({
        data: Uint8Array.from(data), target: port, currentTarget: port,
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
      for (const [key, port] of after) if (!before.has(key)) {
        stateHandler?.({ port, type: 'statechange' });
        access.onstatechange?.({ port, type: 'statechange' });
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
    try { postMessage({ version: BRIDGE_VERSION, type: 'requestAccess', requestId, sysex: false }); }
    catch (error) {
      clearTimeout(timer);
      pending.delete(requestId);
      reject(error);
    }
  });
  return access;
}

export function createMidiAccess({ navigatorRef = globalThis.navigator,
  windowRef = globalThis.window, timeoutMs = 5000 } = {}) {
  const injectedAccess = createInjectedHostAccess(windowRef);
  if (injectedAccess) {
    return {
      mode: 'ios-coremidi-bridge',
      async requestAccess() { return injectedAccess.request(); },
      close() { injectedAccess.close(); }
    };
  }

  const messageAccess = createMessageHostAccess(windowRef, timeoutMs);
  if (messageAccess) {
    return {
      mode: 'ios-coremidi-bridge',
      async requestAccess() { return messageAccess.request(); },
      close() { messageAccess.close(); }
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
