import { mkdir, writeFile } from 'node:fs/promises';
const output = '/tmp/nadm-design-qa/social';
export async function verifySocialAccounts({ send, evaluate }) {
  await mkdir(output, { recursive: true });
  const results = [];
  for (const width of [375, 768, 1440]) for (const skin of ['dark', 'light']) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width === 375 });
    await evaluate(`localStorage.setItem('nadm.theme', ${JSON.stringify(skin)});localStorage.setItem('nadm.dev-user','11111111-1111-4111-8111-111111111111');localStorage.setItem('nadm.mode','creator')`);
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/estudio/perfil' });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && !await evaluate(`!!document.querySelector('.social-editor input')`)) await new Promise(resolve => setTimeout(resolve, 200));
    await evaluate(`document.documentElement.setAttribute('data-skin',${JSON.stringify(skin)});document.querySelector('.social-editor')?.scrollIntoView({block:'start'})`);
    await new Promise(resolve => setTimeout(resolve, 450));
    const checks = await evaluate(`(() => {const card=document.querySelector('.social-editor');const inputs=[...card.querySelectorAll('input')];const buttons=[...card.querySelectorAll('button')];return {inputs:inputs.length,labelled:inputs.every(input=>input.labels.length>0), disabled:buttons.filter(button=>button.textContent.includes('Consultar')).every(button=>button.disabled),notice:card.textContent.includes('precisa da chave Bright Data'),overflow:card.scrollWidth>card.clientWidth+1 || document.documentElement.scrollWidth>innerWidth,buttonHeight:buttons.every(button=>button.getBoundingClientRect().height>=44)}})()`);
    if (checks.inputs !== 3 || !checks.labelled || !checks.disabled || !checks.notice || checks.overflow || !checks.buttonHeight) throw new Error(`Editor social ${width}/${skin}: ${JSON.stringify(checks)}`);
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${output}/editor-${width}-${skin}.png`, Buffer.from(screenshot.data, 'base64'));
    results.push({ width, skin, page: 'editor', checks });
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/nelsonbeats' });
    const profileDeadline = Date.now() + 20_000;
    while (Date.now() < profileDeadline && !await evaluate(`!!document.querySelector('.profile-reach-card')`)) await new Promise(resolve => setTimeout(resolve, 200));
    await evaluate(`document.documentElement.setAttribute('data-skin',${JSON.stringify(skin)});if(innerWidth<1024)document.querySelector('.profile-reach-card button').click()`);
    await new Promise(resolve => setTimeout(resolve, 400));
    const profile = await evaluate(`({overflow:document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('main')].some(main=>main.scrollWidth>main.clientWidth+1), expanded:innerWidth>=1024 || document.querySelector('.profile-reach-card button').getAttribute('aria-expanded')==='true', manage:[...document.querySelectorAll('a')].some(a=>a.getBoundingClientRect().width>0 && a.textContent.includes('Gerir as minhas redes')),claim:document.body.textContent.includes('sem verificação de titularidade')})`);
    if (profile.overflow || !profile.expanded || !profile.manage || !profile.claim) throw new Error(`Perfil social ${width}/${skin}: ${JSON.stringify(profile)}`);
    const profileShot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${output}/profile-${width}-${skin}.png`, Buffer.from(profileShot.data, 'base64'));
    results.push({ width, skin, page: 'profile', checks: profile });
  }
  await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
  console.log(`Social QA: ${results.length} verificações aprovadas (375/768/1440, claro/escuro).`);
}
