// Port-scoped MIDI note identity and input lifecycle helpers.
export function midiNoteId(portId, channel, note) {
  return 'midi:' + JSON.stringify([String(portId), Number(channel), Number(note)]);
}

// Route one raw Web MIDI message through the production ownership callbacks.
export function routeMidiMessage({ event, portId, channel: acceptedChannel = null, onNoteOn, onNoteOff, onAllSoundOff, onAllNotesOff, onControlChange }) {
  const [status, data1, data2] = event.data;
  const kind = status & 0xF0;
  const channel = status & 0x0F;
  if (acceptedChannel !== null && channel !== acceptedChannel) return false;

  const noteId = midiNoteId(portId, channel, data1);
  if (kind === 0x90 && data2 > 0) {
    onNoteOn(noteId, data1, portId, channel);
    return true;
  }
  if (kind === 0x80 || (kind === 0x90 && data2 === 0)) {
    onNoteOff(noteId);
    return true;
  }
  if (kind === 0xB0) {
    if (data1 === 120) {
      onAllSoundOff(portId, channel);
      return true;
    }
    if (data1 === 123) {
      onAllNotesOff(portId, channel);
      return true;
    }
    if (typeof onControlChange === 'function') onControlChange(data1, data2, portId, channel);
    return true;
  }
  return false;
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

// Reconcile Web MIDI inputs and bind each message handler to its owning port.
// Disconnect cleanup runs before the previous input handlers are detached.
export function refreshMidiInputs({ access, previousIds, previousInputs, onMessage, onDisconnect }) {
  const inputs = [...access.inputs.values()].filter(input => input.state === 'connected');
  const inputIds = new Set(inputs.map(input => input.id));

  for (const previousId of previousIds) {
    if (!inputIds.has(previousId)) onDisconnect(previousId);
  }
  for (const input of previousInputs) input.onmidimessage = null;
  for (const input of inputs) {
    input.onmidimessage = event => onMessage(event, input.id);
  }

  return { inputs, inputIds };
}
