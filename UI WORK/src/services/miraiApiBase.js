// Shared backend URL resolver for MIRAI workspace widgets & hubs.
export function resolveBackendBase(override) {
  if (override && typeof override === 'string') return override.replace(/\/+$/, '');
  if (typeof window === 'undefined') return 'http://127.0.0.1:8765';
  if (window.location.protocol === 'https:') return window.location.origin;
  // Phase 6 tier-1: paired LAN/tunnel URL saved after device pairing.
  try {
    const paired = window.localStorage?.getItem('mirai_paired_url');
    if (paired) return paired.replace(/\/+$/, '');
  } catch {}
  return window.location.port === '8765' ? '' : 'http://127.0.0.1:8765';
}
