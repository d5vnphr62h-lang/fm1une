/* FM1UNE optional FM-1 MIDI adapter.
 * Transport only: no audio routing, microphone capture, or DSP ownership.
 * Stock MIDI is the default. RemoteFM1 is an explicit opt-in profile.
 * Derived from the FM1LINK transport contract in d5vnphr62h-lang/moog55
 * (web/fm1link.js, commit bb96b3f1ee237ecb6d50cf4c32fce225c74c8617).
 */
export const FM1_BUTTONS = Object.freeze([
  'OCT-', 'OCT+', 'FX', 'SEL', 'ENV', 'LFO', 'EDIT', 'GLO',
  'HOME', 'SAVE', 'ARP', 'SEQ', 'PLAY', 'REC'
]);
export const FM1_ENCODERS = Object.freeze([
  'select', 'algorithm', 'presets', 'k1', 'k2', 'k3', 'k4'
]);
const DEFAULTS = Object.freeze({
  profile: 'stock', mode: 'rel64', learnMode: 'abs',
  inputId: '', inputChosen: false, outputId: '',
  noteChannel: 1, keyLedMirror: false, keyLedChannel: 1,
  learned: []
});
const TARGETS = new Set([...FM1_BUTTONS, ...FM1_ENCODERS]);
const MODES = new Set(['abs', 'rel', 'rel64']);
const validId = v => typeof v === 'string';
const safeInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export function platformInfo(ua = '', touchPoints = 0) {
  ua = String(ua || '');
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  const browser = /CriOS/.test(ua) ? 'chrome-ios'
    : /FxiOS/.test(ua) ? 'firefox-ios'
    : /EdgiOS/.test(ua) ? 'edge-ios'
    : ios ? (/Safari\//.test(ua) ? 'safari-ios' : 'ios-other')
    : /Android/.test(ua) ? (/Firefox/.test(ua) ? 'firefox-android' : 'chrome-android')
    : /Edg\//.test(ua) ? 'edge'
    : /Chrome\//.test(ua) ? 'chrome'
    : /Firefox\//.test(ua) ? 'firefox'
    : /Safari\//.test(ua) ? 'safari' : 'other';
  return { os: ios ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop', browser, engine: 'unknown' };
}

function canonicalTarget(value) {
  const name = String(value ?? '').trim();
  return TARGETS.has(name) ? name : null;
}
function validLearned(entry) {
  return entry && ['cc', 'note'].includes(entry.src)
    && safeInt(entry.ch, 1, 16) && safeInt(entry.num, 0, 127)
    && canonicalTarget(entry.name)
    && (entry.mode == null || MODES.has(entry.mode));
}
function statusKind(status) { return status & 0xf0; }

export function decodeFm1Message(data, cfg = DEFAULTS, state = {}) {
  if (!data || data.length < 1) return null;
  const status = Number(data[0]) & 0xff;
  const cmd = statusKind(status), ch = (status & 15) + 1;
  const a = Number(data[1] ?? 0), b = Number(data[2] ?? 0);
  if (data.length < 3 || !safeInt(a, 0, 127) || !safeInt(b, 0, 127)) return null;

  const learned = (cfg.learned || []).find(m =>
    m && validLearned(m) && m.ch === ch
    && m.num === a && m.src === (cmd === 0xb0 ? 'cc' : (cmd === 0x90 || cmd === 0x80) ? 'note' : ''));
  if (learned) {
    if (learned.src === 'note') return { type: 'btn', name: learned.name, on: cmd === 0x90 && b > 0, learned: true };
    if (FM1_BUTTONS.includes(learned.name)) return { type: 'btn', name: learned.name, on: b > 0, learned: true };
    const mode = learned.mode || 'abs';
    const key = 'L' + ch + ':' + a;
    let delta = 0;
    if (mode === 'rel64') delta = b - 64;
    else if (mode === 'rel') delta = b < 64 ? b : b - 128;
    else { delta = state[key] == null ? 0 : b - state[key]; state[key] = b; }
    return { type: 'enc', e: -1, name: learned.name, delta, raw: b, mode, learned: true };
  }

  if (cmd === 0x90 || cmd === 0x80) {
    const on = cmd === 0x90 && b > 0;
    if (cfg.profile === 'remotefm1' && ch === 16) {
      const k = a - 53;
      return k >= 0 && k <= 26 ? { type: 'key', on, note: a, vel: b || 100, k, ch } : null;
    }
    if (cfg.profile === 'remotefm1' && ch === 15) {
      return a < FM1_BUTTONS.length ? { type: 'btn', name: FM1_BUTTONS[a], on, ch } : null;
    }
    return { type: 'note', on, note: a, vel: b || 100, ch };
  }
  if (cmd === 0xb0) {
    if (cfg.profile === 'remotefm1' && ch === 15 && a >= 16 && a <= 22) {
      const e = a - 16, mode = cfg.mode || 'rel64';
      let delta;
      if (mode === 'rel64') delta = b - 64;
      else if (mode === 'rel') delta = b < 64 ? b : b - 128;
      else { const key = 'e' + e; delta = state[key] == null ? 0 : b - state[key]; state[key] = b; }
      return { type: 'enc', e, name: cfg.encoders?.[e] || FM1_ENCODERS[e], delta, raw: b, mode, ch };
    }
    if (cfg.profile === 'remotefm1' && ch === 15 && (a === 7 || a === 39)) {
      state.master = state.master || [0, 0];
      if (a === 7) state.master[0] = b; else state.master[1] = b;
      return { type: 'master', value: (state.master[0] * 128 + state.master[1]) / 16383, ch };
    }
    if (a === 1) return { type: 'modwheel', value: b / 127, ch };
  }
  if (cmd === 0xe0) return { type: 'bend', value: (((b << 7) | a) - 8192) / 8192, ch };
  return { type: 'other', status };
}

export class Fm1MidiAdapter {
  constructor(options = {}) {
    this.navigator = options.navigator || globalThis.navigator;
    try { this.storage = options.storage || globalThis.localStorage; } catch { this.storage = null; }
    this.storageKey = options.storageKey || 'fm1une.fm1link.v1';
    this.onEvent = options.onEvent || (() => {});
    this.onChange = options.onChange || (() => {});
    this.onInputDisconnect = options.onInputDisconnect || (() => {});
    this.onOutputDisconnect = options.onOutputDisconnect || (() => {});
    this.onOutputReconnect = options.onOutputReconnect || (() => {});
    this.access = null;
    this.input = null;
    this.inputHandler = null;
    this.inputs = [];
    this.outputs = [];
    this.decodeState = {};
    this.learnTarget = null;
    this.outputNotes = new Map();
    this.sequence = 0;
    this.outputConnected = false;
    this.cfg = this._load();
  }
  _load() {
    let saved = {};
    try { saved = JSON.parse(this.storage?.getItem(this.storageKey) || '{}') || {}; } catch {}
    const cfg = { ...DEFAULTS, ...saved };
    if (!['stock', 'remotefm1'].includes(cfg.profile)) cfg.profile = 'stock';
    if (!MODES.has(cfg.mode)) cfg.mode = 'rel64';
    if (!MODES.has(cfg.learnMode)) cfg.learnMode = 'abs';
    if (!validId(cfg.inputId)) cfg.inputId = '';
    if (!validId(cfg.outputId)) cfg.outputId = '';
    if (typeof cfg.inputChosen !== 'boolean') cfg.inputChosen = false;
    if (!safeInt(cfg.noteChannel, 1, 16)) cfg.noteChannel = 1;
    if (!safeInt(cfg.keyLedChannel, 1, 16)) cfg.keyLedChannel = 1;
    if (typeof cfg.keyLedMirror !== 'boolean') cfg.keyLedMirror = false;
    cfg.learned = Array.isArray(cfg.learned) ? cfg.learned.filter(validLearned) : [];
    return cfg;
  }
  save() {
    try { this.storage?.setItem(this.storageKey, JSON.stringify(this.cfg)); } catch {}
  }
  async connect() {
    if (!this.navigator?.requestMIDIAccess) {
      const platform = platformInfo(this.navigator?.userAgent, this.navigator?.maxTouchPoints || 0);
      return { ok: false, reason: platform.os === 'ios' ? 'ios' : 'nomidi', platform };
    }
    if (!this.access) {
      try { this.access = await this.navigator.requestMIDIAccess({ sysex: false }); }
      catch (error) { return { ok: false, reason: error?.name === 'NotAllowedError' ? 'denied' : 'error', error }; }
      this.access.onstatechange = () => this.refresh();
    }
    this.refresh();
    return { ok: true, inputs: this.inputs, outputs: this.outputs };
  }
  _isFm1(port) { return /fm-?1|m-?vave/i.test(port?.name || ''); }
  _detachInput() {
    const old = this.input;
    if (old && old.onmidimessage === this.inputHandler) old.onmidimessage = null;
    this.input = null; this.inputHandler = null;
    if (old) this.onInputDisconnect(old.id);
  }
  refresh() {
    if (!this.access) return;
    const wasOutConnected = this.outputConnected;
    this.inputs = [...this.access.inputs.values()];
    this.outputs = [...this.access.outputs.values()];
    if (!this.cfg.inputId && !this.cfg.inputChosen) {
      const candidates = this.inputs.filter(p => this._isFm1(p) && p.state !== 'disconnected');
      if (candidates.length === 1) { this.cfg.inputId = String(candidates[0].id); this.save(); }
    }
    const selected = this.inputs.find(p => String(p.id) === this.cfg.inputId && p.state !== 'disconnected') || null;
    if (this.input !== selected) this._detachInput();
    if (selected && !this.input) {
      this.input = selected;
      this.inputHandler = event => this._handle(event, selected.id);
      selected.onmidimessage = this.inputHandler;
    }
    const selectedOut = this.outputs.find(p => String(p.id) === this.cfg.outputId && p.state !== 'disconnected');
    this.outputConnected = Boolean(selectedOut);
    if (wasOutConnected && !this.outputConnected) {
      this.onOutputDisconnect(this.cfg.outputId);
      for (const [token, route] of this.outputNotes) if (route.portId === this.cfg.outputId) this.outputNotes.delete(token);
    }
    if (!wasOutConnected && this.outputConnected) this.onOutputReconnect(this.cfg.outputId);
    this.onChange();
  }
  selectInput(id) {
    id = String(id ?? '');
    if (id && !this.inputs.some(p => String(p.id) === id && p.state !== 'disconnected')) return false;
    this.cfg.inputId = id; this.cfg.inputChosen = true; this.save(); this.refresh(); return true;
  }
  selectOutput(id) {
    id = String(id ?? '');
    if (id && !this.outputs.some(p => String(p.id) === id && p.state !== 'disconnected')) return false;
    this.cfg.outputId = id; this.outputConnected = Boolean(this._output()); this.save(); this.onChange(); return true;
  }
  setProfile(profile) {
    if (!['stock', 'remotefm1'].includes(profile)) return false;
    this.cfg.profile = profile; this.save(); this.onChange(); return true;
  }
  setMode(mode) {
    if (!MODES.has(mode)) return false;
    this.cfg.mode = mode; this.save(); this.onChange(); return true;
  }
  learn(target) {
    if (target == null) { this.learnTarget = null; this.onChange(); return true; }
    const name = canonicalTarget(target);
    if (!name) return false;
    this.learnTarget = name; this.onChange(); return true;
  }
  clearLearned() { this.cfg.learned = []; this.learnTarget = null; this.save(); this.onChange(); }
  _handle(event, portId) {
    const data = event?.data;
    if (!data || data.length < 3) return;
    if (this.learnTarget) {
      const status = data[0] & 0xf0, ch = (data[0] & 15) + 1;
      const src = status === 0xb0 ? 'cc' : (status === 0x90 && data[2] > 0) ? 'note' : null;
      const target = this.learnTarget;
      if (src) {
        const entry = { src, ch, num: data[1], name: target,
          ...(src === 'cc' ? { mode: this.cfg.profile === 'remotefm1' ? this.cfg.mode : this.cfg.learnMode } : {}) };
        this.cfg.learned = this.cfg.learned.filter(m => !(m.src === src && m.ch === ch && m.num === entry.num) && m.name !== target).concat(entry);
        this.learnTarget = null; this.save(); this.onChange(); return;
      }
    }
    const decoded = decodeFm1Message(data, this.cfg, this.decodeState);
    this.onEvent(decoded, data, portId);
  }
  _output(id = this.cfg.outputId) {
    return this.outputs.find(p => String(p.id) === String(id) && p.state !== 'disconnected') || null;
  }
  sendNoteOn(channel, note, velocity = 100, owner = 'ui') {
    const port = this._output();
    if (!port || !safeInt(channel, 1, 16) || !safeInt(note, 0, 127)) return null;
    try {
      port.send([0x90 | (channel - 1), note, Math.max(1, Math.min(127, velocity))]);
      const token = owner + ':' + (++this.sequence);
      this.outputNotes.set(token, { portId: String(port.id), channel, note });
      return token;
    } catch { return null; }
  }
  sendNoteOff(token) {
    const route = this.outputNotes.get(token);
    if (!route) return false;
    this.outputNotes.delete(token);
    const port = this._output(route.portId);
    if (!port) return false;
    try { port.send([0x80 | (route.channel - 1), route.note, 0]); return true; } catch { return false; }
  }
  sendCC(channel, number, value) {
    const port = this._output();
    if (!port || !safeInt(channel, 1, 16) || !safeInt(number, 0, 127)) return false;
    try { port.send([0xb0 | (channel - 1), number, Math.max(0, Math.min(127, Math.round(value)))]); return true; }
    catch { return false; }
  }
  sendKeyLed(index, on, outputId = this.cfg.outputId) {
    if (this.cfg.profile !== 'stock' || !safeInt(index, 0, 26)) return false;
    const port = this._output(outputId);
    if (!port) return false;
    try { port.send([0x90 | (this.cfg.keyLedChannel - 1), index, on ? 127 : 0]); return true; }
    catch { return false; }
  }
  allNotesOff(channel = this.cfg.noteChannel) {
    const port = this._output();
    if (!port || !safeInt(channel, 1, 16)) return false;
    try { port.send([0xb0 | (channel - 1), 123, 0]); return true; } catch { return false; }
  }
  disconnect() {
    this._detachInput();
    if (this.access) this.access.onstatechange = null;
    this.access = null; this.inputs = []; this.outputs = [];
    this.outputNotes.clear();
    this.onChange();
  }
}
