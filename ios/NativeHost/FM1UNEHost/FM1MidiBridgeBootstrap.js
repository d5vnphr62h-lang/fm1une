(() => {
  'use strict';
  if (location.origin !== 'https://d5vnphr62h-lang.github.io' || !location.pathname.startsWith('/fm1une/')) return;
  if (window.fm1MidiBridge?.version === 1) return;

  const handler = window.webkit?.messageHandlers?.fm1Midi;
  if (!handler || typeof handler.postMessage !== 'function') return;

  let messageHandler = null;
  let stateChangeHandler = null;
  const post = (type, fields = {}) => handler.postMessage({ type, ...fields });

  window.__fm1MidiNativeDispatch = (payload, kind) => {
    if (!payload || typeof payload !== 'object') return;
    if (kind === 'message') messageHandler?.(payload);
    if (kind === 'state') stateChangeHandler?.(payload);
  };

  window.fm1MidiBridge = Object.freeze({
    version: 1,
    requestAccess: options => post('requestAccess', { options: options || { sysex: false } }),
    send: (portId, bytes) => post('send', { portId, bytes: Array.from(bytes || []) }),
    setMessageHandler: callback => { messageHandler = typeof callback === 'function' ? callback : null; },
    setStateChangeHandler: callback => { stateChangeHandler = typeof callback === 'function' ? callback : null; },
    close: () => post('close')
  });
})();
