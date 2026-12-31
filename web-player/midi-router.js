const ECHO_WINDOW_MS = 120;

function bytesOf(data) {
  if (!data || typeof data.length !== 'number' || data.length !== 3) return null;
  const bytes = Array.from(data);
  return bytes[0] >= 0x80 && bytes[0] < 0xF0 && bytes[1] <= 127 && bytes[2] <= 127 &&
    bytes.every(value => Number.isInteger(value) && value >= 0 && value <= 255) ? bytes : null;
}

function portId(port) {
  return String(port?.id || port?.name || 'unknown-midi-port');
}

function fingerprint(bytes) {
  return bytes.join(',');
}

export function createMidiRouter({ onEvent = () => {}, onPortLost = () => {},
  now = () => Date.now(), echoWindowMs = ECHO_WINDOW_MS } = {}) {
  const inputs = new Map();
  const outputs = new Map();
  const held = new Map();
  const echoLedger = new Map();
  let disposed = false;

  function pruneEchoes(time) {
    for (const [key, entries] of echoLedger) {
      const fresh = entries.filter(entry => time - entry.time <= echoWindowMs);
      if (fresh.length) echoLedger.set(key, fresh);
      else echoLedger.delete(key);
    }
  }

  function consumeEcho(sourceGroupId, bytes, time) {
    if (!sourceGroupId) return false;
    pruneEchoes(time);
    const key = sourceGroupId + '|' + fingerprint(bytes);
    const entries = echoLedger.get(key);
    if (!entries?.length) return false;
    entries.shift();
    if (!entries.length) echoLedger.delete(key);
    return true;
  }

  function handleMessage(event) {
    if (disposed) return;
    const bytes = bytesOf(event?.data);
    if (!bytes) return;
    const status = bytes[0];
    if (status < 0x80 || status >= 0xF0) return;
    const kind = status & 0xF0;
    const channel = status & 0x0F;
    const data1 = bytes[1] ?? 0;
    const data2 = bytes[2] ?? 0;
    if (data1 > 127 || data2 > 127) return;

    const port = event.target || event.currentTarget;
    const sourcePortId = portId(port);
    const sourceGroupId = String(port?.groupId || '');
    const time = now();
    if (consumeEcho(sourceGroupId, bytes, time)) return;

    const normalized = { status, kind, channel, data1, data2, bytes,
      sourcePortId, sourceGroupId, target: port, timeStamp: time };

    if (kind === 0x90 && data2 > 0) {
      const key = JSON.stringify([sourcePortId, channel, data1]);
      if (!held.has(key)) held.set(key, { sourcePortId, channel, note: data1 });
      // Repeated Note On is a legal retrigger; ownership remains a single source/channel/note key.
      onEvent({ ...normalized, type: 'noteon', note: data1, velocity: data2 });
      return;
    }
    if (kind === 0x80 || (kind === 0x90 && data2 === 0)) {
      const key = JSON.stringify([sourcePortId, channel, data1]);
      if (!held.has(key)) return;
      held.delete(key);
      onEvent({ ...normalized, type: 'noteoff', note: data1, velocity: kind === 0x80 ? data2 : 0 });
      return;
    }
    if (kind === 0xB0) {
      if (data1 >= 120) {
        if (data1 === 123 || data1 === 120) releaseSource(sourcePortId, false, channel);
        return;
      }
      onEvent({ ...normalized, type: 'cc', cc: data1, value: data2 });
    }
  }

  function releaseSource(sourcePortId, notify = true, channel = null) {
    for (const [key, entry] of held) {
      if (entry.sourcePortId !== sourcePortId || (channel !== null && entry.channel !== channel)) continue;
      held.delete(key);
      onEvent({ type: 'noteoff', status: 0x80 | entry.channel, kind: 0x80,
        channel: entry.channel, data1: entry.note, data2: 0,
        note: entry.note, velocity: 0, sourcePortId, sourceGroupId: '',
        bytes: [0x80 | entry.channel, entry.note, 0], timeStamp: now(), synthetic: true });
    }
    if (notify) onPortLost(sourcePortId);
  }

  function syncInputs(nextInputs = []) {
    if (disposed) return;
    const next = new Map(nextInputs.map(port => [portId(port), port]));
    for (const [id, old] of inputs) {
      const replacement = next.get(id);
      if (!replacement || replacement.state === 'disconnected' || replacement !== old) {
        old.onmidimessage = null;
        inputs.delete(id);
        releaseSource(id, true);
      }
    }
    for (const [id, port] of next) {
      if (port.state === 'disconnected') continue;
      inputs.set(id, port);
      port.onmidimessage = handleMessage;
    }
  }

  function syncOutputs(nextOutputs = []) {
    outputs.clear();
    for (const port of nextOutputs) {
      if (port?.state !== 'disconnected') outputs.set(portId(port), port);
    }
  }

  function send(output, data) {
    const bytes = bytesOf(data);
    if (!output || !bytes || output.state === 'disconnected') return false;
    const groupId = String(output.groupId || '');
    const sendTime = now();
    pruneEchoes(sendTime);
    if (groupId) {
      const key = groupId + '|' + fingerprint(bytes);
      const entries = echoLedger.get(key) || [];
      const echoEntry = { time: sendTime };
      entries.push(echoEntry);
      echoLedger.set(key, entries);
    }
    const key = groupId ? groupId + '|' + fingerprint(bytes) : null;
    const echoEntry = key ? (echoLedger.get(key) || []).at(-1) : null;
    const rollbackEcho = () => {
      if (!key || !echoEntry) return;
      const entries = echoLedger.get(key) || [];
      const index = entries.indexOf(echoEntry);
      if (index >= 0) entries.splice(index, 1);
      if (entries.length) echoLedger.set(key, entries); else echoLedger.delete(key);
    };
    try {
      const result = output.send(bytes);
      if (result && typeof result.then === 'function') {
        return result.then(() => true, error => {
          rollbackEcho();
          throw error;
        });
      }
      return true;
    } catch (error) {
      rollbackEcho();
      throw error;
    }
  }

  function releaseAll() {
    for (const id of inputs.keys()) releaseSource(id, false);
  }

  function dispose() {
    if (disposed) return;
    for (const [id, port] of inputs) {
      port.onmidimessage = null;
      releaseSource(id);
    }
    inputs.clear();
    outputs.clear();
    echoLedger.clear();
    disposed = true;
  }

  return {
    syncInputs,
    syncOutputs,
    send,
    releaseAll,
    dispose,
    get heldNoteCount() { return held.size; },
    get inputCount() { return inputs.size; },
    get outputCount() { return outputs.size; }
  };
}
