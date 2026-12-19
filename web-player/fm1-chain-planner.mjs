/**
 * FM1UNE input-chain planner.
 *
 * The microphone/DSP path is independent of the selected FM control surface.
 * MIDI is a control transport only; it never represents an audio duplex path.
 *
 * The voiceController contract is intentionally small:
 *   applyPlan(plan)       optional, synchronous parameter update
 *   start(deviceId, plan) starts capture; call this from a user gesture
 *   sync(plan)            optional parameter refresh while capture is running
 *   stop()                stops capture and releases owned resources
 *
 * This module does not import a concrete UI/controller implementation. That
 * keeps it testable and prevents the planner from opening a second audio or
 * MIDI session.
 */

export const FM_SOURCE_MODES = Object.freeze(['virtual', 'visual', 'physical']);

const WORKLET_NUMERIC_FIELDS = Object.freeze({
  inputGain: [0, 127, 96],
  outputLevel: [0, 127, 100],
  gateThreshold: [0, 127, 24],
  compThreshold: [0, 127, 76],
  compRatio: [0, 127, 24],
  compMakeup: [0, 127, 0],
  eqHighpass: [0, 127, 24],
  eqLowMid: [0, 127, 64],
  eqPresence: [0, 127, 64],
  eqAir: [0, 127, 0],
  retune: [0, 127, 24],
  flex: [0, 127, 48],
  humanize: [0, 127, 12],
  vibrato: [0, 127, 0],
  deesserThreshold: [0, 127, 64],
  deesserFrequency: [0, 127, 64],
  deesserAmount: [0, 127, 0],
  root: [0, 11, 0],
  scale: [0, 2, 0],
  algorithm: [0, 2, 0]
});

const WORKLET_BOOLEAN_FIELDS = Object.freeze([
  'bypass', 'feedbackEnabled', 'deesserEnabled'
]);

function clampInteger(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(min, Math.min(max, Math.round(number)))
    : fallback;
}

function readWorkletParams(desired = {}) {
  const params = {};
  for (const [field, [min, max, fallback]] of Object.entries(WORKLET_NUMERIC_FIELDS)) {
    if (desired[field] !== undefined) {
      params[field] = clampInteger(desired[field], min, max, fallback);
    }
  }
  for (const field of WORKLET_BOOLEAN_FIELDS) {
    if (desired[field] !== undefined) params[field] = Boolean(desired[field]);
  }
  return params;
}

export function detectFm1Platform(nav = globalThis.navigator, win = globalThis.window) {
  const ua = String(nav?.userAgent || '');
  const platform = String(nav?.platform || '');
  const touchPoints = Number(nav?.maxTouchPoints || 0);
  const isIosWebKit = /iPhone|iPad|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && touchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const hasWebMidi = typeof nav?.requestMIDIAccess === 'function';
  const hasAudioContext = typeof win?.AudioContext === 'function'
    || typeof win?.webkitAudioContext === 'function';
  const hasGetUserMedia = typeof nav?.mediaDevices?.getUserMedia === 'function';
  const isSecureContext = Boolean(win?.isSecureContext);
  const hasAudioWorklet = Boolean(win?.AudioWorkletNode)
    && typeof win?.AudioWorkletNode === 'function';
  const hasWebAssembly = typeof win?.WebAssembly === 'object'
    || typeof globalThis.WebAssembly === 'object';
  const hasMediaRecorder = typeof win?.MediaRecorder === 'function';
  const browserFamily = isAndroid ? 'android' : isIosWebKit ? 'ios-webkit'
    : /Chrome|Chromium|CriOS/i.test(ua) ? 'chromium'
    : /Safari/i.test(ua) ? 'safari' : 'other';
  return {
    browserFamily,
    isAndroid,
    isIosWebKit,
    isSecureContext,
    hasWebMidi,
    hasAudioContext,
    hasAudioWorklet,
    hasGetUserMedia,
    hasWebAssembly,
    hasMediaRecorder,
    audioCaptureAvailable: isSecureContext && hasAudioContext && hasGetUserMedia
  };
}

