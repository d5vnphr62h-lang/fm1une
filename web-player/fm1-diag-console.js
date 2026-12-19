
export function inspectHardwareCapabilities({ secureContext = false, midi = false, usb = false, bluetooth = false } = {}) {
  return {
    secureContext: Boolean(secureContext),
    webMidiAvailable: Boolean(midi),
    webUsbAvailable: Boolean(usb),
    webBluetoothAvailable: Boolean(bluetooth)
  };
}


export function summarizeAudioDevices(devices = []) {
  const inputs = [];
  const outputs = [];
  for (const device of devices) {
    if (device?.kind === 'audioinput') inputs.push(device.label || 'INPUT ' + (inputs.length + 1));
    if (device?.kind === 'audiooutput') outputs.push(device.label || 'OUTPUT ' + (outputs.length + 1));
  }
  return { inputs, outputs };
}

export function buildAudioInputConstraints(deviceId = null) {
  return {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {})
    }
  };
}

export function summarizeMidiMessage(data) {
  if (!data || typeof data.length !== 'number' || data.length < 1) return null;
  const bytes = Array.from(data).slice(0, 3).map((value) => Number(value) & 0xFF);
  const status = bytes[0];
  const command = status & 0xF0;
  let type = 'other';
  if (command === 0x80) type = 'note-off';
  else if (command === 0x90) type = bytes[2] === 0 ? 'note-off' : 'note-on';
  else if (command === 0xB0) type = 'cc';
  else if (command === 0xE0) type = 'pitch-bend';
  else if (command === 0xC0) type = 'program-change';
  else if (command === 0xD0) type = 'channel-pressure';
  else if (command === 0xA0) type = 'poly-aftertouch';
  return {
    type,
    status,
    channel: status < 0xF0 ? (status & 0x0F) + 1 : null,
    data1: bytes[1] ?? null,
    data2: bytes[2] ?? null
  };
}

const DEFAULT_PRESET_BANKS = [
  { id: 'X01-X08', slots: ['X01','X02','X03','X04','X05','X06','X07','X08'] },
  { id: 'H01-H06', slots: ['H01','H02','H03','H04','H05','H06'] }
];

export function validatePresetBank(data, expectedSlots = [], expectedBankId = null) {
  const presets = Array.isArray(data?.presets) ? data.presets : [];
  const ids = presets.map((preset) => preset?.slot_id);
  const unique = new Set(ids);
  const slotsMatch = expectedSlots.length === 0 ||
    (ids.length === expectedSlots.length && expectedSlots.every((slot) => unique.has(slot)));
  const entriesValid = presets.every((preset) => {
    const params = preset?.params;
    return preset && typeof preset === 'object' &&
      preset.read_only === true &&
      typeof preset.name === 'string' && preset.name.length > 0 &&
      ['shared_c11', 'web_host'].includes(preset.profile_scope) &&
      params && typeof params === 'object' &&
      Number.isFinite(params['input.gain']) &&
      Number.isFinite(params['input.gate.threshold_db']) &&
      typeof params['pitch.enabled'] === 'boolean' &&
      Number.isFinite(params['pitch.retune_ms']) &&
      Number.isFinite(params['pitch.flex']) &&
      Number.isFinite(params['pitch.humanize']) &&
      Number.isFinite(params['eq.hp_hz']) &&
      Number.isFinite(params['dynamics.comp.ratio']) &&
      Number.isFinite(params['deesser.amount']) &&
      Number.isFinite(params['character.drive']) &&
      Number.isFinite(params['fx.mix']) &&
      Number.isFinite(params['output.gain']);
  });
  return {
    valid: data?.contract_version === 1 &&
      typeof data?.schema_version === 'string' &&
      (!expectedBankId || data?.bank_id === expectedBankId) &&
      (expectedSlots.length === 0 ? presets.length > 0 : presets.length === expectedSlots.length) &&
      slotsMatch && unique.size === ids.length && entriesValid,
    count: presets.length,
    ids,
    slotsMatch,
    entriesValid
  };
}

