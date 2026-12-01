const vkLaunch = document.body.dataset.platform === 'vk';
const vkParams = vkLaunch ? window.location.search.slice(1) : '';

async function request(path, method = 'GET', body, keepalive = false) {
  const headers = {};
  const options = { method, headers, keepalive, cache:'no-store', signal: AbortSignal.timeout(10000) };
  if (vkLaunch) {
    if (vkParams) headers.Authorization = `Bearer ${vkParams}`;
    options.credentials = 'omit';
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/${path}`, options);
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload.error), { status: response.status });
  return payload;
}

async function watchRankings(onChange,signal) {
  const headers = {Authorization:`Bearer ${vkParams}`};
  while (!signal.aborted) {
    try {
      const response = await fetch('/api/rankings/events',{headers,credentials:'omit',cache:'no-store',signal});
      if (!response.ok || !response.body) return;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      try {
        while (!signal.aborted) {
          const {value,done} = await reader.read();
          if (done) break;
          pending += value;
          let end;
          while ((end=pending.indexOf('\n\n'))!==-1) {
            const event = pending.slice(0,end);
            pending = pending.slice(end+2);
            if (event==='data: changed' || event==='data: ready') onChange();
          }
        }
      } finally {
        reader.releaseLock();
      }
    } catch {
      if (signal.aborted) return;
    }
    if (!signal.aborted) await new Promise(resolve=>setTimeout(resolve,1000));
  }
}

export const quizProgress = {
  watchRankings,
  load: () => request('progress'),
  saveProfile: profile => request('profile', 'PATCH', profile, true),
  privacy: () => request('privacy'),
  acceptLegal: versions => request('legal/accept', 'POST', versions),
  setPrivacy: choice => request('privacy', 'PUT', choice),
  setDisplay: display => request('display', 'PATCH', display),
  dayEntry: () => request('day-entry', 'POST'),
  acknowledge: notice => request('day-notice', 'POST', notice, true),
  rankings: () => request('rankings'),
  shop: (id, command) => request(`shop/${id}`, 'PUT', command),
  start: (id, mode) => request(`quiz/${id}${mode === 'day' ? '?mode=day' : ''}`, 'PUT'),
  answer: (id, position, choice) => request(`quiz/${id}/answer`, 'POST', { position, choice }),
  abandon: id => request(`quiz/${id}`, 'DELETE'),
};
