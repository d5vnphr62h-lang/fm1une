// Port-scoped MIDI note identity and input lifecycle helpers.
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
