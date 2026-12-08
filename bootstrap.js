import { quizProgress } from './progress-api.js';

const app = document.querySelector('#app');

function showStatus(message) {
  const text = document.createElement('p');
  text.setAttribute('role', 'status');
  text.textContent = message;
  const retry = document.createElement('button');
  retry.className = 'btn primary';
  retry.type = 'button';
  retry.textContent = 'Повторить';
  retry.addEventListener('click', () => location.reload());
  const panel = document.createElement('section');
  panel.className = 'frame surface stack';
  panel.append(text, retry);
  app.replaceChildren(panel);
}

const databaseProgress = document.body.dataset.progress === 'database';
const vkLaunch = document.body.dataset.platform === 'vk';
if (vkLaunch && /^desktop_/.test(new URLSearchParams(location.search).get('vk_platform') ?? '')) {
  document.body.dataset.vkLayout = 'desktop';
}
const storageKey = databaseProgress ? 'historical-archive-database-settings-v1' : 'historical-archive-progress-v1';

function onStorageError(error) {
  console.error(error);
  if (vkLaunch && error.status === 401) {
    showStatus('Откройте игру заново из ВКонтакте.');
    return;
  }
  showStatus(databaseProgress
    ? 'Не удалось загрузить данные игры. Проверьте интернет и попробуйте снова.'
    : 'Не удалось сохранить прогресс. Проверьте, разрешено ли браузеру хранить данные сайта, и попробуйте снова.');
}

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
    const {url,version} = documents[key];
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = name;
    link.title = `Версия ${version}`;
    text.append(link,suffix);
  }

  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.className = 'small';
  status.textContent = message;
  const submit = document.createElement('button');
  submit.className = 'btn primary';
  submit.type = 'submit';
  submit.textContent = 'Принять и продолжить';
  form.append(status,submit);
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
      await quizProgress.acceptLegal({
        agreementVersion:documents.agreement.version,
        privacyVersion:documents.privacy.version,
      });
      proceed(await quizProgress.load());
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

async function loadVkProgress() {
  try {
    return await quizProgress.load();
  } catch (error) {
    if (error.status !== 428 || !error.legalDocuments) throw error;
    return new Promise(resolve => showLegalDocuments(error.legalDocuments,resolve));
  }
}

async function start() {
  try {
    let progress;
    if (vkLaunch) {
      window.vkBridge?.send('VKWebAppInit').catch(() => console.warn('VK Bridge не подтвердил запуск.'));
      try {progress = await loadVkProgress();} catch (error) {
        onStorageError(error);
        return false;
      }
    }
    const { startArchive } = await import('./app.js');
    return await startArchive(storageKey, onStorageError, progress);
  } catch (error) {
    console.error(error);
    showStatus('Не удалось открыть архив. Попробуйте загрузить игру снова.');
    return false;
  }
}

if (vkLaunch) {
  await start();
} else if (navigator.locks) {
  navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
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
  }).catch(onStorageError);
} else {
  window.addEventListener('storage', event => {
    if (event.key === storageKey) location.reload();
  });
  await start();
}
