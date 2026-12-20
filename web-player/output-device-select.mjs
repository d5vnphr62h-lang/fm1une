/* Audio-uitgangskeuze (setSinkId). Puur: geen DOM, geen audio. */
export const FM1_LABEL = /\bfm[-_ ]?1\b/i;
export function listOutputDevices(devices = []) {
  const outs = (Array.isArray(devices) ? devices : [])
    .filter(d => d && d.kind === 'audiooutput' && typeof d.deviceId === 'string' && d.deviceId !== '' && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: d.label || 'OUTPUT ' + (i + 1), fm1: FM1_LABEL.test(d.label || '') }));
  return outs.sort((a, b) => Number(b.fm1) - Number(a.fm1));
}
export function resolveOutputId(wanted, options) {
  return wanted && options.some(o => o.id === wanted) ? wanted : '';
}
export function sinkSupport(ctx) {
  return Boolean(ctx && typeof ctx.setSinkId === 'function');
}
export async function applySink(ctx, id) {
  if (!sinkSupport(ctx)) return { ok: false, reason: 'unsupported' };
  try { await ctx.setSinkId(id || ''); return { ok: true }; }
  catch (e) { return { ok: false, reason: e?.name || 'error', message: e?.message || String(e) }; }
}
