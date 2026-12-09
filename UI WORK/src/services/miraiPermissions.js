/**
 * MIRAI Permission Gateways & Cross-Device Installer Helper
 * Queries browser/device capability APIs and syncs with the local backend gateway.
 */

export function detectDevicePlatform() {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'Android';
  if (/iPad|iPhone|iPod/.test(ua)) return 'iOS';
  if (/Win/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Desktop';
}

export async function queryBrowserPermissions() {
  const status = {
    microphone: 'prompt',
    notifications: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    geolocation: 'prompt',
    storage: 'prompt',
  };

  if (typeof navigator === 'undefined') return status;

  if (navigator.permissions?.query) {
    for (const [key, permName] of [
      ['microphone', 'microphone'],
      ['geolocation', 'geolocation'],
    ]) {
      try {
        const res = await navigator.permissions.query({ name: permName });
        status[key] = res.state;
      } catch {
        // Browser does not expose Permissions API query for this capability
      }
    }
  }

  try {
    if (navigator.storage?.persisted) {
      const persisted = await navigator.storage.persisted();
      status.storage = persisted ? 'granted' : 'prompt';
    }
  } catch {
    status.storage = 'prompt';
  }

  return status;
}

export async function requestBrowserPermission(key) {
  try {
    if (key === 'microphone' && navigator.mediaDevices?.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return 'granted';
    }
    if (key === 'notifications' && typeof Notification !== 'undefined') {
      return await Notification.requestPermission();
    }
    if (key === 'geolocation' && navigator.geolocation) {
      return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve('granted'),
          (err) => resolve(err?.code === 1 ? 'denied' : 'prompt'),
          { timeout: 6000 }
        );
      });
    }
    if (key === 'storage' && navigator.storage?.persist) {
      const ok = await navigator.storage.persist();
      return ok ? 'granted' : 'prompt';
    }
  } catch {
    return 'denied';
  }
  return 'prompt';
}

export async function requestAllBrowserPermissions() {
  const results = {};
  for (const key of ['microphone', 'notifications', 'geolocation', 'storage']) {
    results[key] = await requestBrowserPermission(key);
  }
  return results;
}
