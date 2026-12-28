/**
 * Read Web MIDI map-like collections without assuming that values() is iterable.
 * Some embedded WebKit MIDI bridges expose a Map-shaped object whose values()
 * result has next() but does not implement Symbol.iterator.
 */
export function collectMidiPorts(collection) {
  if (!collection) return [];
  const ports = [];
  const seen = new Set();
  const add = (port) => {
    if (!port || (typeof port !== 'object' && typeof port !== 'function') || seen.has(port)) return;
    seen.add(port);
    ports.push(port);
  };
  const consume = (source) => {
    if (!source) return;
    if (typeof source.forEach === 'function') {
      source.forEach(add);
      return;
    }
    if (typeof source[Symbol.iterator] === 'function') {
      for (const item of source) add(item);
      return;
    }
    if (typeof source.next === 'function') {
      // Tolerate iterator-like host bridge objects missing [Symbol.iterator].
      for (let count = 0; count < 4096; count += 1) {
        const step = source.next();
        if (!step || step.done) break;
        add(step.value);
      }
      return;
    }
    if (Number.isSafeInteger(source.length) && source.length >= 0) {
      for (let index = 0; index < Math.min(source.length, 4096); index += 1) add(source[index]);
    }
  };

  try {
    if (typeof collection.forEach === 'function') {
      collection.forEach(add);
      return ports;
    }
  } catch { /* Continue with other map-like access patterns. */ }

  try {
    if (typeof collection.values === 'function') consume(collection.values());
    if (ports.length) return ports;
  } catch { /* Some native bridges throw from values(); try keys/get below. */ }

  try {
    if (typeof collection.keys === 'function' && typeof collection.get === 'function') {
      consume(collection.keys());
      if (ports.length) return ports;
      const keys = collection.keys();
      if (keys && typeof keys.next === 'function') {
        for (let count = 0; count < 4096; count += 1) {
          const step = keys.next();
          if (!step || step.done) break;
          add(collection.get(step.value));
        }
      }
    }
  } catch { /* Fall through to arrays and object-backed collections. */ }

  try {
    consume(collection);
    if (ports.length) return ports;
  } catch { /* Fall through to own enumerable values. */ }

  try {
    for (const key of Object.keys(collection)) add(collection[key]);
  } catch { /* Return whatever could be read safely. */ }
  return ports;
}
