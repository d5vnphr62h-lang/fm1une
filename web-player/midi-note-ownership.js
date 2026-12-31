export function createMidiMessageHandler({channel, identifyInput, holdNote, releaseNote, handleControlChange}) {
  if (typeof identifyInput !== 'function' || typeof holdNote !== 'function' ||
      typeof releaseNote !== 'function' || typeof handleControlChange !== 'function') {
    throw new TypeError('MIDI handler callbacks are required');
  }

  return function onMidiMessage(event) {
    const data = event?.data;
    if (!data || data.length < 3) return;
    const [status, data1, data2] = data;
    const kind = status & 0xF0;
    const eventChannel = status & 0x0F;
    if (eventChannel !== channel) return;

    const sourcePortId = identifyInput(event.target);
    const noteKey = 'midi:' + sourcePortId + ':' + eventChannel + ':' + data1;
    if (kind === 0x90 && data2 > 0) {
      holdNote(noteKey, data1, 'midi', sourcePortId);
      return;
    }
    if (kind === 0x80 || (kind === 0x90 && data2 === 0)) {
      releaseNote(noteKey);
      return;
    }
    if (kind === 0xB0) handleControlChange(data1, data2);
  };
}

export function releaseMidiNotesFromSource(heldNotes, sourcePortId, releaseNote) {
  let released = 0;
  for (const [id, entry] of heldNotes) {
    if (entry.source === 'midi' && entry.sourcePortId === sourcePortId) {
      releaseNote(id);
      released += 1;
    }
  }
  return released;
}
