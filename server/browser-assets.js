import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { chapterPath, storyIndexPath } from '../content/load.js';

const compress = promisify(gzip);

export async function createBrowserAsset(body, type) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const etag = `W/"${createHash('sha256').update(bytes).digest('hex')}"`;
  return { bytes, type, etag, gzip: bytes.length >= 1024 ? await compress(bytes) : null };
}

function acceptsGzip(header = '') {
  const encodings = header.toLowerCase().split(',').map(entry => {
    const [name, ...parameters] = entry.trim().split(';').map(part => part.trim());
    const quality = parameters.find(parameter => parameter.startsWith('q='));
    return [name, quality === undefined ? 1 : Number(quality.slice(2))];
  });
  const qualities = new Map(encodings);
  return (qualities.get('gzip') ?? qualities.get('*') ?? 0) > 0;
}

export function sendBrowserAsset(request, response, asset) {
  const headers = { 'Cache-Control': 'public, no-cache', ETag: asset.etag };
  if (asset.gzip) headers.Vary = 'Accept-Encoding';
  if (request.headers['if-none-match']?.split(',').some(value =>
    ['*', asset.etag, asset.etag.slice(2)].includes(value.trim()))) {
    response.writeHead(304, headers).end();
    return;
  }

  const gzip = asset.gzip && acceptsGzip(request.headers['accept-encoding']);
  const body = gzip ? asset.gzip : asset.bytes;
  if (gzip) headers['Content-Encoding'] = 'gzip';
  response.writeHead(200, { ...headers, 'Content-Type': asset.type, 'Content-Length': body.length });
  response.end(request.method === 'HEAD' ? undefined : body);
}

export function storyAssets(story) {
  const assets = [];
  function withoutCards({ id, cards, ...chapter }, pathId = id) {
    assets.push([chapterPath(pathId), JSON.stringify(cards)]);
    return { id, ...chapter };
  }
  const storylines = story.storylines.map(line => ({
    ...line, chapters: line.chapters.map(chapter => withoutCards(chapter)),
  }));
  const finale = withoutCards(story.finale, 'finale');
  return [...assets, [storyIndexPath, JSON.stringify({ ...story, storylines, finale })]];
}
