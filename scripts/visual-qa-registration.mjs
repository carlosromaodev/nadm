import { mkdir, writeFile } from 'node:fs/promises';
const output = '/tmp/nadm-design-qa/registration';
/** Browser interactions use intercepted fixtures; actual persistence/concurrency is tested in the isolated Postgres suite. */
export async function verifyRegistration({ send, evaluate, setRequestHandler }) {
  await mkdir(output, { recursive: true });
  const results = [], calls = [];
  let social = [];
  const account = { platform: 'instagram', handle: 'qa.creator', profileUrl: 'https://www.instagram.com/qa.creator/', status: 'PENDING', followers: null, collectedAt: null };
  setRequestHandler(request => {
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path });
    if (path === '/api/social/capabilities') return { body: { available: true } };
    if (path === '/api/registration/sms') return { status: 201, body: { challengeId: '11111111-1111-4111-8111-111111111111', simulated: true, demoCode: '123456', expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAt: new Date(Date.now() + 60_000).toISOString() } };
    if (path === '/api/registration/accounts') return { status: 201, body: { userId: '44444444-4444-4444-8444-444444444444', phoneVerified: false, developmentOnly: true } };
    if (path === '/api/profiles/me/social-accounts') return { body: { accounts: social, available: true } };
    if (path.endsWith('/instagram/refresh')) { social = [account]; return { status: 201, body: account }; }
    if (path.endsWith('/instagram/poll')) { social = [{ ...account, status: 'READY', followers: '12345', collectedAt: new Date().toISOString() }]; return { status: 201, body: social[0] }; }
    if (path === '/api/profiles/qacreator' || path === '/api/profiles/me') return { status: 404, body: { message: 'Perfil não encontrado.' } };
    throw new Error('Unexpected live API request during registration QA: ' + path);
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  const waitFor = async expression => {
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      try { if (await evaluate(expression)) return; } catch { /* Navigation can briefly have no document body. */ }
      await new Promise(done => setTimeout(done, 150));
    }
    throw new Error('Registration browser wait failed: ' + expression);
  };
  const click = text => evaluate(`(() => {const button=[...document.querySelectorAll('button')].find(node=>node.textContent.includes(${JSON.stringify(text)}));if(!button || button.disabled) throw new Error('Disabled or missing button: '+${JSON.stringify(text)});button.click();})()`);
  const input = (label, value) => evaluate(`(() => {const node=[...document.querySelectorAll('input')].find(node=>node.getAttribute('aria-label')===${JSON.stringify(label)} || node.closest('label')?.textContent.includes(${JSON.stringify(label)}));if(!node)throw new Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,${JSON.stringify(value)});node.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const capture = async (page, width, skin) => {
    await new Promise(done => setTimeout(done, 500));
    const checks = await evaluate(`(() => { const main=document.querySelector('main'); const footerAction=document.querySelector('.screen-footer button'); const actionRect=footerAction?.getBoundingClientRect(); return {overflow:document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('main,dialog')].some(node=>node.scrollWidth>node.clientWidth+1),labelled:[...document.querySelectorAll('input')].every(node=>node.labels.length || node.getAttribute('aria-label')),main:document.querySelectorAll('main').length, dialog:!!document.querySelector('dialog[open]'), focusInDialog:!document.querySelector('dialog[open]') || document.querySelector('dialog[open]').contains(document.activeElement),mainScroll:{scrollHeight:main?.scrollHeight,clientHeight:main?.clientHeight,scrollable:!!main && main.scrollHeight>main.clientHeight+1},footerAction:{exists:!!footerAction,visible:!!actionRect && actionRect.top>=0 && actionRect.bottom<=innerHeight}}; })()`);
    if (checks.overflow || !checks.labelled || checks.main !== 1 || !checks.focusInDialog) throw new Error(`${page} ${width}/${skin}: ${JSON.stringify(checks)}`);
    const image = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${output}/${page}-${width}-${skin}.png`, Buffer.from(image.data, 'base64')); results.push({ page, width, skin, checks });
  };
  const viewports = process.env.QA_VIEWPORTS
    ? process.env.QA_VIEWPORTS.split(',').map(value => {
      const [width, height] = value.split('x').map(Number);
      if (!width || !height) throw new Error(`Invalid QA_VIEWPORTS entry: ${value}`);
      return { width, height };
    })
    : [375, 768, 1440].map(width => ({ width, height: 844 }));
  for (const { width, height } of viewports) for (const skin of ['dark', 'light']) {
    social = []; calls.length = 0;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 375 });
    await evaluate(`localStorage.clear();localStorage.setItem('nadm.theme',${JSON.stringify(skin)})`);
    const previousDocument = await evaluate(`performance.timeOrigin`);
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/criar-perfil' });
    await waitFor(`performance.timeOrigin !== ${JSON.stringify(previousDocument)}`);
    await waitFor(`document.body.textContent.includes('O que vens fazer')`);
    await evaluate(`document.documentElement.setAttribute('data-skin',${JSON.stringify(skin)})`);
    await capture('account-kind', width, skin);
    await click('Represento uma marca');
    const brandTheme = await evaluate(`({marker:document.querySelector('.app-screen')?.getAttribute('data-conta'),lime:getComputedStyle(document.querySelector('.app-screen')).getPropertyValue('--color-lime').trim()})`);
    if (brandTheme.marker !== 'marca' || !brandTheme.lime.includes('c7b3ff')) throw new Error(`Brand theme did not switch to lilac: ${JSON.stringify(brandTheme)}`);
    await capture('account-brand', width, skin);
    await click('Quero vender o que faço'); await click('Criar conta de criador');
    await input('Nome do perfil', 'qacreator'); await waitFor(`document.body.textContent.includes('Disponível:')`);
    await evaluate(`document.querySelector('footer button').click()`); await waitFor(`document.body.textContent.includes('As tuas redes')`);
    await click('Instagram'); await input('Instagram · nome de utilizador', '@qa.creator'); await click('Confirmo que estas contas');
    await click('Procurar'); await waitFor(`!!document.querySelector('dialog[open] input[type=tel]')`);
    await capture('sms-number', width, skin);
    await input('Número de telefone', '923444555'); await click('Receber código por SMS'); await waitFor(`!!document.querySelector('input[autocomplete=one-time-code]')`);
    await capture('sms-code', width, skin);
    await input('Código de seis dígitos', '123456'); await click('Confirmar número e continuar');
    await waitFor(`!document.querySelector('dialog[open]') && (document.body.textContent.includes('a consultar em segundo plano') || document.body.textContent.includes('12 345') || document.body.textContent.includes('12 345'))`);
    await waitFor(`document.body.textContent.includes('seguidores') && (document.body.textContent.includes('12 345') || document.body.textContent.includes('12 345'))`);
    if (calls.some(call => call.path === '/api/profiles' || call.path === '/api/dev/session') || calls.filter(call => call.path.endsWith('/instagram/refresh')).length !== 1) throw new Error('Follower lookup must run once, before publishing a profile.');
    const followerLayout = await evaluate(`(() => {
      const title = document.querySelector('.screen-header h1');
      const titleBox = title?.parentElement;
      const headerRow = titleBox?.parentElement;
      const instagram = [...document.querySelectorAll('.p22-network-choice')].find(node => node.textContent.includes('Instagram'));
      const footerButton = document.querySelector('.screen-footer button');
      const main = document.querySelector('main');
      const rect = node => node ? Object.fromEntries(['x','y','left','right','top','bottom','width','height'].map(key => [key, node.getBoundingClientRect()[key]])) : null;
      const style = node => node ? Object.fromEntries(['overflow','overflowX','clipPath','maskImage','whiteSpace','display','minWidth'].map(key => [key, getComputedStyle(node)[key]])) : null;
      const titleRect = rect(title);
      const sampleX = titleRect ? Math.min(titleRect.right - 1, titleRect.left + 2) : 0;
      const sampleY = titleRect ? titleRect.top + titleRect.height / 2 : 0;
      return {
        title: { text: title?.textContent, rect: titleRect, scrollWidth: title?.scrollWidth, offsetWidth: title?.offsetWidth, scrollLeft: title?.scrollLeft, style: style(title) },
        titleBox: { rect: rect(titleBox), scrollWidth: titleBox?.scrollWidth, offsetWidth: titleBox?.offsetWidth, scrollLeft: titleBox?.scrollLeft, style: style(titleBox) },
        headerRow: { rect: rect(headerRow), scrollWidth: headerRow?.scrollWidth, offsetWidth: headerRow?.offsetWidth, scrollLeft: headerRow?.scrollLeft, style: style(headerRow) },
        hit: document.elementFromPoint(sampleX, sampleY)?.outerHTML.slice(0, 180),
        instagram: { text: instagram?.textContent, rect: rect(instagram), scrollWidth: instagram?.scrollWidth, offsetWidth: instagram?.offsetWidth, scrollHeight: instagram?.scrollHeight, offsetHeight: instagram?.offsetHeight, style: style(instagram) },
        viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
        main: { rect: rect(main), scrollHeight: main?.scrollHeight, clientHeight: main?.clientHeight, overflowY: main ? getComputedStyle(main).overflowY : null },
        footerAction: { rect: rect(footerButton), visible: !!footerButton && rect(footerButton).bottom <= innerHeight && rect(footerButton).top >= 0 },
      };
    })()`);
    await new Promise(done => setTimeout(done, 2000));
    const followerLayoutAfter = await evaluate(`(() => { const title=document.querySelector('.screen-header h1'); const box=title?.parentElement; const rect=node=>node?({left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,top:node.getBoundingClientRect().top,bottom:node.getBoundingClientRect().bottom,width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height}):null; return {title:rect(title),box:rect(box),titleScrollLeft:title?.scrollLeft,boxScrollLeft:box?.scrollLeft,hit:title?document.elementFromPoint(title.getBoundingClientRect().left+2,title.getBoundingClientRect().top+title.getBoundingClientRect().height/2)?.outerHTML.slice(0,180):null};})()`);
    console.log(`Followers layout ${width}x${height}/${skin}:`, JSON.stringify({ before: followerLayout, after: followerLayoutAfter }));
    if (followerLayout.instagram.scrollHeight > followerLayout.instagram.offsetHeight + 1) throw new Error(`Instagram wrapped at ${width}x${height}/${skin}: ${JSON.stringify(followerLayout.instagram)}`);
    await capture('followers-ready', width, skin);
    await evaluate(`document.querySelector('footer button').click()`); await waitFor(`document.body.textContent.includes('A tua foto')`);
    await capture('profile-photo', width, skin);
    await click('Saltar'); await waitFor(`document.body.textContent.includes('Como te apresentas')`);
    await capture('profile-details', width, skin);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const reduced = await evaluate(`[...document.querySelectorAll('.anima-sobe,.anima-flor')].every(node=>getComputedStyle(node).animationName==='none')`);
    if (!reduced) throw new Error('Reduced motion ignored.');
    await send('Emulation.setEmulatedMedia', { features: [] });
    results.push({ page: 'reduced-motion', width, skin, checks: { reduced } });
  }
  await send('Fetch.disable'); setRequestHandler(undefined);
  await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
  console.log(`Registration QA: ${results.length} checks passed, isolated browser fixtures, no live SMS/lookup/account writes.`);
}
