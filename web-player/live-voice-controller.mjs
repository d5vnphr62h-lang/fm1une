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
    return this.startAudioCallback({ deviceId, plan, forceRestart: false });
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
