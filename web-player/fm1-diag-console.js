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
    this.logEl = null;
    this.fileInput = null;
    this.testCtx = null;
    this.workletModuleLoaded = false;
    this.activeSources = new Set();
    this.activeStreams = new Set();
    this.startOpen = false;
  }

  mount() {
    if (this.root) return this.root;
    const el = document.createElement('section');
    el.id = 'fm1-diag-console';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'FM1UNE diagnostics');
    el.style.cssText = [
      'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;',
      'background:#0e1116;color:#e6edf3;border:1px solid #30363d;border-radius:10px;',
      'padding:10px;font:12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;',
      'max-height:34vh;display:flex;flex-direction:column;gap:8px;',
      'padding-bottom:max(10px,env(safe-area-inset-bottom));'
    ].join('');

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;';

    const addBtn = (label, fn) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.style.cssText = 'padding:6px 8px;border-radius:6px;border:1px solid #484f58;background:#1f242c;color:#fff;';
      button.addEventListener('click', () => this._runSafe(label, fn));
      bar.appendChild(button);
    };

    addBtn('Run All', () => this.runAll());
    addBtn('Context / Route', () => this.checkEnv());
    addBtn('Worklet / MIME', () => this.checkWorklet());
    addBtn('Presets', () => this.checkPresets());
    addBtn('440 Hz Tone', () => this.testTone());
    addBtn('Mic RMS', () => this.testMic());
    addBtn('Copy Log', () => this.copyLog());
    addBtn('Prepare GitHub report', () => this.prepareGitHubReport());
    addBtn('Hide', () => this.hide());

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'audio/*';
    this.fileInput.setAttribute('aria-label', 'Choose audio file for decode test');
    this.fileInput.style.cssText = 'max-width:170px;font-size:11px;color:#e6edf3;';
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) this._runSafe('File Decode', () => this.testFileDecode(file));
    });
    bar.appendChild(this.fileInput);

    this.logEl = document.createElement('pre');
    this.logEl.setAttribute('aria-live', 'polite');
    this.logEl.style.cssText = 'margin:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#07090c;padding:8px;border-radius:6px;flex:1;min-height:90px;';

    el.append(bar, this.logEl);
    this.container.appendChild(el);
    this.root = el;
    this.root.hidden = !this.startOpen;
    this.root.style.display = this.startOpen ? 'flex' : 'none';
    this._render();
    return el;
  }

  log(tag, ok, message) {
    const ts = new Date().toISOString().slice(11, 23);
    const safeTag = String(tag).replace(/[^A-Z0-9 _.-]/gi, '').slice(0, 32);
    const safeMessage = String(message).replace(/(Bearer|token|password|authorization)\s*[:=]\s*\S+/gi, '$1=[redacted]').replace(/https?:\/\/[^\s?]+\?[^\s]+/gi, '[URL with query redacted]').slice(0, 500);
    this.logs.push(`${ts} [${ok ? 'OK' : 'ERR'}] ${safeTag}: ${safeMessage}`);
    if (this.logs.length > 120) this.logs.shift();
    this._render();
  }

  event(tag, ok = true, detail = '') { this.log(tag, ok, detail); }

  show() { if (!this.root) this.mount(); this.root.hidden = false; this.root.style.display = 'flex'; }
  hide() { if (this.root) { this.root.hidden = true; this.root.style.display = 'none'; } }
  toggle() { if (!this.root) this.mount(); if (this.root.hidden) this.show(); else this.hide(); }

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
    const route = `session=${sessionType} baseLatency=${snapshot?.baseLatency ?? 'n/a'} outputLatency=${snapshot?.outputLatency ?? 'n/a'} routeSelection=${snapshot?.outputRoute ?? 'browser/system'}`;
    this.log('ENV', secure, `secure=${secure} ${route}`);
    if (snapshot) {
      this.log('LIVE_APP', true,
        `running=${Boolean(snapshot.running)} ctx=${snapshot.audioContextState || 'none'} sr=${snapshot.sampleRate || '-'} worklet=${Boolean(snapshot.workletConnected)} dsp=${snapshot.dspMode || 'unknown'} source=${snapshot.sourceMode || '-'} monitor=${snapshot.monitorEnabled ?? '-'} output=${snapshot.outputConnected ?? '-'} f0=${snapshot.f0Hz || 0} target=${snapshot.pitchTargetMidi ?? '-'} confidence=${Number(snapshot.pitchConfidence || 0).toFixed(2)} ratio=${Number(snapshot.correctionRatio || 1).toFixed(4)} rms=${Number(snapshot.rms || 0).toFixed(5)}`);
    } else {
      this.log('LIVE_APP', false, 'Geen live-app snapshot gekoppeld');
    }
    const inputTrack = snapshot?.inputTrack;
    if (inputTrack?.available) {
      this.log('INPUT_TRACK', true,
        `sampleRate=${inputTrack.sampleRate ?? 'n/a'} channelCount=${inputTrack.channelCount ?? 'n/a'} deviceIdAvailable=${Boolean(inputTrack.deviceIdAvailable)} groupIdAvailable=${Boolean(inputTrack.groupIdAvailable)} echoCancellation=${inputTrack.echoCancellation ?? 'n/a'} noiseSuppression=${inputTrack.noiseSuppression ?? 'n/a'} autoGainControl=${inputTrack.autoGainControl ?? 'n/a'}`);
    } else {
      this.log('INPUT_TRACK', false, 'Geen actieve microfoontrack-instellingen beschikbaar');
    }
    const liveSessionType = snapshot?.audioSessionType || sessionType;
    this.log('AUDIO_SESSION', liveSessionType !== 'unavailable' && liveSessionType !== 'n/a',
      `type=${liveSessionType}`);
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      this.log('MIC_CAPSULE', true, 'LIMITATION: Web APIs identificeren niet welke fysieke iPhone-microfooncapsule actief is; vergelijk meetwaarden per route.');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.log('MEDIA_DEVICES', false, 'getUserMedia niet beschikbaar');
    } else {
      this.log('MEDIA_DEVICES', true, 'getUserMedia beschikbaar; toestemming wordt pas bij Mic RMS gevraagd');
    }
  }

  async checkWorklet() {
    const ctx = this.controller?.getAudioContext?.() || await this._ensureTestCtx();
    if (!ctx.audioWorklet) { this.log('ADD_MODULE', false, 'AudioWorklet ontbreekt in de actieve browsercontext'); return; }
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
    this.log('ADD_MODULE', true, `addModule geslaagd op ${this.controller?.getAudioContext?.() === ctx ? 'actieve WebPlayer-context' : 'diagnostische context'}`);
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
    const ctx = this.controller?.getAudioContext?.() || await this._ensureTestCtx();
    if (ctx.state === 'suspended') await ctx.resume();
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
    this.log('TONE', true, `440 Hz / 350 ms naar AudioContext.destination gestuurd (state=${ctx.state}, sr=${ctx.sampleRate}); systeem/OS bepaalt de fysieke uitgang`);
  }

  async testFileDecode(file) {
    const ctx = this.controller?.getAudioContext?.() || await this._ensureTestCtx();
    if (ctx.state === 'suspended') await ctx.resume();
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
    this.log('FILE', true, `selected audio file decoded; ch=${audioBuffer.numberOfChannels} dur=${audioBuffer.duration.toFixed(2)}s sr=${audioBuffer.sampleRate}; filename omitted`);
  }

  async testMic() {
    const live = this.controller?.getSnapshot?.();
    if (live?.running) {
      this.log('MIC_LIVE', Number(live.rms || 0) > 1e-5, `bestaande WebPlayer-input rms=${Number(live.rms || 0).toFixed(6)} peak=${Number(live.peak || 0).toFixed(5)} f0=${live.f0Hz || 0}Hz; geen tweede microfoonsessie gestart`);
      return;
    }
    const ctx = await this._ensureTestCtx();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia niet beschikbaar');
    let stream;
    let mode = 'strict';
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
      });
    } catch (error) {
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
      this.log('MIC', rms > 1e-5, `mode=${mode} rms=${rms.toFixed(6)} peak=${peak.toFixed(5)} tracks=${stream.getAudioTracks().length} ctx=${ctx.state}`);
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      this.activeStreams.delete(stream);
      try { source.disconnect(); analyser.disconnect(); } catch {}
    }
  }

  async prepareGitHubReport() {
    const snapshot = this.controller?.getSnapshot?.() ?? {};
    const report = [
      'FM1UNE WebPlayer diagnostic report (user-reviewed; no audio data)',
      `Platform: ${snapshot.platform || 'unknown'}; secure=${Boolean(window.isSecureContext)} audioContext=${Boolean(snapshot.hasAudioContext)} worklet=${Boolean(snapshot.hasAudioWorklet)} getUserMedia=${Boolean(snapshot.hasGetUserMedia)} webMIDI=${Boolean(snapshot.hasWebMidi)}`,
      `Audio: running=${Boolean(snapshot.running)} context=${snapshot.audioContextState || 'none'} sampleRate=${snapshot.sampleRate || 'n/a'} worklet=${Boolean(snapshot.workletConnected)} dsp=${snapshot.dspMode || 'unknown'} monitor=${Boolean(snapshot.monitorEnabled)} output=${Boolean(snapshot.outputConnected)}`,
      `Pitch: f0=${snapshot.f0Hz || 0} target=${snapshot.pitchTargetMidi ?? 'n/a'} confidence=${Number(snapshot.pitchConfidence || 0).toFixed(2)} ratio=${Number(snapshot.correctionRatio || 1).toFixed(4)}`,
      `MIDI: api=${Boolean(snapshot.hasWebMidi)} input=${Boolean(snapshot.midiInputConnected)} output=${Boolean(snapshot.midiOutputConnected)} inPorts=${snapshot.midiInputCount ?? 'n/a'} outPorts=${snapshot.midiOutputCount ?? 'n/a'}`,
      '', 'Event log:', this.logs.slice(-40).join('\n')
    ].join('\n').slice(0, 4500);
    const url = 'https://github.com/d5vnphr62h-lang/fm1une/issues/new?' + new URLSearchParams({title:'WebPlayer diagnostic report',body:report}).toString();
    this.log('GITHUB_DRAFT', true, 'Opent een vooraf ingevuld issue; controleer en verstuur pas op GitHub. Alleen technische status en maximaal 40 logregels; geen audio of bestanden.');
    window.open(url, '_blank', 'noopener,noreferrer');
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
      const activeContext = this.controller?.getAudioContext?.();
      if (activeContext) {
        if (activeContext.state === 'suspended') await activeContext.resume();
        if (activeContext.state !== 'running') throw new Error(`Actieve WebPlayer AudioContext niet actief: ${activeContext.state}`);
      } else {
        await this._ensureTestCtx();
      }
    } catch (error) {
      this.log('AUDIO_CONTEXT', false, `${error?.name || 'Error'}: ${error?.message || String(error)}`);
    }
    this.checkEnv();
    await this._runSafe('Worklet/MIME', () => this.checkWorklet());
    await this._runSafe('Presets', () => this.checkPresets());
    await this._runSafe('Tone', () => this.testTone());
    if (this.controller?.getSnapshot?.()?.running) {
      await this._runSafe('Live Mic RMS', () => this.testMic());
    } else {
      this.log('MIC_TEST_SKIPPED', true, 'geen actieve WebPlayer-input; gebruik de afzonderlijke Mic RMS-knop om bewust een microfoontest te starten');
    }
  }

  async unmount() {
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
    this.root = null;
    this.logEl = null;
    this.fileInput = null;
  }
}
