export function reconcileMidiInputs(previousInputs, nextInputs, {
  identifyInput,
  releaseNotesFromSource,
  onMessage
}) {
  if (typeof identifyInput !== 'function' ||
      typeof releaseNotesFromSource !== 'function' ||
      typeof onMessage !== 'function') {
    throw new TypeError('MIDI input lifecycle callbacks are required');
  }
  const previous = Array.from(previousInputs || []);
  const next = Array.from(nextInputs || []);
  const nextObjects = new Set(next);

  for (const input of previous) {
    input.onmidimessage = null;
    if (!nextObjects.has(input) || input.state === 'disconnected') {
      releaseNotesFromSource(identifyInput(input));
    }
  }
  for (const input of next) input.onmidimessage = onMessage;
  return next;
}

export function listMidiPorts(portMap, limit = 256) {
  if (!portMap || !Number.isInteger(limit) || limit < 1) return [];
  const unique = new Set();
  const add = port => {
    if (port && typeof port === 'object' && unique.size < limit) unique.add(port);
  };

  // Web MIDI maplike objects specify forEach; prefer it because some WebView
  // polyfills expose values() iterators without Symbol.iterator.
  if (typeof portMap.forEach === 'function') {
    try {
      portMap.forEach(port => add(port));
      if (unique.size) return Array.from(unique);
    } catch { /* fall through to iterator and object-property adapters */ }
  }

  if (typeof portMap.values === 'function') {
    try {
      const values = portMap.values();
      if (values && typeof values.next === 'function') {
        for (let i = 0; i < limit; i++) {
          const item = values.next();
          if (!item || item.done) break;
          add(item.value);
        }
        if (unique.size) return Array.from(unique);
      } else if (values && typeof values[Symbol.iterator] === 'function') {
        for (const port of values) {
          add(port);
          if (unique.size >= limit) break;
        }
        if (unique.size) return Array.from(unique);
      }
    } catch { /* fall through to object-property adapter */ }
  }

  try {
    for (const key of Object.keys(portMap)) {
      add(portMap[key]);
      if (unique.size >= limit) break;
    }
  } catch { /* malformed host map: return the safe empty/partial result */ }
  return Array.from(unique);
}
