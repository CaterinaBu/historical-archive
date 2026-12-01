import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { openDatabase } from '../server/database.js';
import { createArchiveServer } from '../server/index.js';

test('VK onboarding and profile sharing in Chromium', {skip:!process.env.ARCHIVE_BROWSER_TEST,timeout:90000}, async () => {
  const { chromium } = await import('playwright');
  const database = await openDatabase({directory:'memory://'});
  const date = new Date();
  const appId = '11000003', secret = 'local-chromium-fixture';
  const documents = Object.fromEntries(['terms','policy','processing','publication'].map(key =>
    [key,{version:key+'-v1',text:'Документ для браузерной проверки'}]));
  const server = await createArchiveServer(database,()=>date,{appId,secret,legal:{
    documents,durationDays:30,conditions:{none:'Без ограничений.',limited:'Только просмотр.'},
  }});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const launchUrl = user => {
    const params = `vk_app_id=${appId}&vk_ts=${Math.floor(+date/1000)}&vk_user_id=${user}`;
    return `${origin}/?${params}&sign=${createHmac('sha256',secret).update(params).digest('base64url')}`;
  };
  let browser;
  try {
    const portable = (await import('@sparticuz/chromium')).default;
    browser = await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
    async function open(user) {
      const page = await browser.newPage({viewport:{width:1100,height:850}});
      page.setDefaultTimeout(12000);
      await page.route('**/vendor/vk-bridge.js',route=>route.fulfill({
        contentType:'text/javascript',
        body:`window.profileCalls=0;window.vkBridge={async send(method){
          if(method === 'VKWebAppGetUserInfo') {
            window.profileCalls++;
            return {id:${user},first_name:'Анна',last_name:'Тестова',photo_100:'https://sun9-1.userapi.com/sample.jpg'};
          }
          return {};
        }};`,
      }));
      await page.route('https://sun9-1.userapi.com/**',route=>route.fulfill({status:204}));
      await page.goto(launchUrl(user));
      return page;
    }
    const owner = await open(501);
    const viewer = await open(502);
    async function enterAnonymously(page) {
      await page.getByRole('heading',{name:'Перед началом игры'}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Начать работу'}).count(),0);
      assert.equal(await page.getByRole('link',{name:'Пользовательское соглашение'}).getAttribute('href'),'/legal/terms');
      const [terms,policy] = ['terms','policy'].map(name=>page.locator(`input[name="${name}"]`));
      await terms.check();
      await page.getByRole('button',{name:'Продолжить'}).click();
      assert.equal(await page.getByRole('heading',{name:'Перед началом игры'}).count(),1);
      await policy.check();
      await page.getByRole('button',{name:'Продолжить'}).click();
      await page.getByRole('button',{name:'Играть анонимно'}).click();
      await page.getByText('В рейтингах вы будете отображаться анонимно. Ваши результаты и место сохранятся.').waitFor();
      await page.getByRole('button',{name:'Продолжить'}).click();
      await page.locator('.hero').waitFor();
      const setup = page.locator('dialog[open]').getByRole('button',{name:'Продолжить',exact:true});
      if (await setup.count()) await setup.click();
      assert.equal(await page.evaluate(()=>window.profileCalls),0);
    }
    await enterAnonymously(owner);
    await enterAnonymously(viewer);
    await owner.reload();
    await owner.locator('.hero').waitFor();
    assert.equal(await owner.evaluate(()=>window.profileCalls),0);
    assert.equal(await owner.getByRole('heading',{name:'Перед началом игры'}).count(),0);
    await database.query('UPDATE archive_players SET reputation=9,finds=finds || $1::jsonb WHERE vk_user_id=$2',
      ['{"23":true}','501']);
    await database.query('UPDATE archive_players SET finds=finds || $1::jsonb WHERE vk_user_id=$2',
      ['{"23":true}','502']);
    await viewer.locator('nav button[data-id="ratings"]:visible').click();
    const rival = viewer.locator('.rank-row:not(.current)');
    await rival.waitFor();
    const alias = await rival.locator('strong').innerText();
    assert.match(alias,/^Архивист /u);
    assert.equal(await rival.locator('.rank-avatar svg').count(),1);
    await owner.getByRole('button',{name:'Настройки',exact:true}).click();
    await owner.getByRole('button',{name:'Отображение в рейтингах'}).click();
    await owner.getByRole('button',{name:'Показывать имя и аватар из VK'}).click();
    const consent = owner.locator('dialog[open] form');
    await consent.locator('[name="processing"]').check();
    await consent.locator('[name="name"]').check();
    await consent.locator('[name="photo"]').check();
    await consent.locator('[name="conditions"]').selectOption('limited');
    await consent.locator('[name="subjectName"]').fill('Тестова Анна');
    await consent.locator('[name="subjectContact"]').fill('tester@example.invalid');
    const submit = consent.getByRole('button',{name:'Подтвердить и получить профиль из VK'});
    await submit.click();
    assert.equal(await owner.evaluate(()=>window.profileCalls),0);
    await consent.locator('[name="publication"]').check();
    await submit.click();
    await viewer.getByText('Анна Тестова').waitFor();
    assert.equal(await owner.evaluate(()=>window.profileCalls),1);
    assert.equal(await rival.locator('.rank-avatar img').count(),1);
    await owner.getByRole('button',{name:'Отображение в рейтингах'}).click();
    await owner.getByRole('button',{name:'Отозвать согласие и играть анонимно'}).click();
    await rival.getByText(alias,{exact:true}).waitFor();
    assert.equal(await rival.locator('.rank-avatar img').count(),0);
    await viewer.reload();
    await viewer.locator('nav button[data-id="ratings"]:visible').click();
    await rival.getByText(alias,{exact:true}).waitFor();
    assert.equal(await viewer.getByText('Анна Тестова').count(),0);
  } finally {
    await browser?.close();
    await new Promise(resolve=>{server.close(resolve); server.closeAllConnections();});
    await database.close();
  }
});
