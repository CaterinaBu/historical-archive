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
    ? 'Не удалось открыть тестовое сохранение. Проверьте, запущен ли сервер, и попробуйте снова.'
    : 'Не удалось сохранить прогресс. Проверьте, разрешено ли браузеру хранить данные сайта, и попробуйте снова.');
}

function showLegalDocuments(documents, proceed, message = '') {
  const main = document.createElement('main');
  main.id = 'main';
  main.className = 'frame legal-entry';
  const form = document.createElement('form');
  form.className = 'surface stack';
  const title = document.createElement('h1');
  title.tabIndex = -1;
  title.textContent = 'Перед началом игры';
  const text = document.createElement('p');
  text.textContent = 'Ознакомьтесь с документами «Исторического архива», чтобы продолжить.';
  form.append(title,text);

  const checks = [];
  for (const [key, name, statement] of [
    ['agreement','Пользовательское соглашение','Принимаю пользовательское соглашение.'],
    ['privacy','Политика конфиденциальности','Подтверждаю ознакомление с политикой конфиденциальности.'],
  ]) {
    const {url,version} = documents[key];
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `${name} · версия ${version}`;
    const label = document.createElement('label');
    label.className = 'setting legal-check';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.required = true;
    label.append(check,statement);
    form.append(link,label);
    checks.push(check);
  }

  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.className = 'small';
  status.textContent = message;
  const submit = document.createElement('button');
  submit.className = 'btn primary';
  submit.type = 'submit';
  submit.textContent = 'Принять и продолжить';
  submit.disabled = true;
  form.append(submit,status);
  main.append(form);
  app.replaceChildren(main);
  title.focus();

  let pending = false;
  const checked = () => checks.every(check=>check.checked);
  const update = () => {submit.disabled = pending || !checked();};
  form.addEventListener('input',update);
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (pending || !checked()) return;
    pending = true;
    update();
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
        update();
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
