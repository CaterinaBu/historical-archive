const vkLaunch = document.body.dataset.platform === 'vk';
let vkParams = vkLaunch ? window.location.search.slice(1) : '';
let vkProfile;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';

async function request(path, method = 'GET', body, keepalive = false, ticket) {
  const headers = ticket ? {'X-Ad-Ticket':ticket} : {};
  const options = { method, headers, keepalive, signal: AbortSignal.timeout(path.startsWith('admin/')?20000:10000) };
  if (vkLaunch) {
    if (vkParams) headers.Authorization = `Bearer ${vkParams}`;
    if (vkProfile) headers['X-Archive-Profile'] = vkProfile;
    options.credentials = 'omit';
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/${path}`, options);
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload.error), { status: response.status, legalDocuments:payload.legalDocuments });
  return payload;
}

export const quizProgress = {
  async refreshVkLaunch() {
    const launch = await window.vkBridge.send('VKWebAppGetLaunchParams');
    if (typeof launch?.sign !== 'string' || !launch.sign ||
        !Number.isSafeInteger(launch.vk_ts) || launch.vk_ts <= 0) return false;

    const previous = new URLSearchParams(vkParams);
    if (launch.vk_ts <= Number(previous.get('vk_ts'))) return false;
    for (const key of ['vk_app_id', 'vk_user_id']) {
      const value = String(launch[key] ?? '');
      if (!value || (previous.has(key) && previous.get(key) !== value)) return false;
    }

    const fresh = new URLSearchParams({ sign:launch.sign });
    for (const [key, value] of Object.entries(launch)) {
      if (key.startsWith('vk_') && (typeof value === 'string' || typeof value === 'number')) {
        fresh.set(key, value);
      }
    }
    vkParams = fresh.toString();
    return true;
  },
  async load() {
    const progress = await request(vkLaunch ? 'progress?' + new URLSearchParams({ zone:timeZone() }) : 'progress');
    vkProfile = progress.settingsProfile;
    return progress;
  },
  deletePlayer: () => request('player','DELETE'),
  async acceptLegal(versions) {
    const {progress} = await request('legal/accept?' + new URLSearchParams({progress:'1',zone:timeZone()}),'POST',versions);
    if (progress) vkProfile = progress.settingsProfile;
    return progress;
  },
  analyticsConsent: enabled => request('first-round-analytics/consent','POST',{enabled}),
  analyticsEvent: (event,roundId) => request('first-round-analytics/event','POST',{event,roundId},true),
  analyticsReport: () => request('admin/first-round-analytics'),
  notificationConsent: (topic, enabled) => request('notifications','PUT',{topic,enabled,zone:timeZone()}),
  claimNotificationOffer: () => request('notifications/offer?'+new URLSearchParams({zone:timeZone()}),'POST'),
  dismissNotificationOffer: () => request('notifications/offer','PUT',undefined,true),
  notificationCampaigns: () => request('admin/notifications'),
  sendNotification: campaign => request('admin/notifications','POST',campaign),
  saveProfile: profile => request('profile', 'PATCH', profile, true),
  vkLeaderboard: () => request('rankings/vk-friends', 'POST'),
  vkFriendsConsent: (enabled, version) => request('rankings/vk-friends/consent', 'PUT', { enabled, version }),
  dayEntry: () => request('day-entry', 'POST'),
  acknowledge: notice => request('day-notice', 'POST', notice, true),
  rankings: () => request('rankings'),
  payments: (q,before) => request('admin/payments?'+new URLSearchParams({q,before})),
  changePayment: (o,action) => request(`admin/payments/${o.receipt}/${o.order_id}/${action}`,'POST'),
  order: id => request("orders/"+id),
  ad: (id,format,ticket) => request(`ad/${id}/${format}`,'POST',undefined,Boolean(ticket),ticket),
  shop: (id, command) => request(`shop/${id}`, 'PUT', command),
  start: (id, mode) => request(`quiz/${id}${mode === 'day' ? '?mode=day' : ''}`, 'PUT'),
  answer: (id, position, choice) => request(`quiz/${id}/answer`, 'POST', { position, choice }),
  abandon: id => request(`quiz/${id}`, 'DELETE'),
};
