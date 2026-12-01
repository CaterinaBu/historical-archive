const anonymousNotice = 'В рейтингах вы будете отображаться анонимно. Ваши результаты и место сохранятся';
const documents = {
  terms:'Пользовательское соглашение', policy:'Политика конфиденциальности',
  processing:'Согласие на получение имени, фамилии и фото из VK',
  publication:'Согласие на распространение персональных данных',
};

function documentLink(key) {
  return `<a href="/legal/${key}" target="_blank" rel="noopener noreferrer">${documents[key]}</a>`;
}

export const entryDocumentLinks = () => `${documentLink('terms')} · ${documentLink('policy')}`;

function consentForm(durationDays) {
  return `<form class="stack" data-ranking-consent>
    <p>В «Репутации», «Настрое дня» за сегодня и вчера и в «Почётных меценатах» выбранные данные увидят другие игроки. Результаты в этих таблицах учитываются при любом выборе.</p>
    <p>Срок согласия на показ данных в рейтингах — ${durationDays} дн. Согласие можно отозвать в настройках.</p>
    <fieldset class="stack compact"><legend>Получение данных из VK</legend>
      <p class="small">${documentLink('processing')}</p>
      <label><input type="checkbox" name="processing" required> Согласен на получение имени, фамилии и фото из VK для отображения в рейтингах</label>
    </fieldset>
    <fieldset class="stack compact"><legend>Показ данных другим игрокам</legend>
      <p class="small">${documentLink('publication')}</p>
      <label><input type="checkbox" name="name"> Разрешаю показать имя и фамилию из VK</label>
      <label><input type="checkbox" name="photo"> Разрешаю показать аватар из VK</label>
      <label>Условия для выбранных данных
        <select name="conditions" required>
          <option value="">Выберите условия</option>
          <option value="limited">Запретить дальнейшую передачу и обработку, кроме просмотра</option>
          <option value="none">Без дополнительных запретов и условий</option>
        </select>
      </label>
      <label>ФИО для согласия <input name="subjectName" autocomplete="name" minlength="3" maxlength="180" required></label>
      <label>Один контакт для согласия <input name="subjectContact" maxlength="220" minlength="4" required aria-describedby="consent-contact-help"></label>
      <p id="consent-contact-help" class="small subtle">Укажите email, телефон или почтовый адрес. ФИО и контакт из этой формы хранятся для подтверждения согласия и в рейтингах не показываются.</p>
      <label><input type="checkbox" name="publication" required> Даю отдельное согласие на распространение выбранных данных</label>
    </fieldset>
    <p data-privacy-status role="status"></p>
    <button class="btn primary" type="submit" value="profile">Подтвердить и получить профиль из VK</button>
    <button class="btn secondary" type="submit" value="anonymous" formnovalidate>Играть анонимно</button>
  </form>`;
}

