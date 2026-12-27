/**
 * Audio output routing helpers.
 *
 * Browsers that expose AudioContext.setSinkId can select an output device.
 * Mobile browsers without that API remain on the operating-system audio route;
 * this module deliberately does not pretend to force the phone loudspeaker.
 */
export function supportsAudioOutputSelection(audioContext) {
  return Boolean(audioContext && typeof audioContext.setSinkId === 'function');
}

export async function listAudioOutputDevices(mediaDevices) {
  if (!mediaDevices || typeof mediaDevices.enumerateDevices !== 'function') return [];
  const devices = await mediaDevices.enumerateDevices();
  return devices.filter(device => device.kind === 'audiooutput');
}

export async function selectAudioOutput(audioContext, deviceId = '') {
  if (!supportsAudioOutputSelection(audioContext)) {
    throw new Error('Audio output selection is not supported by this browser');
  }
  await audioContext.setSinkId(deviceId);
  return deviceId;
}
