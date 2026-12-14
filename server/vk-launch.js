import { createHmac, timingSafeEqual } from 'node:crypto';

const idPattern = /^[1-9]\d{0,18}$/;
const signaturePattern = /^[A-Za-z0-9_-]{43}$/;
const maxAgeSeconds = 24 * 60 * 60;
const clockSkewSeconds = 5 * 60;

export function createVkLaunchVerifier(appId, secret, now) {
  if (!idPattern.test(appId ?? '') || !secret?.trim()) {
    throw new Error('Для запуска VK укажите VK_APP_ID и VK_APP_SECRET.');
  }

  return (authorization, maxAge=maxAgeSeconds, onReject) => {
    const reject = reason => {
      onReject?.(reason);
      return null;
    };

    if (!authorization) return reject('missing-authorization');
    const raw = authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!raw) return reject('invalid-authorization-format');

    let signature;
    const signed = new Map();
    for (const [key, value] of new URLSearchParams(raw)) {
      if (key === 'sign') {
        if (signature !== undefined) return reject('duplicate-signature');
        signature = value;
      } else if (key.startsWith('vk_')) {
        if (signed.has(key)) return reject('duplicate-launch-parameter');
        signed.set(key, value);
      }
    }

    const userId = signed.get('vk_user_id');
    const timestamp = signed.get('vk_ts');
    if (!signature) return reject('missing-signature');
    if (!signaturePattern.test(signature)) return reject('invalid-signature-format');
    if (!signed.has('vk_app_id')) return reject('missing-app-id');
    if (signed.get('vk_app_id') !== appId) return reject('app-id-mismatch');
    if (!idPattern.test(userId ?? '')) return reject('invalid-user-id');
    if (!/^\d{1,12}$/.test(timestamp ?? '')) return reject('invalid-timestamp');

    const message = [...signed].sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
    const expected = createHmac('sha256', secret).update(message).digest('base64url');
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return reject('signature-mismatch');

    const age = Math.floor(now().getTime() / 1000) - Number(timestamp);
    if (age > maxAge) return reject('expired-timestamp');
    if (age < -clockSkewSeconds) return reject('future-timestamp');
    return userId;
  };
}
