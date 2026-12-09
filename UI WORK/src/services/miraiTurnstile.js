const DEFAULT_WIDGET_ORIGIN = 'https://mirai-81b.pages.dev';

export async function requestMiraiTurnstileToken({ signal } = {}) {
  const siteKey = String(import.meta?.env?.VITE_TURNSTILE_SITE_KEY || '').trim();
  if (!siteKey || typeof window === 'undefined' || typeof document === 'undefined') return '';
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const rawWidgetOrigin = String(
    import.meta?.env?.VITE_TURNSTILE_WIDGET_URL || DEFAULT_WIDGET_ORIGIN
  ).trim();
  let widgetOrigin;
  try {
    const parsed = new URL(rawWidgetOrigin);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      throw new Error('Turnstile widget must use HTTPS.');
    }
    widgetOrigin = parsed.origin;
  } catch {
    throw new Error('Secure verification is unavailable. Please try again later.');
  }

  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    const challengeUrl = new URL('/turnstile.html', widgetOrigin);
    challengeUrl.searchParams.set('sitekey', siteKey);
    challengeUrl.searchParams.set('parent', window.location.origin);
    frame.src = challengeUrl.toString();
    frame.title = 'MIRAI security check';
    frame.setAttribute('aria-label', 'MIRAI security check');
    Object.assign(frame.style, {
      position: 'fixed',
      zIndex: '2147483647',
      right: '12px',
      bottom: '12px',
      width: '320px',
      height: '120px',
      border: '0',
      background: 'transparent',
    });

    let settled = false;
    let timer = 0;
    const finish = (error, token = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
      frame.remove();
      if (error) reject(error);
      else resolve(token);
    };
    const onMessage = (event) => {
      if (event.origin !== widgetOrigin || event.source !== frame.contentWindow) return;
      const data = event.data;
      if (!data || data.type !== 'mirai-turnstile-result') return;
      if (typeof data.token === 'string' && data.token.length > 0 && data.token.length <= 4096) {
        finish(null, data.token);
      } else {
        finish(new Error('Secure verification failed. Please try again.'));
      }
    };
    const onAbort = () => finish(new DOMException('Aborted', 'AbortError'));
    timer = setTimeout(
      () => finish(new Error('Secure verification took too long. Please try again.')),
      120_000
    );

    window.addEventListener('message', onMessage);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    document.body.appendChild(frame);
  });
}
