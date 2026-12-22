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