export function createPrivacyUi(api, root) {
  let state;
  function screen(title,body) {
    root.innerHTML = `<main class="frame" id="main"><section class="surface stack" aria-labelledby="privacy-heading">
      <h1 id="privacy-heading" tabindex="-1">${title}</h1>${body}</section></main>`;
    root.querySelector('h1').focus();
    return root.querySelector('form');
  }

  function bind(form, next, submit) {
    form.addEventListener('submit',async event => {
      event.preventDefault();
      const data = new FormData(form);
      const buttons = [...form.querySelectorAll('button')];
      buttons.forEach(button => { button.disabled=true; });
      try {
        await submit(data,event.submitter?.value);
        next();
      } catch (error) {
        form.querySelector('[data-privacy-status]').textContent = error.message;
        buttons.forEach(button => { button.disabled=false; });
      }
    });
  }

  async function choose(input,mode) {
    if (mode==='anonymous') {
      state=await api.setPrivacy({choice:'anonymous'});
      return;
    }
    if (!input.has('processing') || !input.has('publication') || !(input.has('name') || input.has('photo'))) {
      throw new Error('Подтвердите оба согласия и выберите имя, аватар или оба поля.');
    }
    if (!window.vkBridge) throw new Error('Откройте игру из ВКонтакте, чтобы получить профиль.');
    const result=await api.setPrivacy({choice:'profile',processing:state.versions.processing,
      publication:state.versions.publication,name:input.has('name'),photo:input.has('photo'),
      subjectName:input.get('subjectName'),subjectContact:input.get('subjectContact'),conditions:input.get('conditions')});
    try {
      const profile = await window.vkBridge.send('VKWebAppGetUserInfo');
      const userId = new URLSearchParams(window.location.search).get('vk_user_id');
      if (String(profile?.id) !== userId) throw new Error('VK вернул другой профиль.');
      const name = result.fields.name ? [profile.first_name,profile.last_name].filter(Boolean).join(' ') : null;
      const photo = result.fields.photo ? profile.photo_100 || null : null;
      if (result.fields.photo && !photo) throw new Error('VK не передал аватар.');
      await api.setDisplay({receipt:result.receipt,name,photo});
      state=result;
    } catch {
      state=await api.setPrivacy({choice:'anonymous'});
      throw new Error('Не удалось получить профиль из VK. ' + anonymousNotice);
    }
  }

  function choiceForm() {
    return `<form class="stack" data-ranking-privacy>
      <p>Выберите, как вы будете отображаться в рейтингах. Прогресс привязан к аккаунту VK при любом выборе. Вы можете изменить способ отображения в настройках.</p>
      ${state?.choice==='anonymous'?'<p>Сейчас в рейтингах у вас игровой псевдоним и стандартный аватар.</p>':''}
      ${state?.choice==='profile'?'<p>Сейчас в рейтингах видны выбранные вами данные из VK.</p>':''}
      <p data-privacy-status role="status"></p>
      <button class="btn primary" type="submit" value="anonymous">${state?.choice==='profile'?'Отозвать согласие и играть анонимно':'Играть анонимно'}</button>
      <button class="btn secondary" type="submit" value="details">Показывать имя и аватар из VK</button>
    </form>`;
  }

  function wireChoice(form,showDetails,done) {
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (event.submitter?.value==='details') return showDetails();
      const buttons=[...form.querySelectorAll('button')];
      buttons.forEach(button=>{button.disabled=true;});
      try {
        await choose(null,'anonymous');
        done();
      } catch (error) {
        form.querySelector('[data-privacy-status]').textContent=error.message;
        buttons.forEach(button=>{button.disabled=false;});
      }
    });
  }

  return {
    enabled:()=>Boolean(state?.versions),
    async enter() {
      state=await api.privacy();
      if (!state.versions) return;
      if (!state.acceptedAt) await new Promise(resolve=>{
        const form=screen('Перед началом игры',`<form class="stack">
          <label><input type="checkbox" name="terms" required> Принимаю ${documentLink('terms')}</label>
          <label><input type="checkbox" name="policy" required> Ознакомился с документом «${documentLink('policy')}» и принимаю его</label>
          <p data-privacy-status role="status"></p>
          <button class="btn primary" type="submit">Продолжить</button></form>`);
        bind(form,resolve,async data=>{
          state=await api.acceptLegal({terms:data.has('terms')?state.versions.terms:null,
            policy:data.has('policy')?state.versions.policy:null});
        });
      });
      if (state.choice) return;
      await new Promise(resolve=>{
        function done() {
          if (state.choice==='profile') return resolve();
          const form=screen('Анонимное отображение',`<form class="stack">
            <p>${anonymousNotice}.</p><button class="btn primary" type="submit">Продолжить</button></form>`);
          form.addEventListener('submit',event=>{event.preventDefault();resolve();});
        }
        function details() {
          bind(screen('Профиль VK в рейтингах',consentForm(state.durationDays)),done,choose);
        }
        wireChoice(screen('Отображение в рейтингах',choiceForm()),details,done);
      });
    },
    async settings(show,close,invalidate) {
      state=await api.privacy();
      function done() {
        invalidate();
        if (state.choice==='profile') return close();
        show('Анонимное отображение',`<p>${anonymousNotice}.</p>`);
      }
      function details() {
        bind(show('Профиль VK в рейтингах',consentForm(state.durationDays)).querySelector('form'),done,choose);
      }
      wireChoice(show('Отображение в рейтингах',choiceForm()).querySelector('form'),details,done);
    },
  };
}
