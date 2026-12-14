import { quizProgress } from './progress-api.js';

const app = document.querySelector('#app');

const databaseProgress = document.body.dataset.progress === 'database';
const vkLaunch = document.body.dataset.platform === 'vk';
if (vkLaunch && /^desktop_/.test(new URLSearchParams(location.search).get('vk_platform') ?? '')) {
  document.body.dataset.vkLayout = 'desktop';
}
const storageKey = databaseProgress ? 'historical-archive-database-settings-v1' : 'historical-archive-progress-v1';

function showLegalDocuments(documents, proceed, message = '') {
  const main = document.createElement('main');
  main.id = 'main';
  main.className = 'frame legal-entry legal-admission';
  const form = document.createElement('form');
  form.className = 'surface stack legal-form';
  const title = document.createElement('h1');
  title.tabIndex = -1;
  title.textContent = 'Формальности с\u00a0документами';
  const text = document.createElement('p');
  text.append('Нажимая «Принять и продолжить», вы принимаете ');
  form.append(title,text);

  for (const [key, name, suffix] of [
    ['agreement','пользовательское соглашение',' и подтверждаете, что ознакомились с '],
    ['privacy','политикой конфиденциальности','.'],
  ]) {
    const {url} = documents[key];
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = name;
    text.append(link,suffix);
  }

  const guidance = document.createElement('p');
  guidance.className = 'small subtle';
  guidance.textContent = 'После входа откройте «Настройки» по значку шестерёнки вверху экрана. Там можно отключить добровольные разрешения.';
  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.className = 'small';
  status.textContent = message;
  const submit = document.createElement('button');
  submit.className = 'btn primary';
  submit.type = 'submit';
  submit.textContent = 'Принять и продолжить';
  form.append(guidance,status,submit);
  main.append(form);
  app.replaceChildren(main);
  title.focus();

  let pending = false;
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (pending) return;
    pending = true;
    submit.disabled = true;
    status.textContent = '';
    try {
      const progress = await quizProgress.acceptLegal({
        agreementVersion:documents.agreement.version,
        privacyVersion:documents.privacy.version,
      });
      proceed(progress ?? await quizProgress.load());
    } catch (error) {
      if ((error.status === 409 || error.status === 428) && error.legalDocuments) {
        showLegalDocuments(error.legalDocuments,proceed,'Документы обновились. Ознакомьтесь с новыми версиями.');
      } else {
        status.textContent = error.status === 401 ? 'Откройте игру заново из ВКонтакте.' : 'Не удалось продолжить. Попробуйте ещё раз.';
        pending = false;
        submit.disabled = false;
      }
    }
  });
}

async function fetchVkProgress(withTimeout, bridgeReady) {
  try {
    return await quizProgress.load();
  } catch (error) {
    if (error.status !== 401 || !await bridgeReady) throw error;

    const refreshed = await withTimeout(quizProgress.refreshVkLaunch(), 5000).catch(() => false);
    if (!refreshed) throw error;
    return quizProgress.load();
  }
}

async function loadVkProgress(withTimeout, bridgeReady) {
  try {
    return await fetchVkProgress(withTimeout, bridgeReady);
  } catch (error) {
    if (error.status !== 428 || !error.legalDocuments) throw error;
    return new Promise(resolve => showLegalDocuments(error.legalDocuments,resolve));
  }
}

export async function startArchivePage(showStatus, withTimeout, bridgeReady) {
  function onStorageError(error) {
    console.error(error);
    if (error.status === 429) {
      showStatus(error.message);
      return;
    }
    if (vkLaunch && error.status === 401) {
      showStatus('Откройте игру заново из ВКонтакте.');
      return;
    }
    showStatus(databaseProgress
      ? 'Не удалось загрузить данные игры. Проверьте интернет и попробуйте снова.'
      : 'Не удалось сохранить прогресс. Проверьте, разрешено ли браузеру хранить данные сайта, и попробуйте снова.');
  }

  async function start() {
    let progress;
    if (vkLaunch) {
      showStatus(undefined, 'Проверяем вход через ВКонтакте…');
      try {progress = await loadVkProgress(withTimeout, bridgeReady);} catch (error) {
        onStorageError(error);
        return false;
      }
      showStatus(undefined, 'Подключаем ВКонтакте…');
      if (!await bridgeReady) {
        showStatus('Не удалось подключить функции ВКонтакте. Попробуйте ещё раз.');
        return false;
      }
      showStatus(undefined, 'Загружаем игру…');
    }
    const { startArchive } = await withTimeout(import('./app.js'), 45000);
    return await startArchive(storageKey, onStorageError, progress);
  }

  if (vkLaunch) {
    await start();
  } else if (navigator.locks) {
    await navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
      if (!lock) {
        showStatus('Архив уже открыт в другой вкладке. Закройте её и нажмите «Повторить».');
        return;
      }
      if (!await start()) return;
      // Keep one writer for this browser while the app is open.
      window.addEventListener('pageshow', event => {
        if (event.persisted) location.reload();
      });
      await new Promise(resolve => window.addEventListener('pagehide', resolve, { once: true }));
    });
  } else {
    window.addEventListener('storage', event => {
      if (event.key === storageKey) location.reload();
    });
    await start();
  }
}
