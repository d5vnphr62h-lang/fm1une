/**
 * Adapter around the WebPlayer's single live audio chain.
 * It owns no AudioContext, MediaStream, WorkletNode, or MIDI session.
 */
export class Fm1LiveVoiceController {
  constructor({ getState, applyParams, startAudio, stopAudio, syncWorkletParams, setDeviceId } = {}) {
    if (typeof getState !== 'function' || typeof startAudio !== 'function' || typeof stopAudio !== 'function') {
      throw new TypeError('getState, startAudio and stopAudio are required');
    }
    this.getState = getState;
    this.applyParamsCallback = applyParams || (() => {});
    this.startAudioCallback = startAudio;
    this.stopAudioCallback = stopAudio;
    this.syncWorkletParamsCallback = syncWorkletParams || (() => {});
    this.setDeviceId = setDeviceId || (() => {});
    this.lastPlan = null;
  }

  get active() {
    const state = this.getState() || {};
    return Boolean(state.running || state.starting);
  }

  applyPlan(params = {}, plan = null) {
    this.applyParamsCallback(params, plan);
    this.lastPlan = plan;
    this.syncWorkletParamsCallback();
  }

  start(deviceId = '', plan = null) {
    if (deviceId) this.setDeviceId(deviceId);
    this.lastPlan = plan;
    // startAudio must synchronously invoke AudioContext.resume() and getUserMedia()
    // before its first await; this call is intentionally not deferred.
    const result = this.startAudioCallback({ deviceId, plan, forceRestart: false });
    return Promise.resolve(result).then(value => {
      if (value === false) throw new Error('AUDIO_START_FAILED');
      return value;
    });
  }

  sync(params = null, plan = null) {
    if (params) this.applyParamsCallback(params, plan);
    this.lastPlan = plan || this.lastPlan;
    this.syncWorkletParamsCallback();
  }

  stop() {
    this.lastPlan = null;
    return this.stopAudioCallback();
  }
}

/**
 * Read non-identifying diagnostics from the active input track.
 * Browsers do not expose which physical iPhone microphone capsule is selected.
 */
export function inspectAudioInputTrack(track) {
  if (!track) return { available: false };
  let settings = {};
  let capabilities = {};
  try { settings = track.getSettings?.() || {}; } catch {}
  try { capabilities = track.getCapabilities?.() || {}; } catch {}
  const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;
  const booleanOrNull = value => typeof value === 'boolean' ? value : null;
  return {
    available: true,
    deviceIdAvailable: Boolean(settings.deviceId),
    groupIdAvailable: Boolean(settings.groupId),
    sampleRate: finite(settings.sampleRate),
    channelCount: finite(settings.channelCount),
    sampleSize: finite(settings.sampleSize),
    echoCancellation: booleanOrNull(settings.echoCancellation),
    noiseSuppression: booleanOrNull(settings.noiseSuppression),
    autoGainControl: booleanOrNull(settings.autoGainControl),
    capabilityEchoCancellation: Array.isArray(capabilities.echoCancellation)
      ? capabilities.echoCancellation.slice() : null,
    capabilityNoiseSuppression: Array.isArray(capabilities.noiseSuppression)
      ? capabilities.noiseSuppression.slice() : null,
    capabilityAutoGainControl: Array.isArray(capabilities.autoGainControl)
      ? capabilities.autoGainControl.slice() : null
  };
}
