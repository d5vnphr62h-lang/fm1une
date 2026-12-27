// Port-scoped MIDI note identity and bulk release helpers.
export function midiNoteId(portId, channel, note) {
  return 'midi:' + JSON.stringify([String(portId), Number(channel), Number(note)]);
}

// Remove only MIDI notes owned by the requested input port and optional channel.
// Returns the IDs that were released so callers can update their target state once.
export function releaseMidiNotes(heldNotes, portId, channel = null) {
  const released = [];
  for (const [id, entry] of heldNotes) {
    if (entry?.source !== 'midi' || entry.portId !== portId) continue;
    if (channel !== null && entry.channel !== channel) continue;
    heldNotes.delete(id);
    released.push(id);
  }
  return released;
}