export function planFm1InputChain({
  fmSource = 'virtual',
  platform = {},
  desired = {},
  deviceId = ''
} = {}) {
  const source = FM_SOURCE_MODES.includes(fmSource) ? fmSource : 'virtual';
  const isIosWebKit = Boolean(platform.isIosWebKit);
  const hasWebMidi = Boolean(platform.hasWebMidi);
  const wiredHeadphonesConfirmed = Boolean(platform.wiredHeadphonesConfirmed);
  const warnings = [];

  const monitorRequested = Boolean(desired.monitorEnabled);
  const monitorEnabled = monitorRequested && wiredHeadphonesConfirmed;

  if (isIosWebKit && !wiredHeadphonesConfirmed) {
    warnings.push('ios_wired_headphones_unconfirmed');
  }
  if (monitorRequested && !wiredHeadphonesConfirmed) {
    warnings.push('monitor_blocked_until_headphones_confirmed');
  }
  if (source === 'physical' && !hasWebMidi) {
    warnings.push('physical_midi_bridge_unavailable');
  }

  const audio = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1
  };
  if (deviceId) audio.deviceId = { exact: String(deviceId) };

  const dspParams = readWorkletParams(desired);
  dspParams.monitorEnabled = monitorEnabled;

  let midiPlan;
  if (source === 'physical' && hasWebMidi) {
    midiPlan = {
      mode: 'bridge_available',
      noteRouting: 'selected_port_only',
      outputEnabled: false,
      audioDuplex: false
    };
  } else if (source === 'physical') {
    midiPlan = {
      mode: 'unavailable',
      noteRouting: 'local_only',
      outputEnabled: false,
      audioDuplex: false
    };
  } else {
    midiPlan = {
      mode: source === 'virtual' ? 'internal_keybed' : 'visual_overlay',
      noteRouting: 'local_only',
      outputEnabled: false,
      audioDuplex: false
    };
  }

  return {
    source,
    micPlan: {
      enabled: true,
      devicePreference: deviceId ? 'explicit_device' : 'system_default',
      constraints: { audio },
      audioSessionHint: isIosWebKit ? 'play-and-record' : 'auto'
    },
    dspPlan: dspParams,
    midiPlan,
    warnings
  };
}

export class Fm1ChainScheduler {
  constructor({ voiceController, midiAdapter = null, onPlanChange = null } = {}) {
    if (!voiceController) throw new TypeError('voiceController is required');
    this.voice = voiceController;
    this.midi = midiAdapter;
    this.onPlanChange = onPlanChange;
    this.currentPlan = null;
    this._timer = null;
    this._generation = 0;
    this._starting = null;
  }

  detectPlatform() {
    return detectFm1Platform();
  }

  async schedule({
    fmSource = 'virtual',
    deviceId = '',
    presetParams = {},
    monitorEnabled = false,
    bypass = false,
    wiredHeadphonesConfirmed = false,
    startMic = true,
    delayMs = 0
  } = {}) {
    if (this._timer !== null) {
      clearTimeout(this._timer);
      this._timer = null;
    }

    // getUserMedia/AudioContext startup must remain in the initiating user
    // gesture. A timer-delayed schedule may update a running chain, not start it.
    if (startMic && delayMs > 0) {
      throw new Error('MIC_START_REQUIRES_USER_GESTURE');
    }

    const generation = ++this._generation;
    const platform = {
      ...this.detectPlatform(),
      wiredHeadphonesConfirmed
    };
    const plan = planFm1InputChain({
      fmSource,
      platform,
      desired: { ...presetParams, monitorEnabled, bypass },
      deviceId
    });

    const apply = () => {
      if (generation !== this._generation) return null;
      this.currentPlan = plan;

      if (typeof this.voice.applyPlan === 'function') {
        this.voice.applyPlan(plan.dspPlan, plan);
      } else if (this.voice.state && typeof this.voice.state === 'object') {
        Object.assign(this.voice.state, plan.dspPlan);
      }

      const active = Boolean(
        this.voice.active ?? this.voice.state?.active ?? this.voice.state?.running
      );
      if (startMic && !active) {
        if (this._starting) {
          return this._starting.then(() => {
            if (generation !== this._generation) return null;
            if (typeof this.voice.sync === 'function') this.voice.sync(plan.dspPlan, plan);
            else this.voice.syncWorkletParams?.();
            this.onPlanChange?.(plan);
            return plan;
          });
        }

        // Invoke before the first await in this method to preserve user activation.
        const started = this.voice.start(deviceId, plan);
        const pending = Promise.resolve(started).then(() => {
          if (generation === this._generation) this.onPlanChange?.(plan);
          return plan;
        }).finally(() => {
          if (this._starting === pending) this._starting = null;
        });
        this._starting = pending;
        return pending;
      }

      if (typeof this.voice.sync === 'function') this.voice.sync(plan.dspPlan, plan);
      else this.voice.syncWorkletParams?.();
      this.onPlanChange?.(plan);
      return plan;
    };

    if (delayMs > 0) {
      return new Promise((resolve, reject) => {
        this._timer = setTimeout(() => {
          this._timer = null;
          try {
            Promise.resolve(apply()).then(resolve, reject);
          } catch (error) {
            reject(error);
          }
        }, Math.max(0, Number(delayMs) || 0));
      });
    }

    return await apply();
  }

  async teardown() {
    this._generation += 1;
    if (this._timer !== null) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this.midi?.allNotesOffFm1Only?.();
    await this._starting?.catch(() => {});
    await this.voice.stop?.();
    this.currentPlan = null;
  }
}
