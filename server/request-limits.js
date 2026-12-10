import { RequestError } from './request-error.js';

export function createRequestRateLimit(clock = () => performance.now()) {
  const requestsPerSecond = 10;
  const capacity = 60;
  const maxAccounts = 10000;
  const refillPerMs = requestsPerSecond / 1000;
  const idleMs = capacity / refillPerMs;
  const accounts = new Map();

  return account => {
    const now = clock();
    // Buckets are in last-use order. An idle bucket would be full again.
    for (const [key, bucket] of accounts) {
      if (now - bucket.updatedAt < idleMs) break;
      accounts.delete(key);
    }

    const bucket = accounts.get(account);
    const tokens = bucket ? Math.min(capacity, bucket.tokens + (now - bucket.updatedAt) * refillPerMs) : capacity;
    if (tokens < 1 || (!bucket && accounts.size >= maxAccounts)) {
      throw new RequestError(429, 'Слишком много запросов. Подождите немного и попробуйте ещё раз.');
    }
    accounts.delete(account);
    accounts.set(account, { tokens: tokens - 1, updatedAt: now });
  };
}

export async function readRequestBody(request, maxBytes) {
  const tooLarge = () => new RequestError(413, 'Запрос слишком длинный.');
  const length = Number(request.headers['content-length'] ?? 0);
  if (length > maxBytes) throw tooLarge();

  const chunks = [];
  let size = 0;
  // Leave the connection open long enough to send the error response.
  for await (const chunk of request.iterator({ destroyOnReturn:false })) {
    size += chunk.length;
    if (size > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}