export function inspectWorkletResponse({ ok, contentType = '', body = '' }) {
  const looksHtml = /^\s*(?:<!doctype\s+html|<html|<head|<body)/i.test(body);
  const hasRegistration = /registerProcessor\s*\(/.test(body);
  const javascriptMime = /^(?:text|application)\/(?:java|ecma)script(?:\s*;|$)/i.test(contentType.trim());
  return {
    valid: Boolean(ok && javascriptMime && !looksHtml && hasRegistration),
    looksHtml,
    hasRegistration,
    javascriptMime
  };
}

export class Fm1DiagnosticConsole {
  constructor({
    controller = null,
    workletUrl = './worklet/fm1-media-processor.js',
    presetUrls = [],
    presetBanks = DEFAULT_PRESET_BANKS,
    container = document.body
  } = {}) {
    this.controller = controller;
    this.workletUrl = workletUrl;
    this.presetUrls = presetUrls;
    this.presetBanks = presetBanks;
    this.container = container;
    this.logs = [];
    this.root = null;
    this.panelEl = null;
    this.toggleEl = null;
    this.logEl = null;
    this.fileInput = null;
    this.testCtx = null;
    this.workletModuleLoaded = false;
    this.activeSources = new Set();
    this.activeStreams = new Set();
    this.monitorActive = false;
    this.monitorTimer = null;
    this.monitorCounts = null;
    this.monitorSamples = [];
  }

  mount() {
    if (this.root) return this.root;

    const root = document.createElement('div');
    root.id = 'fm1-diag-root';

    const toggle = document.createElement('button');
    toggle.id = 'fm1-diag-toggle';
    toggle.type = 'button';
    toggle.textContent = 'DIAG';
    toggle.setAttribute('aria-controls', 'fm1-diag-console');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => this.expand());

    const el = document.createElement('section');
    el.id = 'fm1-diag-console';
    el.hidden = true;
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'FM1UNE diagnostics');

    const bar = document.createElement('div');
    bar.id = 'fm1-diag-console-bar';

    const addBtn = (label, fn) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => this._runSafe(label, fn));
      bar.appendChild(button);
    };

    addBtn('Run All', () => this.runAll());
    addBtn('Hardware / API', () => this.checkHardware());
    addBtn('Audio devices', () => this.checkAudioDevices());
    addBtn('Connect MIDI', () => this.connectMidi());
    addBtn('Listen 10s', () => this.startMidiMonitor());
    addBtn('Stop MIDI', () => this.stopMidiMonitor('manual'));
    addBtn('Context / Route', () => this.checkEnv());
    addBtn('Worklet / MIME', () => this.checkWorklet());
    addBtn('Presets', () => this.checkPresets());
    addBtn('440 Hz Tone', () => this.testTone());
    addBtn('Input RMS', () => this.testMic());
    addBtn('Copy Log', () => this.copyLog());
    addBtn('Hide', () => this.collapse());

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'audio/*';
    this.fileInput.setAttribute('aria-label', 'Choose audio file for decode test');
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) this._runSafe('File Decode', () => this.testFileDecode(file));
    });
    bar.appendChild(this.fileInput);

    this.logEl = document.createElement('pre');
    this.logEl.id = 'fm1-diag-console-log';
    this.logEl.setAttribute('aria-live', 'polite');

    el.append(bar, this.logEl);
    root.append(toggle, el);
    this.container.appendChild(root);

    this.root = root;
    this.panelEl = el;
    this.toggleEl = toggle;
    this._render();
    return root;
  }

  expand() {
    if (!this.root || !this.panelEl) return;
    this.panelEl.hidden = false;
    this.root.classList.add('open');
    document.documentElement.classList.add('fm1-diag-open');
    this.toggleEl?.setAttribute('aria-expanded', 'true');
    window.dispatchEvent(new Event('resize'));
  }

  collapse() {
    if (!this.root || !this.panelEl) return;
    this.panelEl.hidden = true;
    this.root.classList.remove('open');
    document.documentElement.classList.remove('fm1-diag-open');
    this.toggleEl?.setAttribute('aria-expanded', 'false');
    window.dispatchEvent(new Event('resize'));
  }

  log(tag, ok, message) {
    const ts = new Date().toISOString().slice(11, 23);
    this.logs.push(`${ts} [${ok ? 'OK' : 'ERR'}] ${tag}: ${message}`);
    if (this.logs.length > 120) this.logs.shift();
    this._render();
  }

  _render() {
    if (!this.logEl) return;
    this.logEl.textContent = this.logs.join('\n') || 'Klaar voor diagnose.';
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  async _runSafe(tag, fn) {
    try {
      await fn();
    } catch (error) {
      this.log(tag, false, `${error?.name || 'Error'}: ${error?.message || String(error)}`);
    }
  }

  async _ensureTestCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('Geen AudioContext beschikbaar');
    if (!this.testCtx || this.testCtx.state === 'closed') {
      this.testCtx = new Ctx({ latencyHint: 'interactive' });
    }
    if (this.testCtx.state === 'suspended') await this.testCtx.resume();
    if (this.testCtx.state !== 'running') throw new Error(`AudioContext niet actief: ${this.testCtx.state}`);
    return this.testCtx;
  }

  checkEnv() {
    const snapshot = this.controller?.getSnapshot?.() ?? null;
    const sessionType = navigator.audioSession?.type ?? 'n/a';
    const secure = Boolean(window.isSecureContext);
    const route = `session=${sessionType} baseLatency=${snapshot?.baseLatency ?? this.testCtx?.baseLatency ?? 'n/a'} outputLatency=${snapshot?.outputLatency ?? this.testCtx?.outputLatency ?? 'n/a'} routeSelection=${snapshot?.outputRoute ?? 'browser/system'}`;
    this.log('ENV', secure, `secure=${secure} ${route}`);
    if (snapshot) {
      this.log('LIVE_APP', true,
        `running=${Boolean(snapshot.running)} ctx=${snapshot.audioContextState || 'none'} sr=${snapshot.sampleRate || '-'} worklet=${Boolean(snapshot.workletConnected)} source=${snapshot.sourceMode || '-'} monitor=${snapshot.monitorEnabled ?? '-'} bypass=${snapshot.bypass ?? '-'} rms=${Number(snapshot.rms || 0).toFixed(5)}`);
    } else {
      this.log('LIVE_APP', false, 'Geen live-app snapshot gekoppeld');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.log('MEDIA_DEVICES', false, 'getUserMedia niet beschikbaar');
    } else {
      this.log('MEDIA_DEVICES', true, 'getUserMedia beschikbaar; toestemming wordt pas bij Mic RMS gevraagd');
    }
  }

  checkHardwareCapabilities() {
    const caps = inspectHardwareCapabilities({
      secureContext: Boolean(window.isSecureContext),
      midi: typeof navigator.requestMIDIAccess === 'function',
      usb: Boolean(navigator.usb),
      bluetooth: Boolean(navigator.bluetooth)
    });
    this.log('WEB_MIDI', caps.webMidiAvailable,
      caps.webMidiAvailable ? 'API beschikbaar; dit bewijst nog geen verbonden MIDI-apparaat' : 'API niet beschikbaar in deze browser; iOS-browsers op WebKit bieden geen Web MIDI');
    this.log('WEBUSB', caps.webUsbAvailable,
      caps.webUsbAvailable ? 'WebUSB API beschikbaar; USB-MIDI compatibiliteit is hiermee niet aangetoond' : 'WebUSB API niet beschikbaar');
    this.log('WEB_BLUETOOTH', caps.webBluetoothAvailable,
      caps.webBluetoothAvailable ? 'Web Bluetooth API beschikbaar; BLE-MIDI service/compatibiliteit niet aangetoond' : 'Web Bluetooth API niet beschikbaar');
    this.log('SECURE_CONTEXT', caps.secureContext, caps.secureContext ? 'HTTPS/secure context actief' : 'Geen secure context');
    return caps;
  }

  async checkAudioDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      this.log('AUDIO_DEVICES', false, 'enumerateDevices niet beschikbaar');
      return null;
    }
    await this.controller?.refreshAudioDevices?.();
    const devices = await navigator.mediaDevices.enumerateDevices();
    const summary = summarizeAudioDevices(devices);
    const selected = this.controller?.getSnapshot?.()?.inputDeviceLabel || 'SYSTEM DEFAULT';
    const found = summary.inputs.length > 0;
    this.log('AUDIO_DEVICES', found,
      'IN=' + summary.inputs.length + ' [' + (summary.inputs.join('; ') || 'none') +
      '] OUT=' + summary.outputs.length + ' [' + (summary.outputs.join('; ') || 'none') +
      '] selected=' + selected);
    return summary;
  }

  checkMidiPorts(snapshot = this.controller?.getMidiSnapshot?.()) {
    if (!snapshot?.supported) {
      this.log('MIDI_PORTS', false, 'Web MIDI ontbreekt; browser kan geen MIDI-poorten enumereren');
      return snapshot || null;
    }
    const inputs = Array.isArray(snapshot.inputs) ? snapshot.inputs : [];
    const outputs = Array.isArray(snapshot.outputs) ? snapshot.outputs : [];
    if (snapshot.state === 'error') {
      this.log('MIDI_PORTS', false, 'MIDI-verbinding mislukt: ' + (snapshot.error || 'onbekende fout'));
      return snapshot;
    }
    const portText = (ports) => ports.map((port) =>
      [port.name || 'Unnamed port', port.state || 'state?', port.connection || 'connection?'].join(' / ')
    ).join('; ') || 'none';
    const found = inputs.length + outputs.length > 0;
    this.log('MIDI_PORTS', found,
      'session=' + (snapshot.state || 'unknown') + ' IN=' + inputs.length + ' [' + portText(inputs) +
      '] OUT=' + outputs.length + ' [' + portText(outputs) + ']');
    return snapshot;
  }

  checkHardware() {
    this.checkHardwareCapabilities();
    return this.checkMidiPorts();
  }

  async connectMidi() {
    const caps = this.checkHardwareCapabilities();
    if (!caps.webMidiAvailable) return null;
    if (typeof this.controller?.connectMidi !== 'function') {
      this.log('MIDI_CONNECT', false, 'Bestaande app-MIDI-verbinding niet beschikbaar');
      return null;
    }
    const snapshot = await this.controller.connectMidi();
    this.checkMidiPorts(snapshot);
    if (snapshot?.state === 'error') {
      this.log('MIDI_CONNECT', false, 'Verbinding geweigerd of mislukt: ' + (snapshot.error || 'onbekende fout'));
    } else if (snapshot?.supported) {
      this.log('MIDI_CONNECT', true, 'Bestaande app-MIDI-sessie gecontroleerd; er is geen tweede MIDI-sessie geopend');
    }
    return snapshot;
  }

  startMidiMonitor(durationMs = 10000) {
    if (this.monitorActive) {
      this.log('MIDI_MONITOR', false, 'Monitor is al actief');
      return false;
    }
    const snapshot = this.controller?.getMidiSnapshot?.();
    if (!snapshot?.supported) {
      this.log('MIDI_MONITOR', false, 'Niet gestart: Web MIDI is niet beschikbaar');
      return false;
    }
    const inputs = Array.isArray(snapshot.inputs) ? snapshot.inputs : [];
    if (inputs.length === 0) {
      this.log('MIDI_MONITOR', false, 'Niet gestart: geen MIDI-ingangen beschikbaar; verbind eerst de FM-1');
      return false;
    }
    const duration = Number.isFinite(durationMs) ? Math.max(1, Math.min(60000, Math.round(durationMs))) : 10000;
    this.monitorCounts = { total: 0, noteOn: 0, noteOff: 0, cc: 0, pitchBend: 0, other: 0 };
    this.monitorSamples = [];
    this.monitorActive = true;
    this.monitorTimer = setTimeout(() => this.stopMidiMonitor('timeout'), duration);
    this.log('MIDI_MONITOR', true, 'Luistert ' + duration + ' ms op ' + inputs.length + ' MIDI-ingang(en); er wordt niets verzonden');
    return true;
  }

  observeMidiMessage(event) {
    if (!this.monitorActive) return false;
    const message = summarizeMidiMessage(event?.data);
    if (!message) return false;
    const counter = message.type === 'note-on' ? 'noteOn' :
      message.type === 'note-off' ? 'noteOff' :
      message.type === 'cc' ? 'cc' :
      message.type === 'pitch-bend' ? 'pitchBend' : 'other';
    this.monitorCounts.total += 1;
    this.monitorCounts[counter] += 1;
    if (this.monitorSamples.length < 12) {
      this.monitorSamples.push({
        port: String(event?.target?.name || 'MIDI input').slice(0, 48),
        ...message
      });
    }
    return true;
  }

  stopMidiMonitor(reason = 'manual') {
    if (!this.monitorActive) return false;
    if (this.monitorTimer !== null) clearTimeout(this.monitorTimer);
    this.monitorTimer = null;
    this.monitorActive = false;
    const counts = this.monitorCounts || { total: 0, noteOn: 0, noteOff: 0, cc: 0, pitchBend: 0, other: 0 };
    this.log('MIDI_MONITOR', counts.total > 0,
      counts.total + ' events (' + reason + '): NoteOn=' + counts.noteOn +
      ' NoteOff=' + counts.noteOff + ' CC=' + counts.cc +
      ' PitchBend=' + counts.pitchBend + ' Other=' + counts.other);
    for (const sample of this.monitorSamples) {
      this.log('MIDI_EVENT', true,
        sample.port + ' ch=' + (sample.channel ?? '-') + ' ' + sample.type +
        ' d1=' + (sample.data1 ?? '-') + ' d2=' + (sample.data2 ?? '-'));
    }
    return true;
  }

  async checkWorklet() {
    const ctx = await this._ensureTestCtx();
    if (!this.workletUrl) {
      this.log('WORKLET', false, 'Geen workletUrl opgegeven');
      return;
    }
    const url = new URL(this.workletUrl, window.location.href).toString();
    const response = await fetch(url, { cache: 'no-store' });
    const contentType = response.headers.get('content-type') || 'missing';
    const body = await response.text();
    const inspection = inspectWorkletResponse({ ok: response.ok, contentType, body });
    this.log('MIME', inspection.valid,
      `status=${response.status} ct=${contentType} registerProcessor=${inspection.hasRegistration} html=${inspection.looksHtml} url=${url}`);
    if (!response.ok) return;
    if (!ctx.audioWorklet) {
      this.log('ADD_MODULE', false, 'ctx.audioWorklet ontbreekt');
      return;
    }
    if (!this.workletModuleLoaded) {
      await ctx.audioWorklet.addModule(url);
      this.workletModuleLoaded = true;
    }
    this.log('ADD_MODULE', true, 'addModule geslaagd op geïsoleerde diagnostische context');
  }

  async checkPresets() {
    if (this.presetUrls.length === 0) {
      this.log('PRESET', false, 'Geen preset-JSON URLs geconfigureerd');
      return;
    }
    for (let index = 0; index < this.presetUrls.length; index += 1) {
      const rawUrl = this.presetUrls[index];
      const bank = this.presetBanks[index] || { id: 'unknown', slots: [] };
      const url = new URL(rawUrl, window.location.href).toString();
      try {
        const response = await fetch(url, { cache: 'no-store' });
        const contentType = response.headers.get('content-type') || 'missing';
        if (!response.ok) {
          this.log('PRESET', false, `${bank.id} status=${response.status} ct=${contentType} url=${url}`);
          continue;
        }
        const data = await response.json();
        const result = validatePresetBank(data, bank.slots, bank.id);
        this.log('PRESET', result.valid,
          `${bank.id} status=${response.status} ct=${contentType} count=${result.count} slots=${result.slotsMatch} entries=${result.entriesValid} ids=${result.ids.join(',')}`);
      } catch (error) {
        this.log('PRESET', false, `${bank.id} ${error?.name || 'Error'}: ${error?.message || String(error)}`);
      }
    }
  }

  async testTone() {
    const ctx = await this._ensureTestCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.frequency.value = 440;
    gain.gain.value = 0.035;
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.onended = () => {
      try { oscillator.disconnect(); gain.disconnect(); } catch {}
      this.activeSources.delete(oscillator);
    };
    this.activeSources.add(oscillator);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.35);
    this.log('TONE', true, `440 Hz / 350 ms aangevraagd (state=${ctx.state}, sr=${ctx.sampleRate}); controleer hoorbaarheid via de gekozen iOS-uitgang`);
  }

  async testFileDecode(file) {
    const ctx = await this._ensureTestCtx();
    const audioBuffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = audioBuffer;
    gain.gain.value = 0.2;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => {
      try { source.disconnect(); gain.disconnect(); } catch {}
      this.activeSources.delete(source);
    };
    this.activeSources.add(source);
    source.start();
    source.stop(ctx.currentTime + Math.min(1.2, Math.max(0.1, audioBuffer.duration)));
    this.log('FILE', true, `${file.name} ch=${audioBuffer.numberOfChannels} dur=${audioBuffer.duration.toFixed(2)}s sr=${audioBuffer.sampleRate}`);
  }

  async testMic() {
    const ctx = await this._ensureTestCtx();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia niet beschikbaar');
    let stream;
    const appSnapshot = this.controller?.getSnapshot?.() ?? null;
    const selectedDeviceId = appSnapshot?.inputDeviceId || null;
    const selectedDeviceLabel = appSnapshot?.inputDeviceLabel || 'SYSTEM DEFAULT';
    let mode = selectedDeviceId ? 'selected' : 'strict';
    try {
      stream = await navigator.mediaDevices.getUserMedia(buildAudioInputConstraints(selectedDeviceId));
    } catch (error) {
      if (selectedDeviceId) {
        const selectedError = new Error('Selected audio input "' + selectedDeviceLabel + '" could not be opened: ' + (error?.message || error?.name || 'unknown error'));
        selectedError.name = error?.name || 'NotFoundError';
        throw selectedError;
      }
      if (!['OverconstrainedError', 'ConstraintNotSatisfiedError', 'TypeError'].includes(error?.name)) throw error;
      mode = 'fallback';
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    this.activeStreams.add(stream);
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      analyser.getFloatTimeDomainData(samples);
      let sumSquares = 0;
      let peak = 0;
      for (const sample of samples) {
        sumSquares += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
      }
      const rms = Math.sqrt(sumSquares / samples.length);
      this.log('INPUT_RMS', rms > 1e-5, `mode=${mode} device=${selectedDeviceLabel} rms=${rms.toFixed(6)} peak=${peak.toFixed(5)} tracks=${stream.getAudioTracks().length} ctx=${ctx.state}`);
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      this.activeStreams.delete(stream);
      try { source.disconnect(); analyser.disconnect(); } catch {}
    }
  }

  async copyLog() {
    const text = this.logs.join('\n');
    if (!text) {
      this.log('CLIPBOARD', false, 'Geen logregels om te kopiëren');
      return;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      this.log('CLIPBOARD', true, `${this.logs.length} regels gekopieerd`);
      return;
    }
    this.log('CLIPBOARD', false, 'Clipboard API niet beschikbaar; selecteer de logtekst handmatig');
  }

  async runAll() {
    // Unlock/resume synchronously from the Run All click before any network await.
    try {
      await this._ensureTestCtx();
    } catch (error) {
      this.log('AUDIO_CONTEXT', false, `${error?.name || 'Error'}: ${error?.message || String(error)}`);
    }
    this.checkEnv();
    this.checkHardware();
    await this._runSafe('Audio devices', () => this.checkAudioDevices());
    await this._runSafe('Worklet/MIME', () => this.checkWorklet());
    await this._runSafe('Presets', () => this.checkPresets());
    await this._runSafe('Tone', () => this.testTone());
    await this._runSafe('Input RMS', () => this.testMic());
  }

  async unmount() {
    this.stopMidiMonitor('unmount');
    for (const source of this.activeSources) {
      try { source.stop(); } catch {}
      try { source.disconnect(); } catch {}
    }
    this.activeSources.clear();
    for (const stream of this.activeStreams) stream.getTracks().forEach((track) => track.stop());
    this.activeStreams.clear();
    if (this.testCtx && this.testCtx.state !== 'closed') await this.testCtx.close().catch(() => {});
    this.testCtx = null;
    this.root?.remove();
    document.documentElement.classList.remove('fm1-diag-open');
    window.dispatchEvent(new Event('resize'));
    this.root = null;
    this.panelEl = null;
    this.toggleEl = null;
    this.logEl = null;
    this.fileInput = null;
  }
}
