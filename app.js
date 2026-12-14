import { bannerPosition, deskBanner, available, displayAd } from './ads.js';
import { loadArchiveContent, loadChapterCards } from './content/load.js';
import { createArchiveAudio } from './audio.js';
import { displayField } from './daily.js';
import { createDailyQuiz, createQuizBank, sample } from './questions.js';
import { quizProgress } from './progress-api.js';
import { describeResult, makeStoryImage } from './publication.js';
import { audioDefaults, balanceFinds, collectionFinds, localFindIds, trainingSections } from './content/profile-rules.js';
import { packs, hintInfo, researchProducts, starterInventory } from './content/shop-rules.js';
import { vkFriendsConsentText, vkFriendsConsentVersion } from './content/vk-friends-consent.js';
import { collectionLesson } from './content/collection-training.js';

const DATA = await loadArchiveContent();
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const live = document.querySelector('#announcements');
const databaseProgress = document.body.dataset.progress === 'database';
const vkLaunch = document.body.dataset.platform === 'vk';
const pageScroller = vkLaunch ? app : window;
const databaseFields = new Set(['facts', 'discovered', 'earned', 'paid', 'inventory', 'donations',
  'reputation', 'daily', 'dailyYesterday', 'dayResults', 'lastNormalResult']);
const sound = createArchiveAudio(DATA.audio);
const icons = {
  archive:'<path d="M4 6h16v4H4zM6 10v9h12v-9M10 14h4M9 6l2-2h6l2 2"/>',
  cards:'<rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3h11a3 3 0 0 1 3 3v10M9 11h6m-6 4h4"/>',
  story:'<path d="M3 5h7a2 2 0 0 1 2 2v13a3 3 0 0 0-3-3H3zM21 5h-7a2 2 0 0 0-2 2v13a3 3 0 0 1 3-3h6z"/>',
  trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 1v5m-4 2h8m-7 0v-2h6v2"/>',
  clip:'<path d="m8 13 6.4-6.4a2 2 0 0 1 2.8 2.8l-7.1 7.1a4 4 0 0 1-5.7-5.7l7.7-7.7a5.5 5.5 0 0 1 7.8 7.8l-7.8 7.8"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 .5 2.5 2 .9L19 5l2 3-1.7 2v3l1.7 2-2 3-2.5-1.4-2 .9L14 21h-4l-.5-3.5-2-.9L5 18l-2-3 1.7-2v-3L3 8l2-3 2.5 1.4 2-.9Z"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left:'<path d="M20 12H5m6-6-6 6 6 6"/>',
  calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-8 4v3m-1-2h2"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  find:'<path d="m12 3 6 4 2 7-3 6H7l-3-6 2-7zM9 11l3-3 3 3-3 4z"/>',
  lock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0v3m-3 4v2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  bag:'<path d="M5 8h14l1 12H4zM9 9V6a3 3 0 0 1 6 0v3"/>',
  film:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v16m8-16v16M4 9h4m8 0h4M4 15h4m8 0h4"/>',
  heart:'<path d="M12 20 4.5 13a4.5 4.5 0 0 1 7.5-5 4.5 4.5 0 0 1 7.5 5Z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.1"/>',
  portrait:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
  bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>',
};
const e = (value) => String(value ?? '').replace(/[&<>"']/g, character =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
const nbsp = (value) => e(String(value ?? '').replace(/(?<![\p{L}\p{N}-])([а-яё]{1,2}|для|при|без|под|над|перед|через|после|около|между|возле|вокруг|мимо|внутри|вместо|кроме|против|вдоль|из-за|из-под)(?= +[^\s.,!?;:]) +/giu,'$1\u00a0'));
const label = (value) => nbsp(value);
const number = (value) => new Intl.NumberFormat('ru-RU').format(value);
const icon = (name, small = false) => `<svg class="icon${small ? ' small-icon' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.folder}</svg>`;
const button = (text, action, options = {}) => `<button type="button" class="${options.style || 'btn primary'}" data-action="${e(action)}" ${options.id !== undefined ? `data-id="${e(options.id)}"` : ''} ${options.disabled ? 'disabled' : ''} ${options.attrs || ''}>${options.icon ? icon(options.icon, true) : ''}${label(text)}</button>`;
const tooltip = (id, text, content, style = '') => `<span class="with-tooltip ${style}">${content}<span id="${id}" class="ui-tooltip" role="tooltip">${label(text)}</span></span>`;
const photo = (id, css = '', alt = '') => `<img class="${css}" src="${DATA.images[id]}" alt="${e(alt)}">`;
const heading = (title, description = '', kicker = '') => `<div class="page-head">${kicker ? `<div class="kicker">${label(kicker)}</div>` : ''}<h1>${label(title)}</h1>${description ? `<p>${label(description)}</p>` : ''}</div>`;
const listItem = (title, description, action, id, glyph = '', trailing = '') => `<button type="button" class="list-item" data-action="${action}" data-id="${e(id ?? '')}">${glyph ? `<span class="tile-icon">${icon(glyph)}</span>` : ''}<span class="tile-body"><strong>${label(title)}</strong>${description ? `<span class="small subtle">${label(description)}</span>` : ''}</span>${trailing || icon('right', true)}</button>`;
const tabs = (items, current, action, name) => `<div class="tabs" role="group" aria-label="${e(name)}">${items.map(([id,title]) => button(title,action,{id,style:'tab',attrs:`aria-pressed="${id === current}"`})).join('')}</div>`;
const sectionHeading = (title, controls, description = '', backLabel = '') => `<div class="page-head compact-head">
  <div class="heading-title">${backLabel ? button('', 'back',{style:'top-btn title-back',icon:'left',attrs:`aria-label="${e(backLabel)}" title="${e(backLabel)}"`}) : ''}<h1>${label(title)}</h1></div>
  ${controls}${description ? `<p>${label(description)}</p>` : ''}</div>`;
const meter = (value, max, title) => `<progress class="meter" value="${value}" max="${max || 1}" aria-label="${e(title)}"></progress>`;
const note = (title, body, style = 'note') => `<div class="${style} stack compact"><strong>${label(title)}</strong>${body ? `<p>${label(body)}</p>` : ''}</div>`;
const trainingCards = DATA.story.prologue.cards;
const quizBank = createQuizBank(DATA);
const dailyQuiz = createDailyQuiz(DATA,quizBank.factValues);
const dailyPerson=()=>databaseProgress?serverDay.person:dailyQuiz.person(state.calendarDay);
const roots = [
  ['home','Рабочий стол','archive'], ['collection','Коллекция','cards'], ['story','Сюжет','story'],
  ['ratings','Рейтинги','trophy'], ['shop','Магазин','bag'], ['about','Об игре','info'],
];
const sectionFinds = {ratings:'23',shop:'24',story:'25'};
const sectionTraining = {collection:'collection',story:'story',ratings:'rankings'};
const categoryLines = DATA.categoryLines;
const storyProgress = Object.fromEntries(DATA.categories.map(category=>{
  const line=DATA.story.storylines.find(item=>item.id===categoryLines[category]);
  const people=Object.values(DATA.people).filter(person=>person.category===category);
  return [line.id,{category,line,people,step:people.length/line.chapters.length}];
}));
const moscowFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
function moscowDay() {
  const parts=Object.fromEntries(moscowFormatter.formatToParts(new Date()).map(({type,value})=>[type,value]));
  return Date.UTC(+parts.year,+parts.month-1,+parts.day)/86400000;
}
const initialState = (today = moscowDay()) => ({
  started:false, tutorial:0, tutorialPractice:{}, tutorialMode:null, trainingCompleted:{},
  collectionTraining:{step:0, restored:0},
  ratingsTrainingStep:0,
  dayNumber:1, calendarDay:today, observedMoscowDay:today, lastSalary:0, salaryJoke:null, pendingYesterday:null,
  earned:0, paid:0, reputation:0, daily:0, playedToday:false, dailyYesterday:null, donations:0, pendingChapters:[], inventory:{...starterInventory},
  discovered:{}, facts:{}, finds:{}, openChapters:{}, readChapters:{}, finaleAvailable:false,
  finaleRead:false, dayResults:{}, lastNormalResult:null, completedNormalRounds:0, audioConfigured:false, ...audioDefaults, absence:0,
});
let storageKey;
let handleStorageError;
let legalDocuments;
let firstRoundAnalytics;
let analyticsConsentTask;
let notificationPreferences;
let notificationConsentPending = false;
let notificationOfferRound;
let notificationOfferShown = false;
const trackedStages = new Set();
let deletionEnabled = false;
let accountDeleted = false;
let storageFailed = false;
let state;
let accountChanges = { finds:{}, audio:{}, initialAudio:null, training:{} };
let accountWriting = false;
let accountReading = false;
let accountRetry;
let audioRevision = 0;
let progressRevision = 0;
let serverDay = {};
let entryPending = false;
let activeDayNotice;
const closedDayNotices = new Map();
let standings;
let standingsLoading = false;
let standingsError = false;
let observedServerDay = moscowDay();

let openingVkLeaderboard = false;
let vkFriendsConsent;
let vkFriendsConsentRevision = 0;
let revokingVkFriendsConsent = false;

function setVkFriendsConsentState(enabled) {
  vkFriendsConsent = enabled;
  vkFriendsConsentRevision++;
}

async function openVkLeaderboard(accept = false) {
  if (!vkLaunch || openingVkLeaderboard || accountDeleted) return;
  const origin = route;
  openingVkLeaderboard = true;
  render(false);
  try {
    const bridge = window.vkBridge;
    const event = 'VKWebAppShowLeaderBoardBox';
    if (!bridge || (bridge.supportsAsync && !await bridge.supportsAsync(event))) {
      console.debug('Этот клиент VK не поддерживает таблицу друзей.');
      showDialog('vk-leaderboard-unavailable','Рейтинг друзей',note('В этой версии VK таблица друзей недоступна','')+button('Закрыть','dismiss'));
      return;
    }
    if (accept) {
      if (modalKey !== 'vk-friends-consent') return;
      setVkFriendsConsentState((await quizProgress.vkFriendsConsent(true, vkFriendsConsentVersion)).enabled);
      if (modalKey !== 'vk-friends-consent' || accountDeleted) return;
      closeDialog(false);
    }
    const {score} = await quizProgress.vkLeaderboard();
    setVkFriendsConsentState(score !== null);
    if (route !== origin || accountDeleted) return;
    if (!vkFriendsConsent) {
      showDialog('vk-friends-consent','Участие в рейтинге друзей',`
        ${vkFriendsConsentText.map(text=>`<p>${label(text)}</p>`).join('')}
        <div class="buttons">
          ${button('Разрешить и открыть рейтинг','allow-vk-friends-ranking')}
          ${button('Отмена','dismiss',{style:'btn secondary'})}
        </div>`);
      return;
    }
    const result = await bridge.send(event,{user_result:score});
    if (!result?.success) throw new Error('VK не открыл таблицу друзей.');
  } catch (error) {
    const code=error?.error_data?.error_code ?? error?.status;
    console.debug('Не удалось открыть таблицу друзей VK',Number.isInteger(code)?code:'без кода');
    showDialog('vk-leaderboard-unavailable','Рейтинг друзей',
      note(error?.status === 503 ? 'Таблица VK пока недоступна.' :
        error?.status === 409 ? error.message : 'Не удалось открыть таблицу VK. Попробуйте ещё раз.','')
        +button('Закрыть','dismiss'));
  } finally {
    openingVkLeaderboard = false;
    if (route.page === 'ratings') render(false);
  }
}

async function revokeVkFriendsConsent() {
  if (!vkFriendsConsent || revokingVkFriendsConsent) return;
  revokingVkFriendsConsent = true;
  render(false);
  try {
    setVkFriendsConsentState((await quizProgress.vkFriendsConsent(false)).enabled);
    announces('Участие в рейтинге друзей отключено.');
  } catch {
    announces('Не удалось отключить участие в рейтинге друзей. Попробуйте снова.');
  } finally {
    revokingVkFriendsConsent = false;
    if (route.page === 'settings') render(false);
  }
}

function failStorage(error) {
  storageFailed = true;
  if (modal.open) modal.close();
  handleStorageError(error);
}

function save(sync = true) {
  if (accountDeleted) return;
  try {
    const local = databaseProgress
      ? Object.fromEntries(Object.entries(state).filter(([field]) => !databaseFields.has(field)))
      : state;
    if (databaseProgress) local.accountChanges = accountChanges;
    localStorage.setItem(storageKey, JSON.stringify(local));
  } catch (error) {
    if (!vkLaunch || (error.name !== 'SecurityError' && error.name !== 'QuotaExceededError')) {
      failStorage(error);
      throw error;
    }
  }
  if (databaseProgress && sync) void syncAccount();
}

const currentAudio = () => Object.fromEntries(Object.keys(audioDefaults).map(field => [field,state[field]]));

function applyAccountFinds(finds, notify = false) {
  for (const id of Object.keys(finds ?? {})) {
    if (!state.finds[id] && notify) notices.push({find:id});
    state.finds[id] = true;
  }
}

function completeTraining(section) {
  if (state.trainingCompleted[section]) return;
  state.trainingCompleted[section] = true;
  if (databaseProgress) accountChanges.training[section] = true;
  else if (trainingSections.every(id => state.trainingCompleted[id])) earnedFind('01');
}

function finishSectionTraining(page) {
  const section=sectionTraining[page];
  if (route.page!==page) return;
  if (route.trainingReplay) return back();
  if (state.trainingCompleted[section]) return;
  completeTraining(section);
  save();
  setRoute({page},true);
  flushNotices();
}

function applyTrainingProgress(completed) {
  Object.assign(state.trainingCompleted,completed);
  if (state.trainingCompleted.prologue) state.started = true;
}

function applyAccountAudio(audio) {
  if (!audio) return;
  Object.assign(state,audio,accountChanges.audio,{audioConfigured:true});
  sound.update(state);
  if (modalKey === 'first-audio') closeDialog();
  if (route.page === 'settings') {
    for (const control of app.querySelectorAll('[data-setting], [data-volume]')) {
      if (control.dataset.setting) control.checked = state[control.dataset.setting];
      if (control.dataset.volume) control.value = state[control.dataset.volume];
    }
  }
}

async function syncAccount() {
  if (accountDeleted || accountWriting || accountRetry) return;
  const finds = Object.keys(accountChanges.finds);
  const training = Object.keys(accountChanges.training);
  const audio = {...accountChanges.audio};
  const {initialAudio} = accountChanges;
  if (!finds.length && !training.length && !Object.keys(audio).length && !initialAudio) return;
  accountWriting = true;
  const revision = audioRevision;
  try {
    const profile = await quizProgress.saveProfile({finds,audio,initialAudio,training});
    finds.forEach(id => delete accountChanges.finds[id]);
    training.forEach(id => delete accountChanges.training[id]);
    for (const [field,value] of Object.entries(audio)) {
      if (accountChanges.audio[field] === value) delete accountChanges.audio[field];
    }
    if (initialAudio === accountChanges.initialAudio) accountChanges.initialAudio = null;
    const receivedPass=profile.finds?.['01'] && !state.finds['01'];
    applyAccountFinds(profile.finds,true);
    applyTrainingProgress(profile.trainingCompleted);
    if (initialAudio && revision === audioRevision) applyAccountAudio(profile.audioSettings);
    save(false);
    if (receivedPass && !isPartyPage(route.page)) flushNotices();
  } catch (error) {
    if (!error.status || error.status === 429 || error.status >= 500) {
      accountRetry = setTimeout(() => {accountRetry = null;void syncAccount();},3000);
    } else console.error(error);
    return;
  } finally {
    accountWriting = false;
  }
  void syncAccount();
}

async function refreshAccount() {
  if (!databaseProgress || !storageKey || accountReading || accountWriting || storageFailed) return;
  accountReading = true;
  const revision = audioRevision;
  const receivedProgress = progressRevision;
  const receivedNotificationPreferences = notificationPreferences;
  const receivedVkFriendsConsent = vkFriendsConsentRevision;
  const receivedAnalytics = firstRoundAnalytics;
  try {
    const progress = await quizProgress.load();
    let notificationsChanged = false;
    if (!notificationConsentPending && receivedNotificationPreferences === notificationPreferences) {
      notificationsChanged = progress.notifications?.reminders !== notificationPreferences?.reminders ||
        progress.notifications?.news !== notificationPreferences?.news;
      notificationPreferences = progress.notifications;
    }
    const friendsConsentChanged = !openingVkLeaderboard && !revokingVkFriendsConsent &&
      receivedVkFriendsConsent === vkFriendsConsentRevision && vkFriendsConsent !== progress.vkFriendsConsent;
    if (friendsConsentChanged) vkFriendsConsent = progress.vkFriendsConsent;
    const analyticsChanged = !analyticsConsentTask && receivedAnalytics === firstRoundAnalytics &&
      (progress.firstRoundAnalytics?.enabled !== firstRoundAnalytics?.enabled ||
        progress.firstRoundAnalytics?.eligible !== firstRoundAnalytics?.eligible);
    if (analyticsChanged) {
      firstRoundAnalytics = progress.firstRoundAnalytics;
      if (!firstRoundAnalytics?.enabled) trackedStages.clear();
    }
    if ((route.page === 'settings' && (friendsConsentChanged || notificationsChanged || analyticsChanged)) ||
        (route.page === 'home' && notificationsChanged)) render(false);
    const previous = count(state.finds);
    applyAccountFinds(progress.finds);
    if (revision === audioRevision && !accountWriting && !accountChanges.initialAudio) applyAccountAudio(progress.audioSettings);
    if (receivedProgress === progressRevision && !quizRequestPending && !isPartyPage(route.page)) {
      const dayChanged = state.calendarDay !== progress.calendarDay;
      const scoreChanged = state.earned !== progress.earned || state.reputation !== progress.reputation ||
        Boolean(todayResult()) !== Boolean(progress.dailyResult);
      const shopChanged = state.paid !== progress.paid || state.donations !== progress.donations ||
        count(state.facts) !== count(progress.facts) || count(state.discovered) !== count(progress.discovered) ||
        Object.keys(hintInfo).some(id => state.inventory[id] !== (progress.inventory[id] ?? 0));
      const wasStarted = state.started;
      const section=sectionTraining[route.page];
      const trainingFinished=section && !state.trainingCompleted[section] && progress.trainingCompleted?.[section];
      applyDatabaseProgress(progress);
      if (dayChanged || scoreChanged || shopChanged || trainingFinished ||
          (route.page === 'home' && state.started !== wasStarted) ||
          (route.page === 'collection' && route.tab === 'finds' && count(state.finds) !== previous)) render(false);
      if (['ratings','patrons'].includes(route.page)) void loadRankings();
      flushNotices();
    }
    save();
  } catch (error) {
    console.error(error);
  } finally {
    accountReading = false;
  }
}

function applyDatabaseProgress(progress, notifyFinds = false) {
  progressRevision++;
  state.adRounds=progress.adRounds;
  bannerEligible=progress.bannerEligible===true;
  const { facts, discovered, earned, paid, inventory, donations, reputation, daily, yesterday, lastNormalResult, calendarDay } = progress;
  Object.assign(state, { facts, discovered, earned, paid, donations, reputation, daily, lastNormalResult, calendarDay,
    inventory:Object.assign({exclude:0,retry:0,expert:0},inventory),
    dailyYesterday:{score:yesterday} });
  serverDay = { person:progress.dailyPerson, first:progress.firstDay, entered:progress.enteredToday,
    salary:progress.salaryJoke, salaryPending:progress.salaryPending, yesterday:progress.yesterdayResult };
  if (progress.dailyResult) state.dayResults[calendarDay] = progress.dailyResult;
  state.finaleAvailable=count(state.facts)===count(DATA.facts);
  applyAccountFinds(progress.finds,notifyFinds);
  applyTrainingProgress(progress.trainingCompleted);
}

const money = () => state.earned+state.paid;
const count = (object) => Object.keys(object).length;
const announces = (message) => {live.textContent=message;};
const paperclipCount = new Intl.PluralRules('ru-RU');
const paperclipForms = {one:'скрепка',few:'скрепки',many:'скрепок',other:'скрепки'};
const amount = (value) => `${number(value)} ${paperclipForms[paperclipCount.select(value)]}`;
const factsRestored = (person) => person.facts.filter(id => state.facts[id]).length;
const isComplete = (person) => factsRestored(person) === person.facts.length;
const selectedLine = () => DATA.story.storylines.find(line => line.id === route.id);
const currentQuestion = () => session.questions[session.index];
const titleFor = (id) => ({home:'Рабочий стол',collection:'Коллекция',story:'Сюжет',ratings:'Рейтинги'}[id] || '');
const communityUrl = 'https://vk.ru/club242008653';
const gameVkUrl = 'https://vk.ru/app54926343';
const dailyLinkHash = '#daily';
const deskLinkHash = '#desk';
const favoriteMethod = 'VKWebAppAddToFavorites';
const vkLaunchParams = new URLSearchParams(location.search);
const favoriteLaunch = vkLaunchParams.get('vk_ts');
let favoriteAdded = vkLaunchParams.get('vk_is_favorite') === '1';
let favoriteSupported = false;
let favoritePending = false;
let dailyLinkPending = vkLaunch && location.hash === dailyLinkHash;
let deskLinkPending = false;
let archiveReady = false;
let route = {page:'home',tab:'people'};
let navigation = [];
let session = null;
let notices = [];
let modalKey = null;
let modalPrevious = null;
let scrollForPop = 0;
let quizRequestPending = false;
let bannerEligible=false, bannerTarget=null, bridgeHidden=false, bannerDelay;
const updateBanner=deskBanner(window.vkBridge,side=>{
  if(side) document.body.dataset.banner=side;
  else delete document.body.dataset.banner;
});
function syncBanner() {
  const side=bannerPosition({
    home:route.page==='home' && state?.started && !!app.querySelector('.dashboard'),
    eligible:vkLaunch && databaseProgress && bannerEligible,
    blocked:modal.open || quizRequestPending || document.hidden || bridgeHidden || storageFailed,
    desktop:document.body.dataset.vkLayout==='desktop',
    width:innerWidth,height:innerHeight,active:!!bannerTarget
  });
  if (side===bannerTarget) return;
  bannerTarget=side;
  clearTimeout(bannerDelay);
  if (!side) updateBanner(null);
  else bannerDelay=setTimeout(()=>updateBanner(side),400);
}
new MutationObserver(syncBanner).observe(modal,{attributes:true,attributeFilter:['open']});
window.addEventListener('resize',syncBanner);
document.addEventListener('visibilitychange',syncBanner);
window.vkBridge?.subscribe?.(({detail})=>{
  if (['VKWebAppViewHide','VKWebAppViewRestore'].includes(detail?.type)) {
    bridgeHidden=detail.type==='VKWebAppViewHide';
    sound.setViewHidden(bridgeHidden);
    if (!bridgeHidden && archiveReady && notificationPreferences) void refreshAccount();
    syncBanner();
  }
  if (detail?.type === 'VKWebAppChangeFragment') {
    const fragment = detail.data?.location ?? '';
    if (/^#?\/?daily$/.test(fragment)) queueDailyLink();
    if (/^#?\/?desk$/.test(fragment)) queueDeskLink();
  }
});
function queueDailyLink() {
  if (!vkLaunch || storageFailed) return;
  dailyLinkPending = true;
  deskLinkPending = false;
  if (archiveReady) flushNotices();
}
function queueDeskLink() {
  if (!vkLaunch || storageFailed || accountDeleted) return;
  deskLinkPending = true;
  dailyLinkPending = false;
  if (archiveReady) flushNotices();
}
let retryQuizRequest = null;
const isPartyPage = page => page==='question'||page==='result';
function setRoute(next, replace = false) {
  const leavingParty=isPartyPage(route.page)&&!isPartyPage(next.page);
  if (!replace) navigation.push(route);
  route = next;
  const method = replace ? 'replaceState':'pushState';
  history[method]({archive:true, route,navigation},'');
  render(true);
  if (leavingParty) flushNotices();
}
history.replaceState({archive:true,route,navigation},'');
function restore(next, stack, scroll = 0) {
  const leavingParty=isPartyPage(route.page)&&!isPartyPage(next.page);
  route=next;
  navigation=stack;
  history.replaceState({archive:true,route,navigation},'');
  render(true,scroll);
  if (leavingParty) flushNotices();
}
function go(page, params = {}) {
  route.scroll = vkLaunch ? app.scrollTop : window.scrollY;
  setRoute({page,...params});
}
function nextLocal(patch, focusAction = '') {
  route = {...route,...patch};
  history.replaceState({archive:true,route,navigation},'');
  render(false);
  if (focusAction) app.querySelector(`[data-action="${focusAction}"][aria-pressed="true"]`)?.focus({preventScroll:true});
}
function back() {
  if (modal.open) {closeDialog(); return;}
  if (route.page === 'question') {if(session.finished) revealResult(); else exitConfirm(); return;}
  if (navigation.length) {history.back(); return;}
  if (route.page !== 'home') restore({page:'home'},[]);
}
window.addEventListener('popstate', ({state: locationState}) => {
  if (accountDeleted) return;
  if (vkLaunch && !locationState?.archive && [dailyLinkHash, deskLinkHash].includes(location.hash)) {
    history.replaceState({archive:true,route,navigation},'');
    return;
  }
  if (quizRequestPending) {
    history.pushState({archive:true,route,navigation},'');
    return;
  }
  let next = locationState?.archive ? locationState.route : {page:'home'};
  let stack = locationState?.navigation ?? [];
  if (next.page==='dossier') next=stack.at(-1)?.page==='category'?stack.pop():{page:'collection'};
  if (modal.open || (session && !session.finished && route.page === 'question' && next.page !== 'question')) {
    history.pushState({archive:true,route,navigation},'');
    if (modal.open) closeDialog();
    else exitConfirm();
    return;
  }
  if (route.page==='question' && next.page!=='question') {
    if (session?.finished) {
      history.pushState({archive:true,route,navigation},'');
      revealResult();
      return;
    }
    session=null;
  }
  if ((next.page === 'question' && !session) || (next.page === 'intro' && state.started)) {
    restore({page:'home'},stack.filter(item=>!['question','intro'].includes(item.page)));
    return;
  }
  if (next.page === 'result' && !getResult(next)) {
    restore({page:'home'},stack);
    return;
  }
  scrollForPop = navigation.at(-1)?.page===next.page ? navigation.at(-1).scroll || 0 : next.scroll || 0;
  restore(next,stack,scrollForPop);
  if (['ratings','patrons'].includes(next.page)) void loadRankings();
  if (state.pendingChapters.length) flushNotices();
});
function showDialog(key,title,body) {
  if (!modal.open) modalPrevious=document.activeElement;
  modalKey=key;
  modal.classList.toggle('story-dialog',key==='chapter-preview');
  const closeButton=key==='first-audio'?'':button('', 'dismiss',{style:'top-btn',icon:'close',attrs:'aria-label="Закрыть окно"'});
  modal.innerHTML=`<div class="dialog-scroll"><div class="stack"><div class="dialog-head"><h2 id="modal-title" tabindex="-1">${label(title)}</h2>${closeButton}</div>${body}</div></div>`;
  if (!modal.open) modal.showModal();
  modal.querySelector('.dialog-scroll').scrollTop=0;
  modal.querySelector('#modal-title').focus();
}
function closeDialog(processQueue = true) {
  if (!modal.open || (modalKey==='first-audio'&&!state.audioConfigured)) return;
  if (modalKey==='chapter-notice'||modalKey==='chapter-preview') {
    state.pendingChapters.shift();
    save();
  }
  if (modalKey==='notification-offer' && !receivesNotifications()) {
    void quizProgress.dismissNotificationOffer().catch(() => {});
  }
  modalKey=null;
  modal.close();
  if (activeDayNotice) {
    const notice = activeDayNotice;
    activeDayNotice = null;
    closedDayNotices.set(notice.kind,notice.day);
    void quizProgress.acknowledge(notice).catch(console.error);
  }
  if (modalPrevious && document.contains(modalPrevious)) modalPrevious.focus({preventScroll:true});
  if (processQueue) flushNotices();
}
modal.addEventListener('cancel', event => {event.preventDefault();closeDialog();});
function promptForAudio() {
  if (state.audioConfigured) return;
  showDialog('first-audio','Настроим звук?',`<p>${label('Выберите, что будет звучать в архиве. Изменить выбор можно в настройках.')}</p>
    <div class="stack compact first-audio-options">${audioCheckbox('music','Музыка',audioDefaults.music)}${audioCheckbox('effects','Звуковые эффекты',audioDefaults.effects)}</div>
    ${firstRoundAnalytics?.eligible && !firstRoundAnalytics.enabled && !state.started ? `<div class="stack compact">
      <label class="setting">${label('Разрешаю аналитику первой партии')}<input type="checkbox" name="analytics"></label>
      <p class="small subtle">${label('Это по желанию. Собираем только этапы прохождения для общей статистики. Чтобы отключить аналитику, откройте «Настройки» по значку шестерёнки вверху экрана и нажмите «Отключить аналитику».')}</p>
    </div>` : ''}
    ${button('Продолжить','confirm-audio')}`);
}
function earnedFind(id, queue = true) {
  if (state.finds[id]) return;
  if (databaseProgress && !localFindIds.has(id)) return;
  state.finds[id]=true;
  if (databaseProgress) accountChanges.finds[id] = true;
  if (queue) notices.push({find:id});
}
function findDialogContent(id) {
  const item=DATA.finds[id];
  return `<p class="small subtle">Архивная находка</p>${photo(id,'find-art')}
    <p>${label(item.description)}</p>${note('За что выдана',item.rule)}`;
}
async function enterServerDay() {
  if (entryPending) return;
  entryPending = true;
  const revision = progressRevision;
  try {
    const progress = await quizProgress.dayEntry();
    if (revision === progressRevision) applyDatabaseProgress(progress,true);
    if (!serverDay.entered || isPartyPage(route.page)) return;
    render(false);
    flushNotices();
  } catch (error) {
    console.error(error);
  } finally {
    entryPending = false;
  }
}
function showServerDayNotice() {
  if (!state.started) return false;
  if (!serverDay.entered) {
    void enterServerDay();
    return false;
  }
  const day = state.calendarDay;
  if (serverDay.salaryPending && closedDayNotices.get('salary') !== day) {
    activeDayNotice = {kind:'salary',day};
    sound.play('event');
    salaryDialog(true);
    return true;
  }
  if (serverDay.yesterday && closedDayNotices.get('yesterday') !== day - 1) {
    const {score,place} = serverDay.yesterday;
    activeDayNotice = {kind:'yesterday',day:day - 1};
    const text = route.page==='home'?'К рабочему столу':'Продолжить';
    const result = place == null ? `Очки — ${number(score)}.` : `Место — ${number(place)}. Очки — ${number(score)}.`;
    showDialog('yesterday','Вчерашний итог',note('Ваш результат',result)+button(text,'dismiss'));
    return true;
  }
  return false;
}
function flushNotices() {
  if (quizRequestPending || modal.open || (route.page==='question' && session?.finished)) return;
  if(isPaymentAdmin && openPaymentLink && !isPartyPage(route.page)) {
    openPaymentLink=false;
    void payments();
    return;
  }
  if (deskLinkPending && !isPartyPage(route.page) && !['chapter','intro','intro-replay'].includes(route.page)) {
    deskLinkPending = false;
    if (route.page !== 'home') {
      openRoot('home');
      return;
    }
  }
  if (dailyLinkPending && route.page !== 'question' && route.page !== 'chapter') {
    dailyLinkPending = false;
    if (route.page !== 'daily' && !(route.page === 'result' && route.mode === 'day' && route.day === activeDay())) {
      void daily();
      return;
    }
  }
  const showDayEntry=!isPartyPage(route.page);
  if (showDayEntry && databaseProgress && showServerDayNotice()) return;
  if (showDayEntry && !databaseProgress) firstDailyEntry();
  if (route.page!=='question'&&state.pendingChapters.length) {
    chapterNotice(state.pendingChapters[0]);
    return;
  }
  const section=sectionTraining[route.page];
  const trainingFind=section && !state.trainingCompleted[section] && sectionFinds[route.page];
  const index=notices.findIndex(item=>(showDayEntry||!item.salary) && (!trainingFind || item.find!==trainingFind));
  const [item]=index<0?[]:notices.splice(index,1);
  if (item?.find) {
    const record=DATA.finds[item.find];
    sound.play('event');
    showDialog('award',record.title,findDialogContent(item.find)+button('Забрать','dismiss'));
  } else if (item?.salary) {
    sound.play('event');
    salaryDialog(true);
  } else if (showDayEntry&&state.pendingYesterday) {
    const {score,day,calendarDay}=state.pendingYesterday;
    state.pendingYesterday=null;
    save();
    const title=day===state.dayNumber?'Вчерашний итог':
      `Итог за ${new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'}).format(calendarDay*86400000)}`;
    const text=route.page==='home'?'К рабочему столу':'Продолжить';
    showDialog('yesterday',title,note('Ваш результат',`Очки: ${number(score)}`)+button(text,'dismiss'));
  } else if (route.page==='result' && notificationOfferRound && getResult()?.roundId===notificationOfferRound) {
    notificationOfferRound=null;
    void offerNotifications(route);
  }
}
function spend(cost) {
  if (money()<cost) return false;
  const before=state.earned;
  const fromPaid=Math.min(cost,state.paid);
  state.paid-=fromPaid;
  state.earned-=cost-fromPaid;
  if (state.earned<before) earnedFind('21');
  return true;
}
function syncChapters(lineId, notify = false) {
  const {line,people,step}=storyProgress[lineId];
  const completed=people.filter(isComplete).length;
  for (const chapter of line.chapters.slice(0,Math.floor(completed/step))) {
    if (state.openChapters[chapter.id]) continue;
    state.openChapters[chapter.id]=true;
    if (notify) state.pendingChapters.push(chapter.id);
  }
}
function checkProgress(person) {
  if (person && isComplete(DATA.people[person])) {
    syncChapters(categoryLines[DATA.people[person].category],true);
  }
  if (!databaseProgress) collectionFinds(DATA,state,person).forEach(id => earnedFind(id));
  if (count(state.facts)===count(DATA.facts)) state.finaleAvailable=true;
}
function checkMoney() {
  balanceFinds(state).forEach(id => earnedFind(id));
}
function chooseSalaryJoke() {
  const [joke]=sample(DATA.salaryJokes.filter(item=>item.id!==state.salaryJoke),1);
  state.salaryJoke=joke.id;
  return joke;
}
function salaryDialog(paidToday) {
  const message = paidToday ? 'Бухгалтерия начислила 30 скрепок.' : 'Вы ещё не приступили к полноценной работе, а уже интересуетесь зарплатой? Нам нравится ваш подход. Приходите завтра.';
  let joke=paidToday?DATA.salaryJokes.find(item=>item.id===(databaseProgress?serverDay.salary:state.salaryJoke)):null;
  if (paidToday&&!joke&&!databaseProgress) {
    joke=chooseSalaryJoke();
    save();
  }
  showDialog('salary','Ежедневная зарплата',`<p>${label(message)}</p>
  ${joke?`<figure class="salary-quote note stack compact"><blockquote><p>${label(joke.text)}</p></blockquote><figcaption class="small subtle">Бухгалтерия</figcaption></figure>`:''}
  ${button(activeDayNotice?.kind==='salary'&&route.page!=='home'?'Продолжить':'Понятно','dismiss')}
  ${paidToday?'<small class="secret">Пароль: КАРТОТЕКА</small>':''}`);
}
function firstDailyEntry() {
  if (databaseProgress || !state.started || state.dayNumber===1 || state.lastSalary===state.dayNumber) return;
  state.lastSalary=state.dayNumber;
  state.earned+=30;
  chooseSalaryJoke();
  notices.push({salary:true});
  earnedFind('18');
  if (state.absence>=7) earnedFind('26');
  checkMoney();
  save();
  render(false);
}
function changeDay(pause = 1, {deferNotices = false} = {}) {
  state.dailyYesterday={score:pause===1 && state.playedToday?state.daily:null};
  if (state.dailyYesterday.score!==null) {
    state.pendingYesterday={score:state.dailyYesterday.score,day:state.dayNumber+pause,calendarDay:state.calendarDay};
  }
  state.daily=0;
  state.playedToday=false;
  state.dayNumber+=pause;
  state.calendarDay+=pause;
  state.absence=pause-1;
  save();
  if (deferNotices||route.page==='question') return;
  render(false);
  flushNotices();
}
function syncMoscowDay(deferNotices = false) {
  if (databaseProgress || storageFailed || !state) return;
  const today=moscowDay();
  const elapsed=today-state.observedMoscowDay;
  if (elapsed>0) {
    state.observedMoscowDay=today;
    changeDay(elapsed,{deferNotices});
  }
}
const activeDay=()=>databaseProgress?state.calendarDay:state.dayNumber;
const todayResult=()=>state.dayResults[activeDay()];
function modeCard(title,desc,action,id,glyph) {
  return `<button class="mode" type="button" data-action="${action}" data-id="${id}"><span class="tile-icon">${icon(glyph)}</span><span class="tile-body"><strong>${label(title)}</strong><span class="small subtle">${label(desc)}</span></span>${icon('right',true)}</button>`;
}
function home() {
  return `<div class="dashboard">
    <div class="stack">
      <section class="hero">
        <div class="hero-copy">
          <h1 class="${state.started?'desk-title':''}">${state.started?'Рабочий стол':'Исторический архив'}</h1>
          <p class="lede">${label(state.started?'Восстанавливайте биографии и узнавайте, что случилось в архиве.':'В архиве перепутались биографии. Помогите сотрудникам восстановить документы и выяснить, что произошло.')}</p>
          ${button(state.started?'Начать партию':state.tutorial?'Продолжить пролог':'Начать работу',state.started?'start':'intro',{id:state.started?'normal':state.tutorialMode ?? (state.tutorial?'':'normal'),style:'btn gold',icon:'arrow'})}
        </div>
        <div class="hero-art">${photo('workdesk-hero')}</div>
      </section>
    </div>
    <div class="stack">
      ${isPaymentAdmin && notificationPreferences ? button('Рассылки','notification-campaigns',{style:'btn secondary'}) : ''}
      ${isPaymentAdmin?button('Платежи','all-payments',{style:'btn secondary'}):''}
      ${isPaymentAdmin && firstRoundAnalytics?button('Аналитика первой партии','analytics-report',{style:'btn secondary'}):''}
      <h2>Сегодня в архиве</h2>
      ${modeCard('Игра дня',todayResult()?'Готово. Открыть итог':'Одна личность. Одно дело в день','daily','', 'calendar')}
      ${modeCard('Ежедневная зарплата',(databaseProgress?serverDay.first:state.dayNumber===1)?'Со второго календарного дня':
        (databaseProgress?serverDay.salary:state.lastSalary===state.dayNumber)?'Сегодня начислена':'К выдаче','salary','', 'clip')}
      <div class="surface stack compact">
        <h3>Восстановление архива</h3>
        <div class="ratio"><strong>${number(count(state.facts))}</strong> из ${number(count(DATA.facts))} фактов</div>
        ${meter(count(state.facts),count(DATA.facts),'Восстановлено фактов')}
      </div>
      ${vkLaunch ? button('Добавить в избранное','favorite',{style:'btn secondary favorite-action',icon:'bookmark',
        attrs:`aria-haspopup="dialog" aria-disabled="${favoritePending}"`+(favoriteSupported && !favoriteAdded ? '' : ' hidden')}) : ''}
    </div>
  </div>`;
}
function speech(card) {
  const groups=[];
  for (const line of card.lines) {
    const last=groups.at(-1);
    if (last?.person===line.speaker) last.lines.push(line.text);
    else groups.push({person:line.speaker,lines:[line.text]});
  }
  return `<div class="dialogue">${groups.map(group => {
    const profile=DATA.avatars[group.person];
    const speaker=DATA.story.characters[group.person];
    const role=group.person==='player'?'':profile?.role || speaker.role;
    return `<div class="utterance ${group.person==='player'?'player':''}">${profile?photo(profile.asset):''}
    <div class="speech"><div class="speaker"><strong>${label(profile?.name || speaker.name)}</strong>${role?`<span class="speaker-role small subtle">${label(role)}</span>`:''}</div>
      ${group.lines.map(line=>`<p>${label(line)}</p>`).join('')}
    </div></div>`;
  }).join('')}</div>`;
}
function introStep() {
  return route.page==='intro-replay' ? route.step : state.tutorial;
}

function practiceFor(card) {
  const practice = route.page==='intro-replay' ? route.practice : state.tutorialPractice;
  return practice?.[card.id] ?? {answer:null, firstError:null, hintApplied:false};
}

function savePractice(card, patch) {
  const response = {...practiceFor(card),...patch};
  if (route.page==='intro-replay') nextLocal({practice:{...route.practice,[card.id]:response}});
  else {
    state.tutorialPractice[card.id]=response;
    save(false);
    render(false);
  }
}

function trainingOptions(card, previous) {
  const {question} = card;
  const {answer, firstError, hintApplied} = practiceFor(card);
  const needsHint = question.hint && !hintApplied;
  const options = question.options.map((option,index)=>{
    if (hintApplied && index===question.exclude) return '';
    const correct = index===question.right && answer===index;
    const suggested = answer===null && index===question.right && hintApplied && question.hint==='expert';
    const wrong = firstError===index || answer===index && !correct;
    return button(option,'training-answer',{
      id:index,
      style:`option${correct?' correct':wrong?' wrong':suggested?' expert-suggestion guide-pulse':''}`,
      disabled:needsHint || answer!==null || firstError===index,
      attrs:suggested ? `aria-label="${e(option)}. Мнение эксперта: верный ответ."` : '',
    });
  }).join('');
  const feedback = answer===null ? '' : answer===question.right ? question.feedbackCorrect : question.feedbackIncorrect;
  return `<div class="options">${options}</div>
    ${needsHint ? button('Подсказки','training-hints',{style:'btn gold guide-pulse',icon:'info'}) : ''}
    ${firstError!==null && answer===null ? note('Есть вторая попытка','Выберите другой ответ.','feedback bad') : ''}
    ${feedback ? speech({lines:[{speaker:question.speaker,text:feedback}]}) : ''}
    <div class="buttons">${previous}${answer!==null?button('Дальше','intro-next'):''}</div>`;
}

function intro() {
  const step=introStep();
  const card=trainingCards[step];
  const stepLabel=`Обучение · Пролог · ${step+1} из ${trainingCards.length}`;
  const previous=step>0?button('Назад','intro-prev',{style:'btn secondary',icon:'left'}):'';
  if (card.question) return `<div class="stack">
    ${heading(card.question.text,'',stepLabel)}${trainingOptions(card,previous)}
  </div>`;
  const replay=route.page==='intro-replay';
  const end=step===trainingCards.length-1;
  const showStarterHints=end && !replay &&
    Object.entries(starterInventory).every(([id, quantity]) => state.inventory[id] === quantity);
  const finishLabel=state.tutorialMode==='day'?'К Игре дня':state.tutorialMode==='normal'?'Начать партию':'К рабочему столу';
  return `<div class="stack">${heading(card.title,'',stepLabel)}${speech(card)}
    ${showStarterHints ? note('В запасе по три подсказки каждого вида','Чтобы применить их, нажмите «Подсказки» во время вопроса.') : ''}
    <div class="buttons">${previous}
    ${button(end?(replay?'Вернуться к сюжету':finishLabel):'Дальше',end?(replay?'back':'intro-end'):'intro-next',{icon:end?'arrow':null})}</div></div>`;
}

function moveIntro(direction) {
  const step=introStep();
  const card=trainingCards[step];
  if (!trainingCards[step+direction] || (direction>0 && card.question && practiceFor(card).answer===null)) return;
  if (route.page==='intro-replay') {
    setRoute({...route,step:step+direction},true);
    return;
  }
  state.tutorial=step+direction;
  save(false);
  render(true);
}

function openTrainingHints() {
  const card=trainingCards[introStep()];
  const hint=card?.question?.hint;
  if (!hint || practiceFor(card).hintApplied) return;
  showDialog('training-hints','Обучение · Подсказки',Object.entries(hintInfo).map(([id,item])=>
    `<div class="surface stack compact"><strong>${label(item.name)}</strong>
    <p class="small subtle">${label(item.desc)}</p>
    ${button(id===hint?'Применить бесплатно':'Пока недоступно','training-hint',
      {id,disabled:id!==hint,style:id===hint?'btn gold guide-pulse':'btn secondary'})}</div>`
  ).join(''));
}

function applyTrainingHint(id) {
  const card=trainingCards[introStep()];
  if (modalKey!=='training-hints' || card?.question?.hint!==id || practiceFor(card).hintApplied) return;
  closeDialog(false);
  savePractice(card,{hintApplied:true});
  (app.querySelector('.expert-suggestion') ?? app.querySelector('[data-action="training-answer"]:enabled'))?.focus({preventScroll:true});
}

function answerTraining(id) {
  const card=trainingCards[introStep()];
  const question=card?.question;
  if (!question) return;
  const {answer,firstError,hintApplied}=practiceFor(card);
  const choice=Number(id);
  if (!Number.isInteger(choice) || choice<0 || choice>=question.options.length || answer!==null ||
      question.hint && !hintApplied || choice===question.exclude || choice===firstError) return;
  const correct=choice===question.right;
  sound.play(correct?'correct':'incorrect');
  if (!correct && question.hint==='retry' && firstError===null) {
    savePractice(card,{firstError:choice});
    announces('Есть вторая попытка. Выберите другой ответ.');
    app.querySelector('[data-action="training-answer"]:enabled')?.focus({preventScroll:true});
    return;
  }
  savePractice(card,{answer:choice});
  announces(correct?question.feedbackCorrect:question.feedbackIncorrect);
  app.querySelector('[data-action="intro-next"]')?.focus({preventScroll:true});
}
function start(mode) {
  syncMoscowDay(true);
  if (!state.started) {
    state.tutorialMode=mode;
    save(false);
    if (route.page!=='intro') go('intro');
    return;
  }
  if (!databaseProgress && mode==='day' && todayResult()) {go('result',{mode:'day',day:activeDay()});return;}
  if (databaseProgress) {
    const id = crypto.randomUUID();
    performQuizRequest(() => loadRound(id,mode), round => {
      applyDatabaseProgress(round.progress);
      Object.keys(storyProgress).forEach(lineId => syncChapters(lineId));
      if (round.result) {
        state.dayResults[round.result.day]=round.result;
        go('result',{mode:'day',day:round.result.day});
        return;
      }
      if (round.trackedFirstRound && firstRoundAnalytics?.enabled) firstRoundAnalytics.roundId=round.id;
      session={id:round.id,mode:round.mode,day:round.day,person:round.person,questions:round.questions,index:0,
        attempted:null,wrong:null,feedback:null,hints:{},removed:null};
      go('question');
    });
    return;
  }
  const questions=mode==='day'?dailyQuiz.questions(dailyPerson()):quizBank.start(state.facts, undefined, state.completedNormalRounds);
  session={mode,day:activeDay(),questions,index:0,correct:0,newPeople:0,newFacts:0,
    attempted:null,wrong:null,feedback:null,hints:{},removed:null, retryUsed:false};
  go('question');
}

async function performQuizRequest(request, apply) {
  if (quizRequestPending) return;
  retryQuizRequest = null;
  quizRequestPending = true;
  syncBanner();
  app.setAttribute('aria-busy','true');
  let result;
  try {
    result = await request();
  } catch (error) {
    const retryable = !error.status || error.status === 429 || error.status >= 500;
    if (retryable) retryQuizRequest = () => performQuizRequest(request, apply);
    const message = retryable && error.status!==429
      ? 'Не удалось загрузить данные игры. Проверьте интернет и попробуйте снова.' : error.message;
    showDialog('quiz-error','Не удалось продолжить',`<p>${label(message)}</p>${button(retryable?'Повторить':'Закрыть',retryable?'retry-quiz':'dismiss')}`);
    return;
  } finally {
    quizRequestPending = false;
    app.removeAttribute('aria-busy');
    syncBanner();
  }
  apply(result);
}
function performShop(command, apply) {
  const id = crypto.randomUUID();
  return performQuizRequest(() => quizProgress.shop(id,command), receipt => {
    applyDatabaseProgress(receipt.progress,true);
    apply(receipt);
  });
}
function question() {
  const q=currentQuestion();
  const final=session.feedback!==null;
  const day=session.mode==='day';
  const name = day ? DATA.people[session.person ?? q.person].name : '';
  return `<div class="stack">
    <div class="stack compact">
      <div class="inline spread"><span class="kicker">${day?'Игра дня':'Викторина'}</span><span class="ratio">Вопрос ${session.index+1} из ${session.questions.length}</span></div>
      ${meter(session.index+(final?1:0),session.questions.length,'Вопросы в текущей партии')}
    </div>
    <div class="surface prompt stack compact">${name?`<span class="kicker">${label(name)}</span>`:''}<h1>${label(q.text)}</h1></div>
    <div class="options" aria-label="Варианты ответа">
      ${q.options.map((text,i) => {
        const correct=final && session.feedback.correct && q.right===i;
        const suggested=!final && session.hints.expert && q.right===i;
        const wrong=(session.wrong===i || (final && session.attempted===i && q.right!==i));
        const removed=session.removed===i;
        const status=correct?'Верно':wrong?'Ошибка':removed?'Исключён':suggested?'Мнение эксперта':'';
        return `<button type="button" class="option ${correct?'correct':wrong?'wrong':removed?'removed':suggested?'expert-suggestion':''}" data-action="answer" data-id="${i}" ${final||removed||wrong?'disabled':''}><span aria-hidden="true" class="tag">${['А','Б','В','Г'][i]}</span><span>${label(text)}</span>${status?`<strong>${status}</strong>`:''}</button>`;
      }).join('')}
    </div>
    ${final?note(session.feedback.title,session.feedback.text,`feedback ${session.feedback.correct?'good':'bad'}`):session.rewardRetry?note('Есть вторая попытка','Выберите другой ответ.','feedback bad'):session.hints.retry?note('Право на ошибку активно','') : ''}
    <div class="question-controls">
    ${final?button(session.index+1===session.questions.length?'К результатам':'Следующий вопрос','question-next',{icon:'arrow'}):
    !day?button('Подсказки','hints',{style:'btn secondary',icon:'info'}):''}
    </div>
  </div>`;
}
function answer(index) {
  syncMoscowDay();
  const q=currentQuestion();
  if (!Number.isInteger(index) || index<0 || index>=q.options.length || session.feedback || index===session.removed || index===session.wrong) return;
  if (databaseProgress) {
    performQuizRequest(() => quizProgress.answer(session.id,session.index,index), receipt => {
      applyDatabaseProgress(receipt.progress,true);
      if (receipt.retryAttempt) {
        session.wrong=index;
        session.rewardRetry=true;
        sound.play('incorrect');
        save();
        render(false);
        announces('Есть вторая попытка');
        flushNotices();
        return;
      }
      session.attempted=index;
      session.feedback=receipt.feedback;
      session.finished=Boolean(receipt.result);
      if (receipt.result?.mode==='day') state.dayResults[receipt.result.day]=receipt.result;
      q.right=receipt.right ?? q.right;
      sound.play(receipt.feedback.correct?'correct':'incorrect');
      checkProgress(receipt.person);
      save();
      render(false);
      app.querySelector('[data-action="question-next"]')?.focus({preventScroll:true});
      announces(receipt.feedback.title);
      flushNotices();
    });
    return;
  }
  const isRight=q.right===index;
  sound.play(isRight?'correct':'incorrect');
  const discoveredNow=!state.discovered[q.person];
  if (discoveredNow) {state.discovered[q.person]=true;session.newPeople++;}
  if (!isRight && session.hints.retry && !session.retryUsed) {
    session.retryUsed=true;
    session.wrong=index;
    session.rewardRetry=true;
    earnedFind('10');
    checkProgress(q.person);
    save();
    render(false);
    announces('Есть вторая попытка');
    return;
  }
  session.attempted=index;
  let firstFact=false;
  if (isRight) {
    session.correct++;
    if (!state.facts[q.fact]) {
      state.facts[q.fact]=true;
      session.newFacts++;
      firstFact=true;
    }
    if (session.hints.retry && !session.retryUsed) earnedFind('20');
  } else earnedFind(session.mode==='day'?'27':'10');
  checkProgress(q.person);
  const fact=DATA.facts[q.fact];
  session.feedback={correct:isRight,title:isRight?(firstFact?'Факт восстановлен':'Верно · факт уже известен'):'Факт не восстановлен',
    text:isRight?`${DATA.people[q.person].name} · ${displayField(fact.field)}: ${fact.value}`:discoveredNow?'В коллекции появилась новая карточка.':'Попробуйте следующий вопрос.'};
  if (session.index+1===session.questions.length) commitResult();
  save();
  render(false);
  app.querySelector('[data-action="question-next"]')?.focus({preventScroll:true});
  announces(session.feedback.title);
  flushNotices();
}
function endQuestion() {
  if (!session.feedback) return;
  if (session.index+1 < session.questions.length) {
    Object.assign(session,{index:session.index+1,attempted:null,wrong:null,feedback:null,hints:{},removed:null,retryUsed:false,rewardRetry:false});
    render(true);
    return;
  }
  revealResult();
}
function commitResult() {
  if (session.finished) return;
  const result={mode:session.mode,day:session.day, answered:session.questions.length, correct:session.correct,
    reward:session.correct*10, bonus:session.mode==='day'?50:0, fresh:session.newFacts,newPeople:session.newPeople};
  state.earned+=result.reward+result.bonus;
  state.reputation+=result.correct;
  state.daily+=result.correct;
  state.playedToday=true;
  if (result.mode==='day') {state.dayResults[session.day]=result;earnedFind('19');}
  if (result.mode==='normal') {
    state.lastNormalResult=result;
    state.completedNormalRounds++;
  }
  checkMoney();
  session.finished=true;
}
function revealResult() {
  const {mode,day}=session;
  session=null;
  setRoute({page:'result',mode,day},true);
  notificationOfferRound=getResult()?.roundId;
  flushNotices();
}
function exitConfirm() {
  showDialog('exit','Завершить досрочно?',`<p>${label('Обнаруженные личности и открытые факты сохранятся. Скрепки и очки за незавершённую партию сгорят. В следующий раз начнётся новая попытка.')}</p><div class="buttons">${button('Продолжить игру','dismiss',{style:'btn secondary'})}${button('Выйти','exit',{style:'btn danger'})}</div>`);
}
function exitParty() {
  closeDialog(false);
  const leave = () => {
    session=null;
    history.back();
    setTimeout(flushNotices,100);
  };
  if (!databaseProgress) {leave();return;}
  performQuizRequest(() => quizProgress.abandon(session.id), result => {
    applyDatabaseProgress(result.progress);
    if (result.finished) {
      if (result.result?.mode==='day') state.dayResults[result.result.day]=result.result;
      revealResult();
    }
    else leave();
  });
}
function daily() {
  syncMoscowDay(true);
  if (!state.started) {start('day');return;}
  const open = () => {
    dailyLinkPending = false;
    if (todayResult()) {go('result',{mode:'day',day:activeDay()});return;}
    go('daily');
    flushNotices();
  };
  if (!databaseProgress) {open();return;}
  return performQuizRequest(quizProgress.load,progress => {applyDatabaseProgress(progress);open();});
}
const vkCancelled = error => error?.error_type === 'client_error' && error.error_data?.error_code === 4;
async function sendSocialMethod(method, params) {
  const bridge = window.vkBridge;
  try {
    if (await bridge?.supportsAsync?.(method)) return {data:await bridge.send(method,params)};
  } catch (error) {
    if (vkCancelled(error)) return {cancelled:true};
  }
  return {};
}
const publicationMethods = {post:'VKWebAppShowWallPostBox',story:'VKWebAppShowStoryBox'};
function showShareOptions(link, title = 'Поделиться', includeResult = false) {
  showDialog('share',title,`<div class="stack compact" data-share-link="${e(link)}">
    <div class="buttons">${button('Поделиться в VK','share-vk')}
      ${button('Скопировать ссылку','copy-link',{style:'btn secondary'})}</div>
    ${includeResult ? `<div class="buttons" data-publications hidden>
      ${button('Создать пост','publish-result',{id:'post',style:'btn secondary',attrs:'hidden'})}
      ${button('Добавить в историю','publish-result',{id:'story',style:'btn secondary',attrs:'hidden'})}
    </div>` : ''}
    <p class="small" role="status" hidden></p>
    <label class="field" hidden>Ссылка<input type="url" value="${e(link)}" readonly></label>
  </div>`);
  if (includeResult) {
    const publications = modal.querySelector('[data-publications]');
    for (const control of publications.querySelectorAll('[data-action="publish-result"]')) {
      const support = window.vkBridge?.supportsAsync?.(publicationMethods[control.dataset.id]);
      void support?.then(supported => {
        if (supported && publications.isConnected) {
          control.hidden = false;
          publications.hidden = false;
        }
      }).catch(() => {});
    }
  }
}
async function publishResult(format) {
  const method = Object.hasOwn(publicationMethods,format) && publicationMethods[format];
  const options = modal.querySelector('[data-share-link]');
  if (!method || !options || modalKey !== 'share' || options.getAttribute('aria-busy') === 'true' ||
      route.page !== 'result' || options.querySelector(`[data-id="${format}"]`)?.hidden !== false) return;
  const result = getResult();
  if (!result) return;
  const originalRoute = route;
  const link = options.dataset.shareLink;
  const content = describeResult(result);
  const failure = format === 'story' ? 'Не удалось открыть редактор историй VK.' : 'Не удалось открыть редактор постов VK.';
  let editorRequested = false;
  options.setAttribute('aria-busy','true');
  try {
    const params = format === 'post' ? {message:content.message,attachments:link} : {
      background_type:'image',
      blob:await makeStoryImage(content,DATA.images['workdesk-hero']),
      attachment:{type:'url',text:'open',url:link},
    };
    if (!options.isConnected || modalKey !== 'share' || route !== originalRoute) return;
    // A web client may not report cancellation, so the game leaves its own dialog first.
    closeDialog(false);
    editorRequested = true;
    await window.vkBridge.send(method,params);
  } catch (error) {
    if (vkCancelled(error) || route !== originalRoute) return;
    let current = options;
    if (editorRequested) {
      if (modal.open) return;
      showShareOptions(link,'Поделиться',true);
      current = modal.querySelector('[data-share-link]');
    } else if (!options.isConnected || modalKey !== 'share') {
      return;
    }
    const status = current.querySelector('[role="status"]');
    status.hidden = false;
    status.textContent = failure;
  } finally {
    options.removeAttribute('aria-busy');
  }
}
async function shareOption(action) {
  const options = modal.querySelector('[data-share-link]');
  if (modalKey !== 'share' || !options || options.getAttribute('aria-busy') === 'true') return;
  options.setAttribute('aria-busy','true');
  const link = options.dataset.shareLink;
  const status = options.querySelector('[role="status"]');
  const manualLink = options.querySelector('input');
  try {
    if (action === 'share') {
      const reply = await sendSocialMethod('VKWebAppShare',{link});
      if (!options.isConnected || modalKey !== 'share') return;
      if (reply.data != null || reply.cancelled) closeDialog(false);
      else {
        status.hidden = false;
        status.textContent = 'Не удалось открыть окно VK. Можно скопировать ссылку.';
      }
      return;
    }
    const reply = await sendSocialMethod('VKWebAppCopyText',{text:link});
    let copied = reply.data?.result === true;
    if (!options.isConnected || modalKey !== 'share') return;
    if (!copied && navigator.clipboard?.writeText) {
      try {await navigator.clipboard.writeText(link); copied = true;} catch {}
    }
    if (!options.isConnected || modalKey !== 'share') return;
    status.hidden = false;
    status.textContent = copied ? 'Ссылка скопирована.' : 'Скопируйте ссылку из поля ниже.';
    manualLink.parentElement.hidden = copied;
    if (!copied) {manualLink.focus(); manualLink.select();}
  } finally {
    options.removeAttribute('aria-busy');
  }
}
let invitePending = false;
function inviteButton() {
  return button('Пригласить друга','invite',{style:'btn secondary',disabled:!vkLaunch,attrs:'aria-haspopup="dialog"'});
}

async function inviteFriend() {
  if (!vkLaunch || !['result','ratings'].includes(route.page) || invitePending) return;
  invitePending = true;
  const origin = route;
  try {
    const reply = await sendSocialMethod('VKWebAppShowInviteBox');
    if (reply.data == null && !reply.cancelled && route === origin && !modal.open &&
        app.querySelector('[data-action="invite"]')) {
      showShareOptions(gameVkUrl,'Пригласить друга');
    }
  } finally {
    invitePending = false;
  }
}
function updateFavoriteButton() {
  const control = app.querySelector('[data-action="favorite"]');
  if (!control) return;
  const focused = document.activeElement === control;
  control.hidden = !favoriteSupported || favoriteAdded;
  control.setAttribute('aria-disabled',String(favoritePending));
  if (focused && control.hidden) app.querySelector('#main')?.focus({preventScroll:true});
}
const favoriteSessionKey = () => storageKey+'-favorite-launch';
async function prepareFavoriteButton() {
  if (!vkLaunch || favoriteAdded) return;
  try {
    favoriteAdded = Boolean(favoriteLaunch && sessionStorage.getItem(favoriteSessionKey()) === favoriteLaunch);
  } catch {}
  if (favoriteAdded) return;
  try {favoriteSupported = await window.vkBridge?.supportsAsync?.(favoriteMethod) === true;} catch {}
  updateFavoriteButton();
}
async function addFavorite() {
  if (route.page !== 'home' || !favoriteSupported || favoriteAdded || favoritePending) return;
  favoritePending = true;
  updateFavoriteButton();
  try {
    const {data,cancelled} = await sendSocialMethod(favoriteMethod);
    if (data?.result === true) {
      favoriteAdded = true;
      try {
        if (favoriteLaunch) sessionStorage.setItem(favoriteSessionKey(),favoriteLaunch);
      } catch {}
      announces('Игра добавлена в избранное.');
    } else if (!cancelled && route.page === 'home') {
      announces('Не удалось добавить игру в избранное. Попробуйте ещё раз.');
    }
  } finally {
    favoritePending = false;
    updateFavoriteButton();
  }
}
function dayIntro() {
  const person=DATA.people[dailyPerson()];
  return `<div class="stack">${heading('Игра дня','Сегодня все вопросы об одной личности. Задание обновится в 00:00 МСК.')}
  <div class="surface stack"><h2>${label(person.name)}</h2><p>${person.facts.length} ${({one:'вопрос',few:'вопроса',many:'вопросов'})[paperclipCount.select(person.facts.length)]} · 50 скрепок за завершение</p>
    ${button('Открыть дело','start',{id:'day',icon:'arrow'})}</div></div>`;
}
const getResult = (location = route) => location.mode==='day'?state.dayResults[location.day??activeDay()]:state.lastNormalResult;
let offer;
const pendingKey = id => storageKey+'-reward-'+id;
function adOffer(r) {
  if (!databaseProgress || document.body.dataset.platform!=='vk' || !r.roundId) return '';
  if (r.adBonus) return '<p>Скрепки удвоены.</p>';
  if (offer?.id!==r.roundId || Date.now()-offer.time>60000 && !quizRequestPending && !offer.ticket) {
    const item=offer={id:r.roundId,result:r,time:Date.now()};
    try { item.ticket=localStorage.getItem(pendingKey(item.id)); } catch {}
    let checked=Promise.resolve();
    if (!item.ticket && r.reward+r.bonus>0) checked=available(window.vkBridge,'reward').then(ok=>{
      item.reward=ok;
      const slot=document.getElementById('reward-slot');
      if (slot && !quizRequestPending && offer===item && getResult()?.roundId===item.id) slot.innerHTML=rewardButton(r);
    });
    if (!item.ticket && state.adRounds>=3)
      checked.then(()=>available(window.vkBridge,'interstitial')).then(ok=>{item.inter=ok;});
  }
  return '<div id="reward-slot" aria-live="polite">'+rewardButton(r)+'</div>';
}
function rewardButton(r) {
  if (offer.ticket) return button('Завершить начисление скрепок','double');
  return offer.reward ? button('Удвоить скрепки за рекламу (+'+(r.reward+r.bonus)+')','double') : '';
}
function doubleReward() {
  const r=getResult(), item=offer;
  if (route.page!=='result' || item?.id!==r?.roundId || r.adBonus || !(item.ticket || item.reward)) return;
  performQuizRequest(async()=>{
    if (!item.ticket) {
      const grant=await quizProgress.ad(item.id,'reward');
      if (grant.result) return grant;
      if (!grant.ticket || document.hidden) return null;
      if (Date.now()-item.time>60000 && !await available(window.vkBridge,'reward')) return null;
      if (document.hidden || !await displayAd(window.vkBridge,'reward')) return null;
      item.ticket=grant.ticket;
      try { localStorage.setItem(pendingKey(item.id),item.ticket); } catch {}
    }
    return quizProgress.ad(item.id,'reward',item.ticket);
  },receipt=>{
    if (receipt) {
      try { localStorage.removeItem(pendingKey(item.id)); } catch {}
      applyDatabaseProgress(receipt.progress,true);
      if (r.mode==='day') state.dayResults[r.day]=receipt.result;
      save();
    } else {
      item.reward=false;
      item.time=Date.now();
      showDialog('ad-unavailable','Просмотр не состоялся','<p>Обычная награда сохранена.</p>'+button('Закрыть','dismiss'));
    }
    render();
    flushNotices();
  });
}
async function loadRound(id,mode) {
  const home=route.page==='home';
  const r=home ? offer?.result : route.page==='result' && getResult();
  if (mode!=='normal' || !r || !offer?.inter || offer.id!==r.roundId || r.adBonus ||
      offer.ticket || Date.now()-offer.time>60000 || document.hidden) return quizProgress.start(id,mode);
  offer.inter=false;
  const slot=home ? app.querySelector('[data-action=start]') : document.getElementById('reward-slot');
  const previous=slot?.innerHTML;
  if (!slot) return quizProgress.start(id,mode);
  slot.textContent='Загружаем следующую партию…';
  slot.scrollIntoView({block:'center'});
  try {
    const grant=await quizProgress.ad(r.roundId,'interstitial').catch(()=>null);
    const [next,shown]=await Promise.allSettled([quizProgress.start(id,mode),
      grant?.ticket && !document.hidden && displayAd(window.vkBridge,'interstitial')]);
    if (shown.value) {
      const receipt=await quizProgress.ad(r.roundId,'interstitial',grant.ticket).catch(()=>null);
      if (receipt && next.value) next.value.progress=receipt.progress;
    }
    if (next.status==='rejected') throw next.reason;
    return next.value;
  } finally { slot.innerHTML=home ? previous : rewardButton(r); }
}
function results() {
  const r=getResult();
  if (!r) return note('Пока нет результата','Начните партию на рабочем столе.')+button('К рабочему столу','home');
  const nextDay = r.mode==='day' && route.day!=null && route.day < activeDay();
  const subtitle = r.mode==='day'?(nextDay?'Вчерашнее задание выполнено. Новая игра дня уже открыта.':'Задание выполнено. Следующее откроется в 00:00 МСК.'):'Скрепки и очки начислены.';
  return `<div class="stack">${heading(r.mode==='day'?'Итог Игры дня':'Итог партии',subtitle)}
   <div class="surface stack"><div class="stats">
     <div class="stat"><b>${r.correct}/${r.answered}</b><span>Верные ответы</span></div>
     <div class="stat"><b>+${r.reward+r.bonus+(r.adBonus||0)}</b><span>Скрепки</span></div>
     <div class="stat"><b>+${r.fresh}</b><span>Новые факты</span></div></div>
     <p class="small subtle">${label(`+${r.correct} к репутации · +${r.correct} к настрою дня · новых личностей: ${r.newPeople}`)}${r.bonus?'<br>Включена премия 50 скрепок.':''}</p>
   </div>
   ${adOffer(r)}
   ${nextDay?button('Открыть новую Игру дня','daily',{icon:'arrow'}): ''}
   <div class="buttons">${r.mode==='normal'?button('Ещё партия','start',{id:'normal'}):button('К рабочему столу','home',{style:nextDay?'btn secondary':'btn primary'})}
   ${button('Открыть коллекцию','root',{id:'collection',style:'btn secondary'})}</div>
   ${r.mode==='normal'?button('К рабочему столу','home',{style:'btn secondary',icon:'archive'}):''}
   ${vkLaunch ? `<div class="social-buttons">
     ${button('Поделиться','share-result',{style:'btn secondary',attrs:'aria-haspopup="dialog"'})}
     ${inviteButton()}
   </div>` : ''}</div>`;
}
function hints() {
  if (!session || session.mode==='day') return;
  const body=Object.entries(hintInfo).map(([id, item])=>{
    const left=state.inventory[id];
    const applied=session.hints[id];
    return `<div class="surface stack compact"><h3>${label(item.name)}</h3><p class="small subtle">${label(item.desc)}</p>
      ${button(applied?'Уже применено':left?`Применить · в запасе ${left}`:`Купить и применить · ${amount(item.now)}`,'hint',{id,disabled:applied,style:'btn secondary'})}</div>`;
  }).join('');
  showDialog('hints','Подсказки',`<p class="small subtle">${label('Покупка подсказок в игре стоит дороже на 50%, чем в магазине. Хоть где-то должна быть бюрократия.')}</p><div class="stack compact">${body}</div>`);
}
function applyHint(id, bought) {
  if (!session || session.mode==='day' || session.feedback || session.hints[id]) return;
  const q=currentQuestion();
  if (databaseProgress) {
    const command = { kind:bought?'rush':'apply', hint:id, roundId:session.id, position:session.index };
    return performShop(command, receipt => {
      session.hints[id]=true;
      if (id==='exclude') session.removed=receipt.removed;
      if (id==='expert') q.right=receipt.right;
      showAppliedHint(id);
    });
  }
  if (bought) {
    if (!spend(hintInfo[id].now)) return;
    earnedFind('14');
  } else state.inventory[id]--;
  session.hints[id]=true;
  if (id==='exclude') session.removed=q.options.findIndex((value,i)=>i!==q.right && i!==session.wrong);
  showAppliedHint(id);
}
function showAppliedHint(id) {
  save();
  closeDialog(false);
  render(false);
  announces(`Применено: ${hintInfo[id].name}`);
  flushNotices();
}
function buyHint(id) {
  if (databaseProgress) return performShop({kind:'buy',hint:id},finishPurchase);
  if (!spend(hintInfo[id].before)) return;
  state.inventory[id]++;
  finishPurchase();
}
function finishPurchase() {
  save();
  closeDialog(false);
  render(false);
  flushNotices();
}

function categoryTile(category, image, seen, restored, total, interactive = true) {
  const contents = `<span class="tile-icon"><img src="${image}" alt=""></span>
    <span class="tile-body"><strong>${label(category)}</strong>
      <span class="small">Обнаружено ${seen}/${total} · восстановлено ${restored}/${total}</span></span>
    ${meter(seen,total,`Обнаружено в категории ${category}`)}`;
  return interactive
    ? `<button type="button" class="tile category-tile" data-action="category" data-id="${e(category)}">${contents}</button>`
    : `<div class="tile category-tile">${contents}</div>`;
}

function collectionTrainingProduct() {
  return {2:'fact',3:'all'}[collectionTrainingProgress().step];
}

function collectionTrainingProgress() {
  return route.trainingReplay ? route : state.collectionTraining;
}

function canPracticeResearch() {
  const product=collectionTrainingProduct();
  const {restored}=collectionTrainingProgress();
  return route.page==='collection' && (route.trainingReplay || !state.trainingCompleted.collection) &&
    (product==='fact' && restored===0 || product==='all' && restored===1);
}

function collectionTrainingDossier(person, restored, controls = '', selection = false) {
  const firstFact=collectionTrainingProgress().firstFact ?? 0;
  const facts=person.facts.map(([field,value],index)=>{
    const visible=restored===person.facts.length || (restored===1 && index===firstFact);
    return personFact(field,visible?value:null,selection?{
      id:index,pressed:route.trainingFact===index,action:'collection-training-fact',
    }:null);
  }).join('');
  return dossier(person.id,person.name,person.portrait,restored,person.facts.length,facts,controls);
}

function collectionTraining() {
  const {step,restored}=collectionTrainingProgress();
  const {category,icon:categoryIcon,cards,houdini,robertHoudin}=collectionLesson;
  const last=step===cards.length-1;
  const visibleFacts=step===2?Math.min(restored,1):restored;
  const canResearch=canPracticeResearch();
  const active=route.trainingResearch && canResearch;
  const product=collectionTrainingProduct();
  const selectingFact=active && product==='fact';
  const factSelected=Number.isInteger(route.trainingFact);
  const research=active? `<div class="research-controls" role="group" aria-label="Учебное исследование">
    ${selectingFact?`<p class="small subtle">${factSelected?'Факт выбран.':'Выберите закрытый факт для справки.'}</p>`:''}
    ${Object.entries(researchProducts).map(([id,item])=>button(id===product?`${item.name} · бесплатно`:item.name,'collection-training-research',{
      id,style:id===product?'btn gold':'btn secondary',disabled:id!==product || (selectingFact && !factSelected),
    })).join('')}</div>` : canResearch ? button('Исследовать','collection-training-open',{
      style:'person-research training-target',attrs:'aria-expanded="false"',
    }) : '';
  const example=step===0 ? `<div class="categories">${categoryTile(category,categoryIcon,1,1,2,false)}</div>` :
    step<4 ? `<section class="stack compact" aria-label="Учебная категория «Фокусники»">
      <h2>${label(category)}</h2>
      <div class="person-grid">${collectionTrainingDossier(houdini,houdini.facts.length)}
      ${step>1 ? collectionTrainingDossier(robertHoudin,visibleFacts,research,selectingFact) : ''}</div></section>` : '';
  return `<div class="stack collection-training">${heading('Коллекция','',`Обучение · ${step+1} из ${cards.length}`)}
    ${speech({lines:cards[step]})}
    ${example}
    <div class="buttons">
      ${step>0?button('Назад','collection-training-prev',{style:'btn secondary',icon:'left'}):''}
      ${button(last?(route.trainingReplay?'К сюжету':'К коллекции'):'Дальше','collection-training-next',{icon:last?'arrow':null,disabled:canResearch})}
    </div></div>`;
}

function moveCollectionTraining(direction) {
  if (route.page!=='collection' || (!route.trainingReplay && state.trainingCompleted.collection) ||
      (direction>0 && canPracticeResearch())) return;
  const step=collectionTrainingProgress().step+direction;
  if (step<0) return;
  if (step===collectionLesson.cards.length) return finishSectionTraining('collection');
  if (route.trainingReplay) return setRoute({...route,step,trainingResearch:false,trainingFact:null},true);
  state.collectionTraining.step=step;
  save(false);
  setRoute({page:'collection'},true);
}

function openCollectionTrainingResearch() {
  if (!canPracticeResearch()) return;
  nextLocal({trainingResearch:true});
  app.querySelector('[data-action="collection-training-fact"], [data-action="collection-training-research"]:enabled')?.focus();
}

function selectCollectionTrainingFact(id) {
  const index=Number(id);
  if (!canPracticeResearch() || !route.trainingResearch || collectionTrainingProduct()!=='fact' ||
      !Number.isInteger(index) || !collectionLesson.robertHoudin.facts[index]) return;
  nextLocal({trainingFact:index},'collection-training-fact');
}

function applyCollectionTrainingResearch(product) {
  if (!canPracticeResearch() || !route.trainingResearch || product!==collectionTrainingProduct()) return;
  if (product==='fact' && !Number.isInteger(route.trainingFact)) return;
  const patch=product==='fact'
    ? {restored:1,firstFact:route.trainingFact}
    : {restored:collectionLesson.robertHoudin.facts.length};
  if (!route.trainingReplay) {
    Object.assign(state.collectionTraining,patch);
    save(false);
  }
  nextLocal({...(route.trainingReplay ? patch : {}),trainingResearch:false,trainingFact:null});
  announces(product==='fact'?'Выбранный факт восстановлен.':'Открыты все факты.');
  app.querySelector('[data-action="collection-training-next"]')?.focus();
}

function collection() {
  if (route.trainingReplay || !state.trainingCompleted.collection) return collectionTraining();
  const current=route.tab || 'people';
  const gallery=`<div class="gallery" aria-label="30 архивных находок">${Object.entries(DATA.finds).map(([id,item])=>
    state.finds[id]?`<div class="find-slot"><button type="button" class="find" data-action="find" data-id="${id}" aria-describedby="find-rule-${id}">${photo(id)}<strong>${label(item.title)}</strong></button><span class="find-rule" id="find-rule-${id}" role="tooltip">${label(item.rule)}</span></div>`:
      `<button type="button" class="find" aria-label="Находка ещё не открыта" disabled>?</button>`).join('')}</div>`;
  const categories=`<div class="categories">${DATA.categories.map(category=>{
    const ids=Object.entries(DATA.people).filter(([id,p])=>p.category===category);
    const seen=ids.filter(([id])=>state.discovered[id]).length;
    const restored=ids.filter(([id,p])=>isComplete(p)).length;
    return categoryTile(category,DATA.images[DATA.categoryIcons[category]],seen,restored,ids.length);
  }).join('')}</div>`;
  const controls=tabs([['people','Личности'],['finds','Находки']],current,'collection-tab','Раздел коллекции');
  const foundCount=count(state.finds);
  const collectionControls=current==='finds'?`<div class="inline collection-controls">${controls}
    <span class="ratio" aria-label="Открыто находок: ${foundCount} из 30">${foundCount}/30</span></div>`:controls;
  return `<div class="stack">${sectionHeading('Коллекция',collectionControls)}
    ${current==='finds'?gallery:categories}</div>`;
}
function personFact(field, value, select = null) {
  if (value!==null) return `<li class="person-fact"><strong>${label(field)}</strong><span>${label(value)}</span></li>`;
  const locked=`<strong>${label(field)}</strong><span class="masked-fact"><span class="visually-hidden">Факт закрыт</span>${icon('lock',true)}<span class="mask" aria-hidden="true"></span></span>`;
  return select
    ? `<li class="person-fact fact-choice"><button type="button" class="fact-select" data-action="${select.action ?? 'select-fact'}" data-id="${select.id}" aria-pressed="${select.pressed}">${locked}</button></li>`
    : `<li class="person-fact">${locked}</li>`;
}
function dossier(id, name, portrait, restored, total, facts, controls) {
  return `<article class="person-card" aria-labelledby="card-${id}">
    <div class="person-portrait" aria-hidden="true"><img src="${portrait}" loading="lazy" alt=""></div>
    <div class="person-profile"><h2 id="card-${id}" tabindex="-1">${label(name)}</h2>
      <p class="small subtle">Факты ${restored}/${total}</p>
      <ul class="person-facts" id="person-facts-${id}">${facts}</ul>
      ${controls}
    </div></article>`;
}
function personCard(id, person) {
  const restored=factsRestored(person);
  const complete=isComplete(person);
  const active=route.researchPerson===id&&!complete;
  const facts=person.facts.map(fid=>{
    const fact=DATA.facts[fid];
    return personFact(displayField(fact.field),state.facts[fid]?fact.value:null,active?{id:fid,pressed:route.fact===fid}:null);
  }).join('');
  const controls=Object.entries(researchProducts).map(([key,item])=>{
    const tipId=`research-tip-${id}-${key}`;
    const disabled=key==='fact'&&!route.fact;
    return tooltip(tipId,item.hint,button(`${item.name} · ${amount(item.price)}`,'research',{
      id:key,style:'btn secondary',attrs:`aria-describedby="${tipId}"${disabled?' aria-disabled="true"':''}`,
    }));
  }).join('');
  const research=active?`<div class="research-controls" id="research-${id}"><p class="small subtle">${route.fact?'Факт выбран.':'Выберите закрытый факт для справки.'}</p>${controls}
        ${button('Закрыть исследование','toggle-research',{id,style:'person-research',attrs:'aria-expanded="true"'})}</div>`:
        complete?'':button('Исследование','toggle-research',{id,style:'person-research',attrs:`aria-label="Исследование: ${e(person.name)}" aria-expanded="false"`});
  return dossier(id,person.name,DATA.images[id],restored,person.facts.length,facts,research);
}
function category() {
  const people=Object.entries(DATA.people).filter(([id,p])=>p.category===route.id);
  const shown=people.filter(([id,p])=>state.discovered[id] && (route.tab!=='full'||isComplete(p)));
  const seen=people.filter(([id])=>state.discovered[id]);
  const hidden=people.length-seen.length;
  const full=seen.filter(([id,p])=>isComplete(p)).length;
  const summary=`Обнаружено ${seen.length} из ${people.length} · восстановлено ${full} из ${people.length}`;
  const controls=tabs([['all','Обнаружено'],['full','Восстановлено']],route.tab||'all','category-tab','Показать личности');
  return `<div class="stack">${sectionHeading(route.id,controls,summary,'Назад к категориям')}
   ${shown.length?`<div class="person-grid">${shown.map(([id,p])=>personCard(id,p)).join('')}</div>`:
   note(route.tab==='full'?'Нет полностью восстановленных досье':'Пока никого не обнаружили',route.tab==='full'?'Заполните все факты о личности.':'Карточки появляются по мере игры.')}
   ${route.tab!=='full'&&hidden?note(`Скрытых карточек: ${hidden}`,''):''}</div>`;
}
function selectedResearch(kind) {
  const item=researchProducts[kind];
  const person=DATA.people[route.researchPerson];
  if (route.page!=='category'||!item||!person||person.category!==route.id||!state.discovered[route.researchPerson]) return;
  const remaining=person.facts.filter(id=>!state.facts[id]);
  const ids=kind==='all'?remaining:remaining.filter(id=>id===route.fact);
  if (ids.length) return {item,person,ids};
}
function research(kind) {
  const selection=selectedResearch(kind);
  if (!selection) return;
  const {item,person,ids}=selection;
  const description=kind==='all'?item.hint:`Откроет факт «${displayField(DATA.facts[ids[0]].field)}» в карточке «${person.name}».`;
  purchaseDialog(item.name,description,item.price,'buy-research',kind);
}
function buyResearch(kind) {
  const selection=selectedResearch(kind);
  if (!selection) return;
  const personId=route.researchPerson;
  const completePurchase = () => {
    checkProgress(personId);
    save();
    closeDialog(false);
    nextLocal({fact:null,researchPerson:isComplete(selection.person)?null:personId});
    app.querySelector(`#card-${personId}`)?.focus({preventScroll:true});
    announces(kind==='all'?'Оставшиеся факты восстановлены.':'Факт восстановлен.');
    flushNotices();
  };
  if (databaseProgress) return performShop({kind:'research',product:kind,personId,fact:selection.ids[0]},completePurchase);
  if (!spend(selection.item.price)) return;
  for (const id of selection.ids) state.facts[id]=true;
  earnedFind(kind==='all'?'15':'16');
  completePurchase();
}
function storyTraining() {
  const lines = [
    {speaker:'zinaida',text:'О, новенький! Слышала, слышала. Может, хоть вы доберётесь до хлама в моей кладовке — сил моих больше нет. Да вы не пужайтесь! У нас тут много всего происходит, но склоки только у меня с Николушкой бывают.'},
    {speaker:'zinaida',text:'Вы уже могли видеть игровые диалоги. Так вот все они хранятся здесь. Даже рассортированы по историям. Так будет проще понять, что здесь происходит. А происходит… Ох, голова кругом!'},
  ];
  return `<div class="stack reading-layout">${heading('Сюжет','','Обучение')}${speech({lines})}
    <div class="buttons">${button(route.trainingReplay?'К сюжету':'К сюжетным линиям','story-training-end',{icon:'arrow'})}</div></div>`;
}

function story() {
  if (route.trainingReplay || !state.trainingCompleted.story) return storyTraining();
  const open=count(state.openChapters);
  const prologueStatus=state.started?'Пролог · перечитать':state.tutorial?'Пролог · продолжить':'Пролог · начать';
  const finaleStatus=state.finaleRead?'Финал · перечитать':'Финал · готов к чтению';
  return `<div class="stack">${heading('Сюжет','Десять историй о том, что случилось в архиве.')}
    <div class="chapter-grid">
    ${listItem(DATA.story.prologue.title,prologueStatus,state.started?'read-prologue':'intro','','story')}
    ${Object.entries(sectionTraining).map(([page,section])=>
      listItem(`Обучение · ${titleFor(page)}`,state.trainingCompleted[section]?'Повторить':'Начать',
        'section-training',page,'story')).join('')}
    ${DATA.story.storylines.map(line=>{
      const opened=line.chapters.filter(ch=>state.openChapters[ch.id]).length;
      return listItem(line.title,`${storyProgress[line.id].category} · открыто ${opened}/30`,'line',line.id,'story');
    }).join('')}
    ${state.finaleAvailable||state.finaleRead?listItem('Общий финал',finaleStatus,'finale','',state.finaleRead?'check':'story'):
    `<div class="list-item chapter-locked"><span class="tile-icon">${icon('lock')}</span><span class="tile-body"><strong>Общий финал</strong><span class="small">Откроется, когда вы восстановите все факты основной базы.</span></span></div>`}
    </div>
    ${!open?'<p class="small subtle">Открытые главы появятся по мере работы с архивом.</p>':''}</div>`;
}
function storyLine() {
  const line=selectedLine();
  const {category,step}=storyProgress[line.id];
  const requirement=step===1?'за каждую полностью открытую личность':'за каждые две полностью открытые личности';
  return `<div class="stack">${heading(line.title,`Открыто ${line.chapters.filter(ch=>state.openChapters[ch.id]).length} из 30 глав`)}
    <p class="small subtle">${label(`Категория «${category}». Новая глава ${requirement}.`)}</p>
    <div class="chapter-grid">${line.chapters.map(ch=>state.openChapters[ch.id]?
    listItem(`Глава ${ch.number}. ${ch.title}`,state.readChapters[ch.id]?'Прочитано':'Новая глава','chapter',ch.id,state.readChapters[ch.id]?'check':'story'):
    `<div class="list-item chapter-locked"><span>Глава ${ch.number}</span><span class="inline small">${icon('lock',true)} Закрыта</span></div>`).join('')}</div></div>`;
}
const allChapters = Object.fromEntries(DATA.story.storylines.flatMap(line=>line.chapters.map((ch,index)=>
  [ch.id,{...ch,line:line.title,nextId:line.chapters[index+1]?.id}])));
const chapterLoads = new Map();
function chapterContent(id) {
  const chapter = id === 'finale' ? DATA.story.finale : allChapters[id];
  if (chapter.cards) return { cards: chapter.cards };
  if (chapterLoads.has(id)) return chapterLoads.get(id);
  const entry = {};
  chapterLoads.set(id, entry);
  void loadChapterCards(id).then(cards => {
    entry.cards = cards;
  }, error => {
    entry.failed = true;
    console.error(error);
  }).then(() => {
    if (route.page === 'chapter' && route.id === id) render(false);
    if (modal.open && modalKey === 'chapter-preview' && state.pendingChapters[0] === id) chapterPreview(0);
  });
  return entry;
}
function chapterLoading(entry, retry) {
  const message = entry.failed ? 'Не удалось загрузить главу.' : 'Загружаем главу…';
  return `<div class="stack compact"><p role="status">${message}</p>${entry.failed ?
    button('Повторить', retry, {style:'btn secondary'}) : ''}</div>`;
}
function nextOpenChapter(id) {
  const nextId=allChapters[id]?.nextId;
  return nextId&&state.openChapters[nextId]?nextId:null;
}
function chapterNotice(id) {
  const chapter=allChapters[id];
  sound.play('event');
  showDialog('chapter-notice','Новая глава',`
    <div class="note stack compact"><p class="kicker">${label(chapter.line)}</p><h3>${label(chapter.title)}</h3></div>
    <div class="buttons">${button('Позже','dismiss',{style:'btn secondary'})}${button('Читать главу','chapter-preview',{id:0,icon:'story'})}</div>`);
}
function chapterPreview(index) {
  const id=state.pendingChapters[0];
  const chapter=allChapters[id];
  if (!chapter) return;
  const entry=chapterContent(id);
  const cards=entry.cards;
  if (!cards) return showDialog('chapter-preview',chapter.title,chapterLoading(entry,'retry-chapter-preview'));
  if (!cards[index]) return;
  const end=index===cards.length-1;
  showDialog('chapter-preview',chapter.title,`
    <p class="kicker">${label(`${chapter.line} · ${index+1} из ${cards.length}`)}</p>
    ${speech(cards[index])}
    <div class="buttons">${index?button('Назад','chapter-preview',{id:index-1,style:'btn secondary'}):''}
      ${button(end?'Продолжить':'Следующая карточка',end?'chapter-preview-done':'chapter-preview',{id:index+1})}</div>`);
}
function markChapterRead(id) {
  if (!allChapters[id]||state.readChapters[id]) return;
  state.readChapters[id]=true;
  const award={'line_03_ch03':'02','line_03_ch24':'03','line_08_ch24':'04','line_10_ch21':'05'}[id];
  if (award) earnedFind(award);
  save();
}
function readChapter() {
  const finish=route.id==='finale';
  const chapter=finish?DATA.story.finale:allChapters[route.id];
  const chapterTitle=finish?'Общий финал':chapter.title || `Глава ${chapter.number}`;
  const entry=chapterContent(route.id);
  const cards=entry.cards;
  if (!cards) return `<div class="stack">${heading(chapterTitle)}${chapterLoading(entry,'retry-chapter')}</div>`;
  const index=route.card || 0;
  const card=cards[index];
  const end=index===cards.length-1;
  const next=end?nextOpenChapter(route.id):null;
  const endLabel=finish?(state.finaleRead?'Вернуться к сюжету':'Вернуться к работе'):'К списку глав';
  return `<div class="stack">${heading(chapterTitle,card.title&&card.title!==chapterTitle?card.title:'',`${chapter.line||'Сюжет'} · ${index+1} из ${cards.length}`)}
   ${speech(card)}
   <div class="buttons chapter-actions">${index?button('Предыдущая карточка','chapter-step',{id:index-1,style:'btn secondary',icon:'left'}):''}
    ${button(end?endLabel:'Следующая карточка',end?'chapter-end':'chapter-step',{id:index+1,style:next?'btn secondary':'btn primary',icon:next?'left':'arrow'})}
    ${next?button('Следующая глава','chapter-next',{icon:'arrow'}):''}</div>
   </div>`;
}
function advanceChapter() {
  const next=route.page==='chapter'?nextOpenChapter(route.id):null;
  const cards=next&&chapterContent(route.id).cards;
  if (!cards||route.card!==cards.length-1) return;
  markChapterRead(route.id);
  setRoute({page:'chapter',id:next,card:0},true);
  flushNotices();
}
function finishChapter() {
  if (route.id==='finale'&&!state.finaleRead) {
    state.finaleRead=true;
    earnedFind('06');
    save();
    setRoute({page:'finale-done'},true);
    flushNotices();
    return;
  }
  markChapterRead(route.id);
  if (navigation.length) {
    history.back();
    setTimeout(flushNotices,100);
  } else {
    restore({page:'story'},[]);
    flushNotices();
  }
}
function personalScore(score) {
  return `<div class="inline spread"><strong>Ваши очки</strong><span>${number(score)}</span></div>`;
}

async function loadRankings() {
  if (!databaseProgress || standingsLoading) return;
  standingsLoading = true;
  standingsError = false;
  try {
    standings = await quizProgress.rankings();
  } catch (error) {
    standingsError = true;
    console.error(error);
  } finally {
    standingsLoading = false;
    if (['ratings','patrons'].includes(route.page)) render(false);
  }
}

function rankList(rows) {
  if (!rows.length) return '<p class="small subtle">Результатов пока нет.</p>';
  return `<div class="stack compact" role="list">${rows.map(({place,score,name,isSelf}) =>
    `<div class="rank-row${isSelf?' current':''}" role="listitem"><span>${number(place)}</span>
      <span class="rank-avatar">${icon('archive',true)}</span>
      <strong>${label(name ?? (isSelf?'Вы':'Архивист'))}${isSelf&&name?' <span class="small subtle">(вы)</span>':''}</strong><span>${number(score)}</span></div>`).join('')}</div>`;
}

function dailyRankLists(today, yesterday) {
  return `<div class="daily-ranks">
    ${[['Сегодня',today],['Вчера',yesterday]].map(([title,rows])=>
      `<section class="surface stack compact"><h2>${title}</h2>${rankList(rows)}</section>`).join('')}
  </div>`;
}

function friendsRankingActions() {
  return `<div class="social-buttons ranking-social-buttons">
    ${button('Сравнить с друзьями в VK','vk-friends-ranking',{style:'btn secondary',disabled:!vkLaunch||openingVkLeaderboard})}
    ${inviteButton()}
  </div>`;
}

const ratingsLesson = [
  [
    'Добро пожаловать в рейтинги! Здесь у нас своеобразная доска почёта. Даже несколько. Правда, мы не хотели разводить бюрократию с заполнением всяких разрешений, поэтому почти все они анонимные.',
    'Первый рейтинг — по репутации. Репутация растёт за правильные ответы, её нельзя купить. Поэтому это самый объективный рейтинг.',
  ],
  [
    'Тут же можно посмотреть рейтинг с друзьями. Это единственный не анонимный рейтинг, потому что все юридические нюансы на себя благодушно взял ВКонтакте.',
    'А чтобы позвать друзей в Архив, нажмите «Пригласить друга».',
  ],
  ['А ещё есть рейтинг по настрою дня. Он показывает, кто лучше всего поработал за день. Можно сравнить рейтинг за вчера и за сегодня.'],
  ['А ещё у нас есть отдельный рейтинг меценатов Архива. Его можно найти в магазине, потому что места в нём покупаются за скрепки. Но с ним вы ознакомитесь сами.'],
];
const exampleRanks = rows => rows.map(([employee,score],i)=>({
  place:i+1,name:employee===null?null:`Сотрудник №${employee}`,isSelf:employee===null,score,
}));

function ratingsTraining() {
  const step=route.trainingReplay ? route.step : state.ratingsTrainingStep;
  const last=step===ratingsLesson.length-1;
  let example='';
  if (step===0) example=`<section class="stack compact"><h2>Репутация · пример</h2>
    ${rankList(exampleRanks([[14,184],[27,162],[null,150],[38,137]]))}</section>`;
  if (step===1) example=`<div class="stack compact"><h2>Рейтинг друзей</h2>${friendsRankingActions()}
    ${vkLaunch?'':'<p class="small subtle">Доступно в приложении ВКонтакте.</p>'}</div>`;
  if (step===2) example=`<section class="stack compact"><h2>Настрой дня · пример</h2>
    ${dailyRankLists(exampleRanks([[27,9],[null,8],[14,7],[38,6]]),exampleRanks([[38,10],[27,8],[null,7],[14,5]]))}</section>`;
  return `<div class="stack reading-layout ratings-training">${heading('Рейтинги','',`Обучение · ${step+1} из ${ratingsLesson.length}`)}
    ${speech({lines:ratingsLesson[step].map(text=>({speaker:'viktor',text}))})}
    ${example?`<div class="training-example surface stack compact">${example}</div>`:''}
    <div class="buttons">
      ${step>0?button('Назад','ratings-training-prev',{style:'btn secondary',icon:'left'}):''}
      ${button(last?(route.trainingReplay?'К сюжету':'К рейтингам'):'Дальше','ratings-training-next',{icon:last?'arrow':null})}
    </div></div>`;
}

function moveRatingsTraining(direction) {
  if (route.page!=='ratings' || (!route.trainingReplay && state.trainingCompleted.rankings)) return;
  const step=(route.trainingReplay ? route.step : state.ratingsTrainingStep)+direction;
  if (step<0) return;
  if (step===ratingsLesson.length) return finishSectionTraining('ratings');
  if (route.trainingReplay) return setRoute({...route,step},true);
  state.ratingsTrainingStep=step;
  save(false);
  setRoute(route,true);
}

function ratings() {
  if (route.trainingReplay || !state.trainingCompleted.rankings) return ratingsTraining();
  const current=route.tab || 'reputation';
  const controls=tabs([['reputation','Репутация'],['day','Настрой дня']],current,'rating-tab','Рейтинг');
  if (databaseProgress) return `<div class="stack">${sectionHeading('Рейтинги',controls)}
    <p class="small subtle">Рейтинг друзей ведёт ВКонтакте по своим правилам. Общие рейтинги Архива анонимные. Участников обозначают служебные номера и игровые значки.</p>
    ${vkLaunch && current==='reputation'?friendsRankingActions():''}
    <p class="small subtle">${current==='reputation'?'Очки накапливаются без сброса.':'Суточный рейтинг обновляется в 00:00 МСК.'}</p>
    ${standingsError?note('Не удалось загрузить рейтинг','')+button('Повторить','rankings-retry'):
      !standings?'<p role="status">Загрузка рейтинга…</p>':
      current==='reputation'?`<section class="surface">${rankList(standings.reputation)}</section>`:dailyRankLists(standings.today,standings.yesterday)}</div>`;
  return `<div class="stack">${sectionHeading('Рейтинги',controls,'Здесь показаны очки из этого браузера. Общие рейтинги появятся после подключения VK.')}
   <p class="small subtle">${current==='reputation'?'Очки накапливаются без сброса.':'Суточный рейтинг обновляется в 00:00 МСК.'}</p>
   ${current==='reputation'?`<section class="surface">${personalScore(state.reputation)}</section>`:`<div class="daily-ranks">
     <section class="surface stack compact" aria-labelledby="today-title"><h2 id="today-title">Сегодня</h2>${personalScore(state.daily)}</section>
     <section class="surface stack compact" aria-labelledby="yesterday-title"><h2 id="yesterday-title" tabindex="-1">Вчера</h2>
       ${state.dailyYesterday?.score==null?'<p class="small subtle">Вашего результата за вчера нет.</p>':personalScore(state.dailyYesterday.score)}</section>
   </div>`}
   </div>`;
}
const supportLink='<a class="btn secondary" href="https://vk.me/club242008653" target="_blank" rel="noopener noreferrer">Написать в сообщество</a>';
let isPaymentAdmin=false, openPaymentLink=location.hash==='#payments';
let paymentSearch='', paymentCursor='', paymentRows=[], selectedPayment;
const paymentLabel=o=>(o.test?'ТЕСТ · ':'')+'№ '+o.order_id+' · VK ID '+o.vk_user_id+' · '+o.votes+' гол. · '+amount(o.clips);
const paymentStatus=o=>o.state==='refunded'?'Возврат подтверждён':o.state==='canceled'?'Отменён':
  o.refund_requested_at?'Ожидает подтверждения VK':'Подтверждён игрой';
async function adminRequest(task,done) {
  if(!isPaymentAdmin || quizRequestPending) return;
  quizRequestPending=true;
  syncBanner();
  try {done(await task());}
  catch(error) {
    showDialog('payments','Платежи', '<p>'+label(error.status?error.message:'Нет ответа. Проверьте статус заказа перед повторным действием.')+'</p>'+button('Обновить список','payments'));
  } finally {quizRequestPending=false;syncBanner();}
}
function payments(q=paymentSearch,before='') {
  selectedPayment=null;
  return adminRequest(()=>quizProgress.payments(q,before),({rows,more})=>{
    paymentSearch=q;
    paymentCursor=before;
    paymentRows=rows;
    showDialog('payments','Платежи',
      '<label>Номер заказа или VK ID игрока <input id="order-search" inputmode="numeric" maxlength="19" value="'+e(q)+'"></label>'+
      button('Найти','search-payments')+button('Все платежи','all-payments',{style:'btn secondary'})+
      (rows.map(o=>listItem(paymentLabel(o),new Date(o.created_at).toLocaleString('ru-RU')+' · '+paymentStatus(o)+
        (o.review_needed?' · проверить остаток':''),'select-payment',String(o.receipt),'clip')).join('')||'<p>Заказов нет.</p>')+
      (more?button('Далее','more-payments',{id:String(rows.at(-1).receipt)}):''));
  });
}
function selectPayment(id) {
  const o=paymentRows.find(p=>String(p.receipt)===id);
  if(!isPaymentAdmin || !o) return;
  selectedPayment=o;
  const canReturn=o.state==='chargeable' && !o.refund_requested_at && paymentMode===(o.test?'test':'live');
  showDialog('payment','Выбранный заказ',
    '<p>'+label(paymentLabel(o))+'</p><p>'+label(paymentStatus(o))+'</p>'+
    (o.review_needed?'<p>Списано '+o.reversed+' из '+o.clips+' скрепок. Проверьте остаток.</p>':'')+
    (canReturn?'<p>'+label(o.test?'Тестовый возврат без изменения баланса.':
      'Нажатие подтвердит возврат всей суммы через VK. Из купленного баланса будет списано до '+amount(o.clips)+'. Сейчас куплено и не потрачено '+amount(o.paid)+'.')+'</p>'+
      button(o.test?'Подтвердить тестовый возврат':'Вернуть голоса · '+o.votes,'refund-payment',{style:'btn danger',id}):'')+
    (o.state==='chargeable'?button('Проверить статус в VK','verify-payment',{style:'btn secondary',id}):'')+
    (o.review_needed?button('Закрыть проверку','reviewed-payment',{style:'btn secondary',id}):'')+
    button('К списку','payments',{style:'btn secondary'}));
}
function changePayment(id,action) {
  const o=selectedPayment;
  if(modalKey!=='payment'||String(o?.receipt)!==id) return;
  selectedPayment=null;
  showDialog('payment-wait','Проверяем заказ','<p>Ожидаем ответ VK…</p>');
  return adminRequest(()=>quizProgress.changePayment(o,action),reply=>
    showDialog('payments','Платежи','<p>'+label(reply.message)+'</p>'+button('К списку','payments')));
}
window.addEventListener('hashchange',()=>{
  if (location.hash === dailyLinkHash) queueDailyLink();
  if (location.hash === deskLinkHash) queueDeskLink();
  if(location.hash==='#payments' && isPaymentAdmin) {openPaymentLink=true;flushNotices();}
});
function shop() {
  return `<div class="stack">${heading('Магазин',`Баланс · ${amount(money())}`)}
   ${databaseProgress&&!paymentMode?'':listItem('Пополнить баланс','Пакеты скрепок за голоса VK','topup','','clip')}
   <section class="stack" aria-labelledby="shop-hints">
    <h2 id="shop-hints">Подсказки</h2>
    <div class="categories">${Object.entries(hintInfo).map(([id,item])=>listItem(item.name,`В запасе: ${state.inventory[id]} · ${amount(item.before)}`,'prebuy',id,'info')).join('')}</div>
   </section>
   <section class="stack" aria-labelledby="shop-research">
    <h2 id="shop-research">Исследования</h2>
    <div class="categories">${Object.values(researchProducts).map(item=>listItem(item.name,`${amount(item.price)} · Заказать в карточке личности`,'root','collection','cards')).join('')}</div>
   </section>
   <section class="stack shop-support" aria-labelledby="shop-support">
    <h2 id="shop-support">Поддержка игры</h2>
    ${listItem('Фонд моральной поддержки архива',`Ваш вклад: ${amount(state.donations)}`,'fund','','heart')}
   </section>
   </div>`;
}
function purchaseDialog(title,description,price,action,id) {
  if (money()>=price) {
    const activationNotice=action==='rush'?'<p><strong>При покупке подсказка активируется сразу.</strong></p>':'';
    showDialog('purchase',title,`<p>${label(description)}</p>${activationNotice}<p>Стоимость · <strong>${amount(price)}</strong></p>
      <div class="buttons">${button('Отмена','dismiss',{style:'btn secondary'})}${button('Подтвердить покупку',action,{id})}</div>`);
    return;
  }
  returnPurchase={route,session,index:session?.index,args:[title,description,price,action,id]};
  showDialog('poor','Не хватает скрепок',`<p>${label(`${title}. Нужно ${amount(price)}. На балансе ${amount(money())}.`)}</p><p class="small subtle">${label(description)}</p>
      <div class="buttons">${paymentMode?button('Пополнить баланс','topup'):''}${button('Вернуться','dismiss',{style:'btn secondary'})}</div>`);
}
let communitySupport, paymentMode, returnPurchase, waitingOrder;
async function buyPack(id) {
  if (!paymentMode || quizRequestPending || waitingOrder || !packs.some(([,n])=>String(n)===id)) return;
  quizRequestPending=true;
  let result;
  try {
    const bridge=window.vkBridge;
    if(await bridge?.supportsAsync?.('VKWebAppShowOrderBox'))
      result=await bridge.send('VKWebAppShowOrderBox',{type:'item',item:'clips_'+id});
  } catch {} finally { quizRequestPending=false; }
  if(result?.status==='cancel') return;
  if(result?.status!=='success' || !/^[1-9]\d*$/.test(result.order_id)) {
    showDialog('order','Нет подтверждения оплаты','<p>Если голоса списались, проверьте баланс перед повторной покупкой.</p>'+button('Проверить баланс','check-order')+supportLink);
    return;
  }
  waitingOrder=String(result.order_id);
  try { localStorage.setItem(storageKey+'-order-'+paymentMode,waitingOrder); } catch {}
  checkOrder();
}
function checkOrder() {
  performQuizRequest(async()=>{
    const order=waitingOrder ? await quizProgress.order(waitingOrder) : null;
    return {order,progress:await quizProgress.load()};
  },({order,progress})=>{
    applyDatabaseProgress(progress,true);
    render();
    if(order?.state==='pending') {
      showDialog('order','Ожидаем подтверждение VK','<p>Повторно оплачивать заказ не нужно. Можно закрыть окно и проверить заказ в магазине позже.</p>'+ '<p>Заказ № '+e(waitingOrder)+'</p>'+button('Проверить заказ','check-order')+supportLink);
      return;
    }
    waitingOrder=null;
    try { localStorage.removeItem(storageKey+'-order-'+paymentMode); } catch {}
    const message=!order?'Баланс обновлён':order.state==='chargeable'?
      (order.test?'Тестовый заказ подтверждён. Баланс не изменён.':'Начислено: '+amount(order.clips)):
      order.state==='refunded'?'Заказ возвращён':'Заказ отменён';
    showDialog('order',message,'<p>Баланс · '+amount(money())+'</p>'+button('Продолжить','order-done'));
  });
}
function packages() {
  if(modalKey!=='poor') returnPurchase=null;
  if(waitingOrder) return checkOrder();
  const body = packs.map(([title, clips, votes, description]) =>
    `<div class="surface stack compact"><h3>${label(title)}</h3>
      <p>${label(`${amount(clips)} · ${votes} ${votes===1?'голос':'голосов'} VK`)}</p>
      <p class="small subtle">${label(description)}</p>${paymentMode?button('Купить','buy-pack',{id:String(clips)}):''}</div>`).join('');
  showDialog('packages','Пополнение баланса',`<p>${paymentMode==='test'?'Тестовые заказы не изменяют баланс.':paymentMode?'Оплата голосами VK.':'Оплата пока недоступна.'}</p>
    <div class="stack compact">${body}</div>
    <p class="small subtle">${label('Купленные скрепки ничем не отличаются от заработанных и подходят для любых покупок в магазине. Единственное исключение — их нельзя перечислить в «Фонд моральной поддержки архива».')}</p>`);
}

function fund() {
  return `<div class="stack">${heading('Фонд моральной поддержки архива')}
   <div class="surface stack compact">
    <p>${label('Если хочется поддержать игру без денежного взноса, можно перечислить в фонд скрепки, которые вы заработали в игре. Это ваш способ сказать архиву «Я играю и хочу, чтобы вы продолжали».')}</p>
    <p>Купленные скрепки фонд не принимает.</p>
    <p>Также вы можете поддержать проект подпиской на <a href="${e(communityUrl)}" target="_blank" rel="noopener noreferrer">сообщество во ВКонтакте</a>.${communitySupport?' Там же можно отдельно сделать денежный взнос.':''}</p>
   </div>
   <div class="surface stack">
     <div class="stack compact">
       <div class="inline spread fund-stat"><span>Ваш вклад</span><strong>${amount(state.donations)}</strong></div>
       <div class="inline spread fund-stat"><span>Доступно для перевода</span><strong>${amount(state.earned)}</strong></div>
       ${databaseProgress?'':'<p class="small subtle">Вклад хранится в этом браузере. Общий итог появится после подключения VK.</p>'}
     </div>
     <form class="stack compact" id="donation" novalidate>
      <label class="field">Сумма в скрепках<input name="sum" inputmode="numeric" type="number" min="1" step="1" aria-describedby="donation-error" placeholder="Введите сумму" required></label>
      <p id="donation-error" class="feedback bad small" role="alert" hidden></p>
      <button class="btn primary" type="submit">Продолжить</button>
     </form></div>
   ${listItem('Почётные меценаты архива','Рейтинг добровольных переводов','patrons','','trophy')}</div>`;
}
function donationError(sum) {
  if (!Number.isSafeInteger(sum)||sum<1) return 'Введите целое число от 1.';
  if (sum>money()) return `На общем балансе не хватает скрепок. Сейчас у вас ${amount(money())}, из них заработано ${amount(state.earned)}.`;
  if (sum>state.earned) return `На общем балансе скрепок хватает, но заработанных только ${amount(state.earned)}. Купленные скрепки перевести нельзя.`;
  return '';
}
function showDonationError(form, message) {
  const error=form.querySelector('#donation-error');
  error.hidden=!message;
  error.textContent=message;
  form.elements.sum.setAttribute('aria-invalid',String(Boolean(message)));
  if (message) form.elements.sum.focus({preventScroll:true});
}
function donate(id) {
  const sum=Number(id);
  const error=donationError(sum);
  if (error) {
    closeDialog(false);
    showDonationError(app.querySelector('#donation'),error);
    return;
  }
  if (databaseProgress) return performShop({kind:'donate',sum},() => showDonationReceipt(sum));
  state.earned-=sum;
  state.donations+=sum;
  earnedFind('12');
  showDonationReceipt(sum);
}
function showDonationReceipt(sum) {
  save();
  render(false);
  showDialog('donated','Спасибо, что поддерживаете архив!',`
    <p>${label(`Вы перечислили ${amount(sum)} в фонд. Спасибо, что играете и поддерживаете нас таким способом. Для архива это знак, что его работа кому-то нужна.`)}</p>
    <p class="small subtle">${label('Это символический вклад игровыми скрепками. Денежный платёж не проводился.')}</p>
    ${button('Понятно','dismiss')}`);
}
function patrons() {
  return `<div class="stack">${heading('Почётные меценаты архива','Рейтинг переводов заработанных скрепок.')}
    <div class="note stack compact"><h2>Спасибо, что вы с нами!</h2>
      <p>${label('В рейтинге учитываются символические взносы игровыми скрепками. Спасибо каждому, кто играет, восстанавливает архив и делится заработанным. Для нас это знак поддержки.')}</p></div>
    ${databaseProgress?`<section class="surface">${standingsError?note('Не удалось загрузить рейтинг','')+button('Повторить','rankings-retry'):
      standings?rankList(standings.patrons):'<p role="status">Загрузка рейтинга…</p>'}</section>`:
      '<p class="small subtle">Общий рейтинг появится после подключения VK.</p>'}
    <div class="surface inline spread"><strong>Ваш вклад</strong><span>${amount(state.donations)}</span></div></div>`;
}
function audioCheckbox(name,title,checked,attribute='name') {
  return `<label class="setting"><span>${label(title)}</span><input type="checkbox" ${attribute}="${name}" ${checked?'checked':''}></label>`;
}
async function updateAnalyticsConsent(enabled) {
  if (!firstRoundAnalytics || analyticsConsentTask) return;
  const previous = firstRoundAnalytics;
  analyticsConsentTask = quizProgress.analyticsConsent(enabled)
    .then(status => {
      if (accountDeleted) return;
      firstRoundAnalytics = status;
      if (!status.enabled) trackedStages.clear();
      announces(status.enabled ? 'Аналитика первой партии включена.' : 'Аналитика первой партии выключена.');
    })
    .catch(() => {
      if (accountDeleted) return;
      firstRoundAnalytics = previous;
      announces('Не удалось сохранить настройку аналитики. Попробуйте снова.');
    })
    .finally(() => {
      analyticsConsentTask = null;
      const control = app.querySelector('[data-action="analytics-setting"]');
      if (control && !accountDeleted) {
        if (!firstRoundAnalytics.enabled && (state.started || !firstRoundAnalytics.eligible)) {
          control.closest('section').remove();
        } else {
          control.disabled = false;
          control.textContent = firstRoundAnalytics.enabled ? 'Отключить аналитику' : 'Включить аналитику';
        }
      }
    });
  const control = app.querySelector('[data-action="analytics-setting"]');
  if (control) control.disabled = true;
  await analyticsConsentTask;
}
async function trackFirstRound(event,roundId) {
  if (!firstRoundAnalytics || accountDeleted) return;
  if (analyticsConsentTask) await analyticsConsentTask;
  if (!firstRoundAnalytics.enabled || accountDeleted) return;
  if (event === 'results_open' && (roundId !== firstRoundAnalytics.roundId || firstRoundAnalytics.resultsOpened)) return;
  const key = roundId ? event+':'+roundId : event;
  if (trackedStages.has(key)) return;
  trackedStages.add(key);
  try {await quizProgress.analyticsEvent(event,roundId);} catch {trackedStages.delete(key);}
}
async function showAnalyticsReport() {
  if (!isPaymentAdmin || !firstRoundAnalytics) return;
  showDialog('analytics-report','Аналитика первой партии','<p role="status">Загружаем статистику…</p>');
  const current = modal.querySelector('[role="status"]');
  try {
    const {days,counts} = await quizProgress.analyticsReport();
    if (modalKey !== 'analytics-report' || !current.isConnected) return;
    const stages = [
      ['Включили аналитику',counts.joined], ['Открыли пролог',counts.prologueOpened],
      ['Закончили пролог',counts.prologueDone], ['Начали первую партию',counts.roundStarted],
      ['Ответили хотя бы на один вопрос',counts.firstAnswer], ['Закончили первую партию',counts.finished],
      ['Открыли итоги',counts.resultsOpened],
    ];
    showDialog('analytics-report','Аналитика первой партии',
      `<p>Последние ${number(days)} дней. Только игроки, разрешившие аналитику.</p>
      <dl class="stack compact">${stages.map(([title,total])=>
        `<div class="inline spread"><dt>${label(title)}</dt><dd><strong>${number(total)}</strong></dd></div>`).join('')}</dl>
      <p class="small subtle">Первая партия прервана у ${number(counts.abandoned)} игроков. Ещё без результата у ${number(counts.unfinished)}.</p>`);
  } catch (error) {
    if (modalKey === 'analytics-report' && current.isConnected)
      current.textContent = error.status ? error.message : 'Не удалось загрузить статистику.';
  }
}
const receivesNotifications = () => notificationPreferences?.reminders || notificationPreferences?.news;

function canOfferNotifications(resultRoute) {
  return route===resultRoute && !modal.open && !document.hidden && !bridgeHidden &&
    !accountDeleted && !quizRequestPending && !notificationConsentPending && notificationPreferences &&
    bannerEligible && !receivesNotifications() && !notificationOfferShown;
}

async function offerNotifications(resultRoute) {
  if (!canOfferNotifications(resultRoute)) return;
  try {
    if (!await window.vkBridge?.supportsAsync?.('VKWebAppAllowNotifications') || !canOfferNotifications(resultRoute)) return;
    const {show}=await quizProgress.claimNotificationOffer();
    if (!show || !canOfferNotifications(resultRoute)) return;
    notificationOfferShown = true;
    showDialog('notification-offer','Уведомления от Архива',`
      ${speech({lines:[{speaker:'alice',text:'Хотите, чтобы я иногда напоминала об игре и рассказывала новости Архива? Тогда разрешите уведомления во ВКонтакте. Чтобы отключить их, откройте «Настройки» по значку шестерёнки вверху экрана и нажмите «Отключить уведомления».'}]})}
      <div class="buttons">${button('Разрешить уведомления','enable-notifications')}
      ${button('Позже','dismiss',{style:'btn secondary'})}</div>`);
  } catch {}
}

function notificationSettings() {
  if (!notificationPreferences) return '';
  const enabled = receivesNotifications();
  return `<section class="surface stack">
    <h3>Уведомления ВКонтакте</h3>
    <p class="small subtle">${enabled?'Уведомления включены.':'Уведомления выключены.'}</p>
    ${button(enabled?'Отключить уведомления':'Разрешить уведомления',enabled?'disable-notifications':'enable-notifications',
      {style:'btn secondary',disabled:notificationConsentPending})}
  </section>`;
}

async function setNotifications(enabled) {
  if (!notificationPreferences || notificationConsentPending || accountDeleted) return;
  const fromOffer=modalKey==='notification-offer';
  notificationConsentPending = true;
  render();
  try {
    if (enabled) {
      const { data, cancelled } = await sendSocialMethod('VKWebAppAllowNotifications');
      if (data?.result !== true) {
        if (!cancelled) announces('ВКонтакте не подтвердил разрешение на уведомления.');
        if ((cancelled || data?.result===false) && fromOffer && modalKey==='notification-offer') closeDialog();
        return;
      }
    }
    if (accountDeleted) return;
    notificationPreferences = await quizProgress.notificationConsent('all',enabled);
    if (!enabled) {
      await sendSocialMethod('VKWebAppDenyNotifications');
    }
    announces(enabled ? 'Уведомления включены.' : 'Уведомления отключены.');
    if (fromOffer && modalKey==='notification-offer') closeDialog();
  } catch (error) {
    announces(error.status === 401 ? 'Откройте игру заново из ВКонтакте.' : 'Не удалось сохранить настройку уведомлений. Попробуйте снова.');
  } finally {
    notificationConsentPending = false;
    if (['home','settings'].includes(route.page)) render();
  }
}

const campaignDate = new Intl.DateTimeFormat('ru-RU',{ dateStyle:'short', timeStyle:'short' });

async function openNotificationCampaigns() {
  if (!isPaymentAdmin || !notificationPreferences) return;
  showDialog('notifications','Рассылки','<p role="status">Загружаем список…</p>');
  const loading = modal.querySelector('[role="status"]');
  try {
    const { subscribers, campaigns } = await quizProgress.notificationCampaigns();
    if (!loading.isConnected || modalKey !== 'notifications') return;
    const history = campaigns.map(campaign => `<article class="note stack compact">
      <p>${e(campaign.message)}</p>
      <p class="small subtle">${e(campaignDate.format(new Date(campaign.created_at)))} · Принято VK ${number(campaign.sent)}
      ${campaign.pending ? ` · В очереди ${number(campaign.pending)}` : ''}
      ${campaign.rejected ? ` · Отклонено VK ${number(campaign.rejected)}` : ''}
      ${campaign.skipped ? ` · Пропущено ${number(campaign.skipped)}` : ''}
      ${campaign.uncertain ? ` · Нет подтверждения ${number(campaign.uncertain)}` : ''}</p>
      ${campaign.deliveryErrors?.length?`<p class="small subtle">Коды ответа VK · ${e(campaign.deliveryErrors.join(' · '))}</p>`:''}
      </article>`).join('');
    showDialog('notifications','Рассылки',`
      <p>Подписчиков на новости и поздравления — ${number(subscribers)}.</p>
      <div class="buttons">
        ${button('Написать сообщение','compose-notification',{disabled:!subscribers})}
        ${button('Обновить','notification-campaigns',{style:'btn secondary'})}
      </div>
      ${history ? `<h3>Последние рассылки</h3>${history}` : ''}`);
  } catch (error) {
    if (loading.isConnected && modalKey === 'notifications') {
      loading.textContent = error.status ? error.message : 'Не удалось загрузить рассылки.';
    }
  }
}

function composeNotification(draft = { id:crypto.randomUUID(), message:'', destination:'desk' }) {
  if (!isPaymentAdmin || !notificationPreferences) return;
  showDialog('notification-compose','Новое сообщение',`
    <form class="stack" data-notification-form>
      <label class="field">Текст уведомления
        <textarea name="message" rows="4" required aria-describedby="notification-length">${e(draft.message)}</textarea>
      </label>
      <p id="notification-length" class="small subtle"></p>
      <div class="buttons">
        ${button('К рассылкам','notification-campaigns',{style:'btn secondary'})}
        <button class="btn primary" type="submit">Предпросмотр</button>
      </div>
    </form>`);
  const form = modal.querySelector('[data-notification-form]');
  const input = form.elements.message;
  const updateLength = () => {
    const length = [...input.value.trim()].length;
    form.querySelector('#notification-length').textContent = `${length} из 250 символов`;
    input.setCustomValidity(length > 250 ? 'Сократите сообщение до 250 символов.' : length === 0 ? 'Напишите сообщение.' : '');
  };
  form.addEventListener('input',updateLength);
  updateLength();
  form.addEventListener('submit',event => {
    event.preventDefault();
    previewNotification({ ...draft, message:input.value.trim() });
  });
}

function previewNotification(draft) {
  showDialog('notification-preview','Отправить подписчикам?',`
    <p class="note">${e(draft.message)}</p>
    <p>Подписчики на новости и поздравления смогут открыть игру кнопкой «Запустить» в уведомлении ВКонтакте.</p>
    <p class="small subtle" role="status"></p>
    <div class="buttons">
      <button class="btn secondary" type="button" data-edit-notification>Изменить</button>
      <button class="btn primary" type="button" data-send-notification>Отправить</button>
    </div>`);
  const edit = modal.querySelector('[data-edit-notification]');
  const send = modal.querySelector('[data-send-notification]');
  const status = modal.querySelector('[role="status"]');
  edit.addEventListener('click',()=>composeNotification(draft));
  send.addEventListener('click',async () => {
    if (send.disabled || accountDeleted) return;
    send.disabled = edit.disabled = true;
    status.textContent = 'Сохраняем рассылку…';
    try {
      const { total } = await quizProgress.sendNotification(draft);
      if (modalKey !== 'notification-preview' || !status.isConnected) return;
      showDialog('notification-queued','Рассылка',`
        <p>${total ? `Поставлено в очередь. Получателей — ${number(total)}.` : 'На момент отправки подписчиков не было.'}</p>
        ${button('К рассылкам','notification-campaigns')}`);
    } catch (error) {
      if (!status.isConnected || modalKey !== 'notification-preview') return;
      status.textContent = error.status && error.status < 500 ? error.message :
        'Не удалось проверить статус. Можно нажать «Отправить» ещё раз для той же рассылки.';
      send.disabled = false;
      edit.disabled = Boolean(!error.status || error.status >= 500);
    }
  });
}

function settings() {
  return `<div class="stack">${heading('Настройки')}
   <section class="surface stack"><h2>Звук</h2>
    ${audioCheckbox('music','Музыка',state.music,'data-setting')}
    ${audioCheckbox('effects','Звуковые эффекты',state.effects,'data-setting')}
    <label class="setting volume"><span>Громкость музыки</span><input type="range" min="0" max="100" value="${state.musicVolume}" data-volume="musicVolume"></label>
    <label class="setting volume"><span>Громкость эффектов</span><input type="range" min="0" max="100" value="${state.effectsVolume}" data-volume="effectsVolume"></label>
   </section>
   ${vkLaunch ? `<section class="stack" aria-labelledby="consent-settings">
    <h2 id="consent-settings" tabindex="-1">Согласия и уведомления</h2>
    ${notificationSettings()}
    ${vkFriendsConsent !== undefined ? `
    <section class="surface stack"><h3>Рейтинг друзей в VK</h3>
      <p class="small subtle">${label(vkFriendsConsent ? 'Можно отозвать согласие на передачу новых результатов ВКонтакте.' : 'Передача результатов выключена.')}</p>
      ${vkFriendsConsent ? button('Отозвать согласие','revoke-vk-friends-ranking',{style:'btn secondary',disabled:revokingVkFriendsConsent}) : ''}
    </section>` : ''}
    ${firstRoundAnalytics && (firstRoundAnalytics.enabled || firstRoundAnalytics.eligible && !state.started) ? `
    <section class="surface stack"><h3>Аналитика первой партии</h3>
      <p class="small subtle">${label('В общую статистику попадают только этапы первой партии. При отключении записи аналитики удаляются.')}</p>
      ${button(firstRoundAnalytics.enabled?'Отключить аналитику':'Включить аналитику','analytics-setting',{style:'btn secondary',disabled:Boolean(analyticsConsentTask)})}
    </section>` : ''}
   </section>` : ''}</div>`;
}
function confirmAccountDeletion() {
  if (!deletionEnabled) return;
  showDialog('delete-player','Удалить игровые данные?',`
    <p>${label('Прогресс, коллекция, баланс скрепок, вклад в фонд и результаты в рейтингах Архива будут удалены. Восстановить их не получится.')}</p>
    <p class="small subtle">${label('Записи об оплате сохранятся для сверки заказов. Данные в самом VK, включая переписку с сообществом и таблицу друзей, обрабатываются отдельно.')}</p>
    <div class="buttons">${button('Отмена','dismiss',{style:'btn secondary'})}
      ${button('Удалить данные','delete-player',{style:'btn danger'})}</div>`);
}

async function deleteAccount() {
  if (!deletionEnabled || modalKey !== 'delete-player' || quizRequestPending) return;
  quizRequestPending = true;
  showDialog('delete-pending','Удаляем игровые данные','<p role="status">Подождите немного.</p>');
  try {
    await quizProgress.deletePlayer();
  } catch (error) {
    if ([401,409].includes(error?.status)) {
      showDialog('delete-reopen','Откройте игру заново',`<p>Для удаления нужен свежий вход из ВКонтакте. Откройте игру по ссылке и подтвердите удаление ещё раз. Если VK вернёт вас в тот же сеанс, закройте игру и запустите её из ВКонтакте снова.</p>
        <div class="buttons">${button('Закрыть','dismiss',{style:'btn secondary'})}
          <a class="btn primary" href="${gameVkUrl}" target="_blank" rel="noopener noreferrer">Открыть игру в VK</a>
        </div>`);
      return;
    }
    showDialog('delete-error','Удаление не подтверждено',`<p>${label(error?.status ? error.message : 'Проверьте соединение и повторите действие.')}</p>
      <div class="buttons">${button('Закрыть','dismiss',{style:'btn secondary'})}
        ${button('Повторить','confirm-delete-player')}</div>`);
    return;
  } finally {
    quizRequestPending = false;
  }

  accountDeleted = true;
  storageFailed = true;
  clearTimeout(accountRetry);
  sound.update({...state,music:false,effects:false});
  for (const name of ['localStorage','sessionStorage']) {
    try {
      const storage = window[name];
      for (const key of Object.keys(storage)) {
        if (key === storageKey || key.startsWith(storageKey+'-')) storage.removeItem(key);
      }
    } catch {}
  }
  closeDialog(false);
  app.innerHTML = `<main id="main" class="frame legal-entry" tabindex="-1"><section class="surface stack">
    <h1>Игровые данные удалены</h1>
    <p>Если решите вернуться в Архив, начнёте с пролога.</p>
    <button type="button" class="btn secondary">Начать заново</button></section></main>`;
  app.querySelector('button').addEventListener('click',()=>location.reload());
  app.querySelector('main').focus();
}

function about() {
  return `<div class="stack">${heading('Об игре')}${supportLink}
   <section class="surface stack">
     <p><strong>Дорогой сотрудник Архива!</strong></p>
     <p>${label('Пусть эта игра поможет вспомнить забытое и узнать новое. Особенно здорово, если после очередного вопроса захочется почитать о ком-нибудь подробнее.')}</p>
     <p>${label('Некоторые исторические факты в игре упрощены, другие могут содержать неточности. Архив, как вы уже могли заметить, — вообще не самое надёжное учреждение.')}</p>
     <p>${label('Удачных открытий и побольше скрепок!')}</p>
     <p><strong>Ваш Архив</strong></p>
   </section>
   <form class="surface stack compact" id="password"><label class="field">Архивный шифр<input type="text" name="secret" maxlength="32" autocomplete="off" required></label>
   <button class="btn secondary" type="submit">Проверить пароль</button><p id="password-status" class="small" role="status"></p></form>
   ${button('Не нажимать','secret-button',{style:'btn danger secret-button'})}
   <div class="surface stack"><h2>Правила</h2><p>${label('Обычная партия состоит из десяти вопросов. Верный ответ восстанавливает факт. Скрепки и очки рейтингов начисляются после завершения партии.')}</p>
   <p>${label('Игра дня посвящена одной личности. Новое задание открывается в 00:00 МСК. Начатое задание можно закончить после полуночи.')}</p></div>
   <div class="stack compact small subtle">
     <p>${label('Портреты исторических личностей созданы с помощью искусственного интеллекта и представляют собой художественные интерпретации их внешности.')}</p>
     <p>${label('Музыка «Walking Along», Kevin MacLeod (incompetech.com). Запись сокращена и зациклена с плавным переходом.')}</p>
     <p>Источник · https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100020<br>Лицензия CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/</p>
   </div>
   ${legalDocuments ? `<section class="surface stack compact"><h2>Документы</h2>
    <a href="${e(legalDocuments.agreement.url)}" target="_blank" rel="noopener noreferrer">Пользовательское соглашение</a>
    <a href="${e(legalDocuments.privacy.url)}" target="_blank" rel="noopener noreferrer">Политика конфиденциальности</a>
    ${button('Управлять согласиями','consent-settings',{style:'btn secondary'})}
   </section>` : ''}
   ${deletionEnabled ? button('Удалить игровые данные','confirm-delete-player',{style:'btn text-button',attrs:'aria-haspopup="dialog"'}) : ''}</div>`;
}
function render(focus = false, scroll = null) {
  const page=route.page;
  if (page==='question'&&!session) {restore({page:'home'},[]);return;}
  const span = ['intro','intro-replay','question'].includes(page);
  const hasNav=!span&&page!=='chapter';
  const introBack=page==='intro-replay'||navigation.at(-1)?.page==='story'?'К сюжету':'К рабочему столу';
  const ancestor=roots.some(([id])=>id===page)?page:[...navigation].reverse().find(x=>roots.some(([id])=>id===x.page))?.page;
  const mainNav = css => `<nav class="${css}" aria-label="Основные разделы">${roots.map(([id,title,glyph])=>
    button(title,'root',{id,style:'nav-button',icon:glyph,attrs:id===ancestor?'aria-current="page"':''})).join('')}</nav>`;
  const top = `<header class="top"><div class="frame top-inner">
    ${span?button(page==='question'?(session.finished?'К результатам':'Выйти из партии'):introBack,'back',{style:'back',icon:'left'}):
    `<button type="button" class="brand" data-action="root" data-id="home" aria-label="Исторический архив — к рабочему столу"><span class="brand-icon">${icon('archive')}</span><span class="brand-title">Исторический<br>архив</span></button>
      ${hasNav?mainNav('top-nav'):''}
      <div class="top-actions">
        ${tooltip('rep-tip','Репутация. Накапливается во время игры и не тратится.',button(number(state.reputation),'reputation',{style:'reputation',icon:'trophy',attrs:`aria-label="Репутация ${state.reputation}. Открыть рейтинг" aria-describedby="rep-tip"`}), 'header-tooltip')}
        ${tooltip('clips-tip','Скрепки. Внутриигровая валюта.',button(number(money()),'shop',{style:'balance',icon:'clip',attrs:`aria-label="Скрепки ${money()}. Открыть магазин" aria-describedby="clips-tip"`}), 'header-tooltip')}
        ${button('','settings',{style:'top-btn',icon:'gear',attrs:'aria-label="Настройки" title="Настройки"'})}
      </div>`}
    </div></header>`;
  const nav=hasNav?`<div class="nav-wrap">${mainNav('bottom-nav')}</div>`:'';
  const pages={home, intro,'intro-replay':intro,question,daily:dayIntro,result:results,collection,category,story,line:storyLine,
    chapter:readChapter,ratings,shop,fund,settings,about,
    patrons,
    'finale-done':()=>`<div class="stack">${heading(DATA.story.finale.endTitle,DATA.story.finale.endMessage)}
      ${button('Продолжить работу','home')}${button('Вернуться к сюжету','back',{style:'btn secondary'})}</div>`};
  const showBack=!span&&page!=='category'&&!roots.some(([id])=>id===page);
  const wide=['home','collection','category','story','ratings','line','shop'].includes(page);
  app.classList.toggle('has-nav',hasNav);
  app.classList.toggle('quiz-page',isPartyPage(page));
  const reading=['intro','intro-replay','chapter'].includes(page);
  app.innerHTML=`${top}<main id="main" tabindex="-1" class="frame"><div class="layout${wide?'':' narrow'}${reading?' reading-layout':''}">
     ${showBack?button('Назад','back',{style:'back',icon:'left'}):''}${(pages[page]||home)()}</div></main>${nav}`;
  if (page === 'intro') void trackFirstRound('prologue_open');
  if (page === 'result' && getResult()?.roundId) void trackFirstRound('results_open',getResult().roundId);
  syncBanner();
  if (focus) {
    announces('');
    app.querySelector('#main').focus({preventScroll:true});
    pageScroller.scrollTo(0,scroll ?? 0);
    if (isPartyPage(page) && !scroll && document.body.dataset.vkLayout === 'desktop') {
      window.vkBridge?.send('VKWebAppScroll', {top:0,speed:0}).catch(() => {});
    }
  }
}
function openRoot(id, params = {}) {
  if (id==='ratings') void loadRankings();
  if (route.page===id) {
    if (Object.keys(params).length) nextLocal(params,'rating-tab');
    pageScroller.scrollTo(0,0);
    return;
  }
  const find=sectionFinds[id];
  if (find) {earnedFind(find);save();}
  go(id,params);
  const section=sectionTraining[id];
  if (section && !state.trainingCompleted[section]) void refreshAccount();
  flushNotices();
}
app.addEventListener('change', event=>{
  const {setting,volume}=event.target.dataset;
  const field=setting || volume;
  if (!field) return;
  const value=setting ? event.target.checked : Number(event.target.value);
  state[field]=value;
  audioRevision++;
  if (databaseProgress) accountChanges.audio[field]=value;
  save();
  sound.update(state);
  if (setting) sound.unlock(state);
});
app.addEventListener('input', event=>{
  if (event.target.form?.id==='donation') showDonationError(event.target.form,'');
  const volume=event.target.dataset.volume;
  if (volume) {state[volume]=Number(event.target.value);audioRevision++;save(false);sound.update(state);}
});
app.addEventListener('submit', event=>{
  event.preventDefault();
  const form=event.target;
  if (form.id==='password') {
    const message=form.querySelector('#password-status');
    const correct=form.elements.secret.value.trim().toLocaleUpperCase('ru')==='КАРТОТЕКА';
    const issued=state.finds['30'];
    message.textContent = correct?(issued?'Доступ был выдан ранее.':'Доступ разрешён.'):'Пароль не подошёл.';
    if (correct&&!issued) {earnedFind('30');save();flushNotices();}
  }
  if (form.id==='donation') {
    const sum=Number(form.elements.sum.value);
    const error=donationError(sum);
    showDonationError(form,error);
    if (error) return;
    showDialog('donation','Подтвердить перевод?',`<p>${amount(sum)} в «Фонд моральной поддержки архива».</p>
      <div class="buttons">${button('Отмена','dismiss',{style:'btn secondary'})}${button('Перевести','donate',{id:sum})}</div>`);
  }
});
const actions = { double:doubleReward,
  back, home:()=>openRoot('home'), root:openRoot, shop:()=>openRoot('shop'), dismiss:closeDialog,
  invite:inviteFriend, favorite:addFavorite,
  'share-result':()=>{
    const result = route.page === 'result' && getResult();
    if (vkLaunch && result) showShareOptions(gameVkUrl+(result.mode === 'day' ? dailyLinkHash : ''),'Поделиться',true);
  },
  'share-vk':()=>shareOption('share'),
  'copy-link':()=>shareOption('copy'),
  'publish-result':publishResult,
  'analytics-report':showAnalyticsReport,
  'notification-campaigns':openNotificationCampaigns,
  'enable-notifications':()=>setNotifications(true),
  'disable-notifications':()=>setNotifications(false),
  'compose-notification':()=>composeNotification(),
  'analytics-setting':()=>updateAnalyticsConsent(!firstRoundAnalytics?.enabled),
  'confirm-delete-player':confirmAccountDeletion, 'delete-player':deleteAccount,
  'confirm-audio':()=>{
    if (modalKey!=='first-audio') return;
    if (modal.querySelector('[name="analytics"]')?.checked) void updateAnalyticsConsent(true);
    state.music=modal.querySelector('[name="music"]').checked;
    state.effects=modal.querySelector('[name="effects"]').checked;
    state.audioConfigured=true;
    audioRevision++;
    if (databaseProgress) accountChanges.initialAudio=currentAudio();
    save();
    sound.unlock(state);
    closeDialog();
  },
  reputation:()=>openRoot('ratings',{tab:'reputation'}),
  'consent-settings':()=>{
    go('settings');
    app.querySelector('#consent-settings')?.focus();
    void refreshAccount();
  },
  settings:()=>{go('settings');void refreshAccount();}, intro:id=>{
    if (['normal','day'].includes(id) || !state.tutorial) state.tutorialMode=id || null;
    save(false);
    go('intro');
  },
  'intro-prev':()=>moveIntro(-1), 'intro-next':()=>moveIntro(1),
  'training-answer':answerTraining, 'training-hints':openTrainingHints, 'training-hint':applyTrainingHint,
  'intro-end':()=>{
    const mode=state.tutorialMode;
    state.tutorialMode=null;
    state.started=true;
    void trackFirstRound('prologue_done');
    completeTraining('prologue');
    save();
    setRoute({page:'home'},true);
    if (mode==='day') return daily();
    if (mode==='normal') return start('normal');
    flushNotices();
  },
  start, daily, salary:()=>{
    if (databaseProgress) {
      if (state.started && !serverDay.entered) {void enterServerDay();return;}
      if (!showServerDayNotice()) salaryDialog(Boolean(serverDay.salary));
    } else if (state.started&&state.dayNumber>1&&state.lastSalary!==state.dayNumber) flushNotices();
    else salaryDialog(state.lastSalary===state.dayNumber);
  },
  answer:id=>answer(Number(id)), 'question-next':endQuestion,
  exit:exitParty,
  'retry-quiz':()=>{closeDialog(false);retryQuizRequest?.();},
  hints, hint:id=>{if (!session || session.mode==='day')return;if (state.inventory[id]) applyHint(id,false);else
    purchaseDialog(hintInfo[id].name,hintInfo[id].desc,hintInfo[id].now,'rush',id);},
  rush:id=>applyHint(id,true),
  prebuy:id=>purchaseDialog(hintInfo[id].name,hintInfo[id].desc,hintInfo[id].before,'buy-hint',id),
  'buy-hint':buyHint,
  'collection-training-prev':()=>moveCollectionTraining(-1),
  'collection-training-next':()=>moveCollectionTraining(1),
  'collection-training-open':openCollectionTrainingResearch,
  'collection-training-fact':selectCollectionTrainingFact,
  'collection-training-research':applyCollectionTrainingResearch,
  'collection-tab':id=>{nextLocal({tab:id},'collection-tab');if (id==='finds') void refreshAccount();},
  category:id=>go('category',{id}),
  'category-tab':id=>nextLocal({tab:id,researchPerson:null,fact:null},'category-tab'),
  'toggle-research':id=>{
    const active=route.researchPerson!==id;
    nextLocal({researchPerson:active?id:null,fact:null});
    const target=active?`#person-facts-${id} .fact-select`:`[data-action="toggle-research"][data-id="${id}"]`;
    app.querySelector(target)?.focus({preventScroll:true});
  },
  'select-fact':id=>{
    nextLocal({fact:route.fact===id?null:id});
    app.querySelector(`[data-action="select-fact"][data-id="${id}"]`)?.focus({preventScroll:true});
  },
  research, 'buy-research':buyResearch,
  find:id=>{earnedFind('28');save();showDialog('find',DATA.finds[id].title,
    findDialogContent(id)+button('Закрыть','dismiss',{style:'btn secondary'}));},
  'section-training':page=>{
    if (!Object.hasOwn(sectionTraining,page)) return;
    if (!state.trainingCompleted[sectionTraining[page]]) return openRoot(page);
    go(page,{trainingReplay:true,step:0,restored:0,firstFact:0});
  },
  'story-training-end':()=>finishSectionTraining('story'),
  line:id=>go('line',{id}),
  chapter:id=>go('chapter',{id,card:0}),
  'retry-chapter':()=>{chapterLoads.delete(route.id);render(false);},
  'chapter-preview':id=>chapterPreview(Number(id)),
  'retry-chapter-preview':()=>{chapterLoads.delete(state.pendingChapters[0]);chapterPreview(0);},
  'chapter-preview-done':()=>{markChapterRead(state.pendingChapters[0]);closeDialog();},
  'read-prologue':()=>go('intro-replay',{step:0,practice:{}}),
  finale:()=>go('chapter',{id:'finale',card:0}),
  'chapter-step':id=>{nextLocal({card:Number(id)});pageScroller.scrollTo(0,0);app.querySelector('#main').focus({preventScroll:true});},
  'chapter-end':finishChapter,
  'chapter-next':advanceChapter,
  'ratings-training-prev':()=>moveRatingsTraining(-1),
  'ratings-training-next':()=>moveRatingsTraining(1),
  'rating-tab':id=>nextLocal({tab:id},'rating-tab'),
  'rankings-retry':()=>{void loadRankings();},
  'vk-friends-ranking':()=>{void openVkLeaderboard();},
  'allow-vk-friends-ranking':()=>{void openVkLeaderboard(true);},
  'revoke-vk-friends-ranking':()=>{void revokeVkFriendsConsent();},
  payments:()=>payments(paymentSearch,paymentCursor),
  'all-payments':()=>payments(''), 'more-payments':id=>payments(paymentSearch,id),
  'search-payments':()=>payments(modal.querySelector('#order-search').value.trim()),
  'select-payment':selectPayment, 'refund-payment':id=>changePayment(id,'refund'),
  'verify-payment':id=>changePayment(id,'verify'),
  'reviewed-payment':id=>changePayment(id,'reviewed'),
  'buy-pack':buyPack, 'check-order':checkOrder,
  'order-done':()=>{
    const back=returnPurchase;
    returnPurchase=null;
    if(back && back.route===route && back.session===session && back.index===session?.index) purchaseDialog(...back.args);
    else closeDialog();
  },
  topup:packages, fund:()=>go('fund'), patrons:()=>{go('patrons');void loadRankings();},
  donate,
  'secret-button':()=>{
    if (state.finds['29']) {
      showDialog('repeat-secret','Вы уже нажимали.',`<p>${label('Мы подшили первое нажатие в дело. Второе к делу не приобщаем.')}</p>${button('Понятно','dismiss')}`);
      return;
    }
    earnedFind('29');save();flushNotices();
  },

};
const unlockSound = () => {
  if (state && !storageFailed) sound.unlock(state);
};
document.addEventListener('pointerdown', unlockSound, {passive:true});
document.addEventListener('keydown', unlockSound);
document.addEventListener('visibilitychange',()=>{
  sound.visibility();
  if (!document.hidden) {syncMoscowDay();void refreshAccount();}
});
document.addEventListener('click', event=>{
  if (!state || storageFailed || quizRequestPending) return;
  sound.unlock(state);
  const control=event.target.closest('[data-action]');
  if (control&&!control.disabled&&control.getAttribute('aria-disabled')!=='true') actions[control.dataset.action]?.(control.dataset.id);
});
export async function startArchive(key, onStorageError, initialProgress) {
  handleStorageError = onStorageError;
  state = initialState();
  try {
    const progress = databaseProgress ? initialProgress ?? await quizProgress.load() : null;
    storageKey = progress?.settingsProfile ? `${key}-${progress.settingsProfile}` : key;
    legalDocuments = progress?.legalDocuments;
    firstRoundAnalytics = progress?.firstRoundAnalytics;
    vkFriendsConsent = progress?.vkFriendsConsent;
    notificationPreferences = progress?.notifications;
    deletionEnabled = progress?.deletionEnabled === true;
    paymentMode=progress?.paymentMode;
    isPaymentAdmin=progress?.paymentAdmin===true;
    communitySupport=progress?.communitySupport;
    try { waitingOrder=localStorage.getItem(storageKey+'-order-'+paymentMode); } catch {}
    let raw;
    try {
      raw = localStorage.getItem(storageKey);
      if (progress?.settingsProfile) {
        const prefix=pendingKey('');
        for (const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))) {
          const ticket=localStorage.getItem(key);
          if (!ticket) continue;
          try {
            const receipt=await quizProgress.ad(key.slice(prefix.length),'reward',ticket);
            Object.assign(progress,receipt.progress);
            localStorage.removeItem(key);
          } catch { break; } // Keep the receipt for the next launch.
        }
      }
    } catch (error) {
      if (!vkLaunch || error.name !== 'SecurityError') throw error;
    }
    if (raw) {
      const {accountChanges:pending,tutorialResponse:previousAnswer,
        notificationPromptDismissed,notificationsPromptAfter,notificationsPromptDisabled,...cached}=JSON.parse(raw);
      state = {...state,...cached};
      if (!databaseProgress && cached.completedNormalRounds === undefined && cached.lastNormalResult) {
        state.completedNormalRounds = 2;
      }
      const firstQuestion=trainingCards.find(card=>card.question);
      if (Number.isInteger(previousAnswer) && firstQuestion?.question.options[previousAnswer] !== undefined &&
          !state.tutorialPractice[firstQuestion.id]) {
        state.tutorialPractice[firstQuestion.id]={answer:previousAnswer,firstError:null,hintApplied:false};
      }
      state.tutorial=Math.max(0,Math.min(trainingCards.length-1,state.tutorial));
      if (pending && databaseProgress) accountChanges = {...accountChanges,...pending};
    }
    if (progress) {
      for (const id of Object.keys(state.finds)) {
        if (localFindIds.has(id) && !progress.finds?.[id]) accountChanges.finds[id]=true;
      }
      state.finds={...accountChanges.finds};
      if (!progress.audioSettings && state.audioConfigured && !accountChanges.initialAudio) {
        accountChanges.initialAudio=currentAudio();
      }
      applyDatabaseProgress(progress);
      applyAccountAudio(progress.audioSettings);
      if (state.finds['01'] || (vkLaunch && count(state.discovered))) {
        state.started = true;
        completeTraining('prologue');
      }
    }
    Object.keys(storyProgress).forEach(lineId => syncChapters(lineId));
    save();
  } catch (error) {
    if (!storageFailed) failStorage(error);
    return false;
  }

  archiveReady = true;
  render();
  void prepareFavoriteButton();
  promptForAudio();
  syncMoscowDay();
  flushNotices();
  if (!databaseProgress) window.setInterval(syncMoscowDay, 15000);
  else window.setInterval(() => {
    const calendarDay = moscowDay();
    if (document.hidden || quizRequestPending || isPartyPage(route.page)) return;
    if (observedServerDay === calendarDay && (!state.started || serverDay.entered || entryPending)) return;
    void refreshAccount().finally(() => {
      if (state.calendarDay === calendarDay) observedServerDay = calendarDay;
    });
  },15000);
  return true;
}
