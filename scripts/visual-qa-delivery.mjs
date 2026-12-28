import { mkdir, writeFile } from 'node:fs/promises';
const output = '/tmp/nadm-design-qa/delivery';
export async function verifyDelivery({ send, evaluate, setRequestHandler }) {
  await mkdir(output, { recursive: true });
  const id = '55555555-5555-4555-8555-555555555555', results = [];
  const money = amount => ({ amount, currency: 'AOA' });
  const now = Date.now();
  let state = 'IN_PROGRESS';
  const fixture = () => ({ id, reference: 'DM-QA', status: state, escrowStatus: state === 'REFUNDED' ? 'REFUNDED' : 'HELD',
    price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'), platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
    offer: { id: 'offer', title: 'Resposta em vídeo', kind: 'CUSTOM_SERVICE', slaHours: 48, revisionsIncluded: 1 },
    revisionCount: 0, revisionsRemaining: 1, brief: 'Vídeo para a Madalena, minha irmã, que faz 18 anos no sábado. Tom alegre, a dizer o nome dela e a desejar boa sorte no exame de Biologia.',
    createdAt: new Date(now - 7_200_000).toISOString(), acceptedAt: new Date(now - 3_600_000).toISOString(),
    dueAt: new Date(now + 169_200_000).toISOString(), expiresAt: null, lastMessageAt: null, messages: [], deliveries: [], counterOffers: [],
    dispute: null, viewerRole: 'creator', counterparty: { displayName: 'Hélder QA' } });
  setRequestHandler(request => {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') throw new Error('Delivery QA never performs financial writes.');
    if (path === `/api/deals/${id}`) return { body: fixture() };
    if (path === '/api/profiles/me') return { body: { id: 'profile', userId: '11111111-1111-4111-8111-111111111111', handle: 'nelsonbeats', displayName: 'Criador QA', offers: [], settings: {}, availabilityStatus: 'AVAILABLE' } };
    return undefined; // Other reads use the local development API.
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  for (const width of [375, 768, 1440]) for (const skin of ['dark', 'light']) for (const status of ['IN_PROGRESS', 'DELIVERED', 'REFUNDED']) {
    state = status;
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width === 375 });
    await evaluate(`localStorage.clear();localStorage.setItem('nadm.theme',${JSON.stringify(skin)});localStorage.setItem('nadm.dev-user','11111111-1111-4111-8111-111111111111');localStorage.setItem('nadm.mode','creator')`);
    await send('Page.navigate', { url: `http://127.0.0.1:3001/deals/${id}/entregar` });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && !await evaluate(`!!document.querySelector('[aria-label="Prazo e pagamento"]')`)) await new Promise(done => setTimeout(done, 150));
    await evaluate(`document.documentElement.setAttribute('data-skin',${JSON.stringify(skin)})`); await new Promise(done => setTimeout(done, 450));
    const checks = await evaluate(`({overflow:document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('main,header')].some(node=>node.scrollWidth>node.clientWidth+1),timeline:document.querySelectorAll('[aria-label="Progresso da entrega"] li').length,customer:document.body.textContent.includes('Hélder QA'),net:document.body.textContent.replace(/\\s/g,'').includes('17100Kz'),note:!!document.querySelector('textarea[aria-label="A tua entrega"]'),review:document.body.textContent.includes('Em revisão'),danger:document.querySelector('[aria-label="Prazo e pagamento"]')?.classList.contains('border-danger')})`);
    if (checks.overflow || checks.timeline !== 5 || !checks.customer || checks.net !== (status !== 'REFUNDED') || checks.note !== (status === 'IN_PROGRESS') || (status === 'DELIVERED' && !checks.review) || (status === 'REFUNDED' && !checks.danger)) throw new Error(`Delivery ${width}/${skin}/${status}: ${JSON.stringify(checks)}`);
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${output}/${status.toLowerCase()}-${width}-${skin}.png`, Buffer.from(screenshot.data, 'base64')); results.push({ width, skin, status, checks });
  }
  await send('Fetch.disable'); setRequestHandler(undefined);
  await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2)); console.log(`Delivery QA: ${results.length} checks passed; fixtures only, no financial actions.`);
}
