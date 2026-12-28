import { mkdir, writeFile } from 'node:fs/promises';

// Read-only smoke and local UI interactions. Does not submit business operations.
export async function verifyDesignV4({ send, evaluate }) {
  const output = '/tmp/nadm-design-qa/v4';
  await mkdir(output, { recursive: true });
  const results = [];
  const cases = [
    ['/inicio', 375, 'dark'], ['/inicio', 768, 'light'], ['/inicio', 1440, 'light'],
    ['/meu', 375, 'dark'], ['/meu', 768, 'light'],
    ['/conversas', 375, 'dark'], ['/conversas', 1440, 'light'],
    ['/marca', 375, 'dark'], ['/marca', 1440, 'light'],
    ['/marca/criadores', 375, 'dark'], ['/marca/criadores', 1440, 'light'],
    ['/marca/caixa', 375, 'light'], ['/marca/campanhas', 768, 'dark'],
    ['/nelsonbeats', 375, 'dark'], ['/definicoes', 375, 'light'],
    ['/admin', 375, 'dark'],
    ['/estudio', 375, 'dark', 'creator'], ['/estudio', 1440, 'light', 'creator'],
    ['/estudio/caixa', 375, 'light', 'creator'], ['/estudio/publicar', 768, 'dark', 'creator'],
    ['/wallet', 375, 'dark', 'creator'], ['/wallet/identidade', 375, 'light', 'creator'],
    ['/nelsonbeats', 375, 'light', 'creator'], ['/nelsonbeats', 768, 'dark', 'creator'], ['/nelsonbeats', 1440, 'light', 'creator'],
    ['/kiza', 375, 'dark'], ['/kiza', 768, 'light'], ['/kiza', 1440, 'dark'],
  ];
  for (const [route, width, skin, actor = 'buyer'] of cases) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
    const themeSetup = await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('nadm.theme',${JSON.stringify(skin)});localStorage.setItem('nadm.dev-user',${JSON.stringify(actor === 'creator' ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222')});localStorage.setItem('nadm.mode',${JSON.stringify(actor)});` });
    await send('Page.navigate', { url: 'http://127.0.0.1:3001' + route });
    const deadline = Date.now() + 85000;
    let ready = false;
    while (Date.now() < deadline) {
      ready = await evaluate(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('h1') && !document.querySelector('svg[role=status]')`);
      if (ready) break;
      await new Promise(done => setTimeout(done, 500));
    }
    await evaluate('document.fonts.ready');
    await new Promise(done => setTimeout(done, 1200));
    const result = await evaluate(`(() => {
      const visible = e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
      return { path:location.pathname, ready:${ready}, width:innerWidth,
        overflow: document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('main')].filter(visible).some(e => e.scrollWidth > e.clientWidth + 1),
        dimensions:[...document.querySelectorAll('main')].filter(visible).map(e=>({width:e.clientWidth,scroll:e.scrollWidth})),
        mainCount:[...document.querySelectorAll('main')].filter(visible).length,
        missingLabels:[...document.querySelectorAll('button,input,select,textarea')].filter(visible).filter(e=>!e.innerText?.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.labels?.length).length,
        title:document.querySelector('h1')?.innerText,
        nav:[...document.querySelectorAll('nav a')].filter(visible).map(e=>({label:e.innerText,href:e.getAttribute('href')})),
        text:document.body.innerText.slice(0,1400),
        overflowNodes:[...document.querySelectorAll('main *')].filter(visible).filter(e=>e.getBoundingClientRect().right>innerWidth+2 && e.closest('.rolo')?.tagName==='MAIN').slice(0,5).map(e=>e.outerHTML.slice(0,180)) };
    })()`);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: themeSetup.identifier });
    const filename = `${route.replaceAll('/', '-')}-${width}-${skin}`;
    await writeFile(`${output}/${filename}.png`, Buffer.from(shot.data, 'base64'));
    results.push(result);
    await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ route, width, skin, ready: result.ready, overflow: result.overflow, mainCount: result.mainCount, missingLabels: result.missingLabels }));
    if ((route === '/inicio' || route === '/kiza') && width === 375) {
      const reaction = await evaluate(`(() => { const e=[...document.querySelectorAll('.content-like')].find(e=>e.getBoundingClientRect().width>0); if(!e)return null; e.scrollIntoView({block:'center'}); return {id:e.dataset.contentId,pressed:e.getAttribute('aria-pressed'),href:e.closest('article').querySelector('a[href*="/p/"],a[href*="/playlist/"]')?.getAttribute('href')}; })()`);
      if (!reaction) throw new Error('Missing publication reaction on ' + route);
      const selector = '.content-like[data-content-id="' + reaction.id + '"]';
      await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getBoundingClientRect().width>0).click()`);
      await new Promise(done => setTimeout(done, 60));
      const animated = await evaluate(`(() => {const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getBoundingClientRect().width>0);return {pressed:e.getAttribute('aria-pressed'),animation:getComputedStyle(e.querySelector('svg')).animationName};})()`);
      if (animated.pressed === reaction.pressed || !animated.animation.includes('v4-like-pop')) throw new Error('Reaction did not toggle and animate');
      if (route === '/inicio' && reaction.href) {
        await evaluate(`document.querySelector('a[href="'+${JSON.stringify(reaction.href)}+'"]').click()`);
        const deadline = Date.now() + 85000;
        let restored = false;
        while (Date.now() < deadline) {
          restored = await evaluate(`location.pathname===${JSON.stringify(reaction.href)} && !!document.querySelector(${JSON.stringify(selector)})`);
          if (restored) break;
          await new Promise(done => setTimeout(done, 500));
        }
        if (!restored) throw new Error('Publication did not open from feed');
        await new Promise(done => setTimeout(done, 300));
        if (await evaluate(`document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-pressed')`) !== animated.pressed) throw new Error('Reaction was not restored on publication');
      }
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getBoundingClientRect().width>0).click()`);
      if (await evaluate(`getComputedStyle([...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getBoundingClientRect().width>0).querySelector('svg')).animationName`) !== 'none') throw new Error('Reaction ignores reduced motion');
      await send('Emulation.setEmulatedMedia', { features: [] });
      console.log(JSON.stringify({ route, reaction: 'toggle + animation + reduced motion passed' }));
    }
    if (route === '/nelsonbeats' && width === 375) {
      await evaluate(`document.querySelector('button[aria-controls="profile-reach-details"]').click()`);
      await new Promise(done => setTimeout(done, 350));
      if (!await evaluate(`document.querySelector('button[aria-controls="profile-reach-details"]').getAttribute('aria-expanded')==='true' && document.querySelector('#profile-reach-details').getBoundingClientRect().height>20`)) throw new Error('Reach disclosure did not open');
      await evaluate(`[...document.querySelectorAll('.profile-tabs button')].find(e=>e.textContent==='Contratar').click()`);
      if (!await evaluate(`[...document.querySelectorAll('.profile-tabs button')].find(e=>e.textContent==='Contratar').getAttribute('aria-pressed')==='true' && document.querySelector('.profile-tab-content').innerText.includes('Prazo:')`)) throw new Error('Profile offers tab did not open');
      await evaluate(`[...document.querySelectorAll('.profile-tabs button')].find(e=>e.textContent==='Reputação').click()`);
      if (!await evaluate(`[...document.querySelectorAll('.profile-tabs button')].find(e=>e.textContent==='Reputação').getAttribute('aria-pressed')==='true'`)) throw new Error('Profile reputation tab did not open');
    }
    if (route === '/meu' && width === 375) {
      await evaluate(`[...document.querySelectorAll('button')].find(e=>e.textContent==='Bilhetes')?.click()`);
      await new Promise(done => setTimeout(done, 200));
      if (!await evaluate(`document.body.innerText.includes('Bilhetes ainda indisponíveis')`)) throw new Error('Library ticket state missing');
    }
    if (route === '/marca/criadores' && width === 375) {
      const label = await evaluate(`document.querySelector('button[aria-label^="Guardar "]')?.getAttribute('aria-label')`);
      if (label) {
        await evaluate(`document.querySelector('button[aria-label^="Guardar "]')?.click()`);
        await new Promise(done => setTimeout(done, 200));
        if (!await evaluate(`document.body.innerText.includes('Rever seleção')`)) throw new Error('Shortlist did not open');
      }
    }
  }
  await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
  const failures = results.filter(result => !result.ready || result.overflow || result.mainCount !== 1 || result.missingLabels);
  if (failures.length) throw new Error('Visual QA failures: ' + JSON.stringify(failures.map(({ path, width, overflow, mainCount, missingLabels }) => ({ path, width, overflow, mainCount, missingLabels }))));
}
