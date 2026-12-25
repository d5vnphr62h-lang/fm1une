/**
 * FM1UNE MIDI 1.0 normalization boundary.
 * This adapter consumes one complete Web MIDI message. USB/BLE stream
 * packetization and SysEx protocol interpretation remain separate adapters.
 */
export function parseMidi1Message(input) {
  if (input == null || typeof input.length !== 'number') return null;
  const bytes = Array.from(input, Number);
  if (!bytes.length || bytes.some(v => !Number.isInteger(v) || v < 0 || v > 255)) return null;
  const status = bytes[0];

  if (status >= 0xf8) return bytes.length === 1 ? { type: 'realtime', status } : null;
  if (status === 0xf0) {
    if (bytes.length < 2 || bytes[bytes.length - 1] !== 0xf7) return null;
    const payload = bytes.slice(1, -1);
    if (payload.some(v => v > 0x7f)) return null;
    return { type: 'sysex', data: payload };
  }

  if (status >= 0x80 && status <= 0xef) {
    const command = status & 0xf0;
    const channel = (status & 0x0f) + 1;
    const expected = command === 0xc0 || command === 0xd0 ? 2 : 3;
    if (bytes.length !== expected || bytes.slice(1).some(v => v < 0 || v > 0x7f)) return null;
    const a = bytes[1];
    const b = expected === 3 ? bytes[2] : undefined;

    switch (command) {
      case 0x80: return { type: 'noteoff', channel, note: a, velocity: b };
      case 0x90: return b === 0
        ? { type: 'noteoff', channel, note: a, velocity: 0 }
        : { type: 'noteon', channel, note: a, velocity: b };
      case 0xa0: return { type: 'polyaftertouch', channel, note: a, pressure: b };
      case 0xb0: return { type: 'cc', channel, controller: a, value: b };
      case 0xc0: return { type: 'program', channel, program: a };
      case 0xd0: return { type: 'channelpressure', channel, pressure: a };
      case 0xe0: return { type: 'pitchbend', channel, value: (b << 7) | a };
      default: return null;
    }
  }

  if ([0xf1, 0xf2, 0xf3, 0xf6].includes(status)) {
    const expected = status === 0xf2 ? 3 : (status === 0xf1 || status === 0xf3 ? 2 : 1);
    if (bytes.length !== expected || bytes.slice(1).some(v => v > 0x7f)) return null;
    return { type: 'system', status, data: bytes.slice(1) };
  }
  return null;
}

export function midiNoteOwnerKey(sourcePort, channel, note) {
  if (!Number.isInteger(channel) || channel < 1 || channel > 16 ||
      !Number.isInteger(note) || note < 0 || note > 127) {
    throw new RangeError('Invalid MIDI channel or note');
  }
  const port = String(sourcePort || 'web-midi-input');
  return `midi:${port}:${channel}:${note}`;
}

export function midiNotesOwnedByPort(heldNotes, sourcePort) {
  if (!heldNotes || typeof heldNotes.entries !== 'function') return [];
  return [...heldNotes.entries()]
    .filter(([, entry]) => entry?.source === 'midi' && entry.sourcePort === sourcePort)
    .map(([id]) => id);
}
