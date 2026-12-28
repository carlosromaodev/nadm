import { mkdir, writeFile } from 'node:fs/promises';

const BUYER = '22222222-2222-4222-8222-222222222222';
const CREATOR = '11111111-1111-4111-8111-111111111111';
const ADMIN = '44444444-4444-4444-8444-444444444444';
const now = new Date();
const inThreeDays = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();

const money = amount => ({ amount, currency: 'AOA' });
const deal = {
  id: 'qa-deal', reference: 'A-2481', status: 'IN_PROGRESS', escrowStatus: 'HELD',
  price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'),
  platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'qa-offer', title: 'Resposta em vídeo personalizada', kind: 'VIDEO_RESPONSE', slaHours: 72, revisionsIncluded: 1 },
  revisionCount: 0, revisionsRemaining: 1, brief: 'Um vídeo de aniversário para a Madalena, num tom alegre e próximo.',
  dueAt: inThreeDays, refundableFrom: inThreeDays, expiresAt: null, createdAt: now.toISOString(), lastMessageAt: now.toISOString(),
  acceptedAt: now.toISOString(), deliveredAt: null, approvedAt: null, settledAt: null, closedAt: null,
  counterparty: { displayName: 'Nayara Kiala' }, viewerRole: 'buyer', dispute: null, counterOffers: [], deliveries: [],
  messages: [
    { id: 'qa-m1', kind: 'TEXT', senderUserId: BUYER, body: 'Olá Nayara! Queria um vídeo para a minha irmã Madalena.', clientId: 'qa-1', createdAt: now.toISOString() },
    { id: 'qa-m2', kind: 'TEXT', senderUserId: CREATOR, body: 'Aceite! Entrego dentro do prazo combinado.', clientId: 'qa-2', createdAt: now.toISOString() },
  ],
};
const paymentDeal = {
  ...deal,
  status: 'PROPOSED',
  escrowStatus: 'PENDING',
  dueAt: null,
  refundableFrom: null,
  acceptedAt: null,
};
const offers = [
  { id: 'qa-offer', kind: 'VIDEO_RESPONSE', title: 'Resposta em vídeo personalizada', description: 'Uma resposta só para ti.', price: money('1800000'), slaHours: 72, revisionsIncluded: 1, requiresBrief: true },
];
const profiles = [
  { id: CREATOR, handle: 'nayarakiala', displayName: 'Nayara Kiala', bio: 'Vídeos, beleza e conversas sem filtro.', avatarUrl: null, availabilityStatus: 'AVAILABLE', offers, category: 'Lifestyle', location: 'Luanda', responseTimeHours: 2, completedDeals: 84, verified: true },
  { id: '33333333-3333-4333-8333-333333333333', handle: 'ana.clara', displayName: 'Ana Clara', bio: 'Música e bastidores.', avatarUrl: null, availabilityStatus: 'AVAILABLE', offers: [{ ...offers[0], id: 'qa-offer-2', title: 'Mensagem de voz', price: money('950000'), slaHours: 24 }], category: 'Música', location: 'Benguela', responseTimeHours: 1, completedDeals: 126, verified: true },
];
const contentByHandle = {
  nayarakiala: [
    { id: 'qa-content-1', kind: 'PHOTO', title: 'Nos bastidores', caption: 'Um bocadinho do que aconteceu hoje. Que tema queres ver a seguir?', visibility: 'PUBLIC', price: null, publishedAt: now.toISOString(), coverUrl: null, access: 'GRANTED', media: [] },
    { id: 'qa-content-2', kind: 'VIDEO', title: 'Pergunta do dia', caption: 'Respondo às vossas perguntas numa conversa só nossa.', visibility: 'PUBLIC', price: null, publishedAt: new Date(now.getTime() - 3600000).toISOString(), coverUrl: null, access: 'GRANTED', media: [] },
  ],
  'ana.clara': [
    { id: 'qa-content-3', kind: 'PHOTO', title: 'Ensaio', caption: 'A preparar uma coisa bonita para vocês.', visibility: 'PUBLIC', price: null, publishedAt: new Date(now.getTime() - 7200000).toISOString(), coverUrl: null, access: 'GRANTED', media: [] },
  ],
};
const creatorProfile = {
  ...profiles[0],
  isOwner: true,
  settings: { expressPhone: '+244923111111', category: 'Lifestyle', location: 'Luanda' },
};
const wallet = {
  available: money('6480000'),
  reserved: money('1710000'),
  pending: money('950000'),
  recomputedAt: now.toISOString(),
  entries: Array.from({ length: 10 }, (_, index) => ({
    id: `qa-wallet-${index}`,
    description: index === 0 ? 'Resposta em vídeo · A-2481' : 'Trabalho concluído',
    kind: 'DEAL_RELEASE',
    account: 'AVAILABLE',
    direction: 'CREDIT',
    amount: money(String(420000 + index * 85000)),
    dealId: index === 0 ? deal.id : null,
    occurredAt: new Date(now.getFullYear(), now.getMonth() - index, 12).toISOString(),
  })),
};
const playlist = {
  id: 'qa-playlist', kind: 'PLAYLIST', title: 'Maquilhagem do início ao fim',
  caption: 'Seis vídeos, do preparo da pele ao acabamento.', visibility: 'PUBLIC',
  price: money('1200000'), publishedAt: now.toISOString(), coverUrl: null, access: 'LOCKED',
  unlockOfferId: 'qa-unlock',
  media: [
    { id: 'qa-media-1', mimeType: 'video/mp4', url: '', title: 'Preparo da pele' },
    { id: 'qa-media-2', mimeType: 'video/mp4', url: '', title: 'Base e correcção' },
  ],
};
const reviews = [
  { id: 'qa-review', rating: 5, body: 'Chegou no dia seguinte e falou o nome dela.', publishedAt: now.toISOString() },
];
const metrics = {
  negocio: { dealsCriados: 184, dealsAceites: 171, dealsConcluidos: 158, dealsDisputados: 4 },
  dinheiro: { retidoMinor: '142000000', libertadoMinor: '981500000', devolvidoMinor: '18900000' },
  integridade: { divergenciasAbertas: 1, eventosPorProcessar: 0, intencoesPresas: 0 },
  filas: { disputasAbertas: 1, levantamentosPorDecidir: 1, identidadesPorDecidir: 1 },
};
const findings = [
  { id: 'qa-finding', kind: 'WALLET_DIVERGENCE', severity: 'CRITICAL', status: 'OPEN', subjectType: 'wallet', subjectId: 'qa-wallet', detail: 'A projecção não bate com o razão.', metadata: {}, detectedAt: new Date(now.getTime() - 7200000).toISOString(), resolvedAt: null, resolutionNote: null },
];
const disputes = [
  { id: 'qa-dispute', dealId: deal.id, status: 'OPEN', resolution: null, reason: 'Entrega fora do combinado', decisionNote: null, openedByUserId: BUYER, openedAt: new Date(now.getTime() - 5 * 86400000).toISOString(), decidedAt: null },
];
/** O servidor a medir. A sonda não arranca nada; aponta para o que já corre. */
const ORIGIN = process.env.NADM_QA_ORIGIN?.trim() || 'http://127.0.0.1:3001';
let activeRoute = '';

export async function verifyDesktopV7({ send, evaluate, setRequestHandler }) {
  const output = '/tmp/nadm-design-qa/desktop-v7';
  await mkdir(output, { recursive: true });

  setRequestHandler(request => {
    const url = new URL(request.url);
    if (url.pathname === '/api/deals/qa-deal') return { body: activeRoute.endsWith('/pagar') ? paymentDeal : deal };
    if (url.pathname === '/api/deals') return { body: { data: [deal] } };
    if (url.pathname === '/api/profiles') return { body: { profiles } };
    if (url.pathname === '/api/profiles/me') return { body: creatorProfile };
    const content = url.pathname.match(/^\/api\/profiles\/([^/]+)\/content$/);
    if (content) return { body: { items: [...(contentByHandle[decodeURIComponent(content[1])] ?? []), playlist] } };
    if (/^\/api\/profiles\/[^/]+\/content\/qa-playlist$/.test(url.pathname)) return { body: playlist };
    const one = url.pathname.match(/^\/api\/profiles\/([^/]+)$/);
    if (one && one[1] !== 'me') {
      const profile = profiles.find(item => item.handle === decodeURIComponent(one[1]));
      return profile ? { body: profile } : null;
    }
    if (/^\/api\/profiles\/[^/]+\/reviews$/.test(url.pathname)) return { body: { data: reviews } };
    if (/^\/api\/profiles\/[^/]+\/social-accounts$/.test(url.pathname)) return { body: { accounts: [] } };
    if (url.pathname === '/api/admin/metrics') return { body: metrics };
    if (url.pathname === '/api/admin/reconciliation') return { body: { data: findings } };
    if (url.pathname === '/api/admin/disputes') return { body: { data: disputes } };
    if (url.pathname === '/api/admin/identity-verifications') return { body: { data: [{ id: 'qa-identity-open', documentType: 'BI', documentNumber: '••••7788', fullName: 'Mauro Kiaku', status: 'PENDING', rejectionReason: null, submittedAt: new Date(now.getTime() - 50000000).toISOString(), reviewedAt: null }] } };
    if (url.pathname === '/api/admin/payouts') return { body: { data: [{ id: 'qa-admin-payout', status: 'APPROVED', amount: money('9620000'), fee: money('0'), net: money('9620000'), method: 'MULTICAIXA_EXPRESS', destination: '+244 9•• ••• 222', failureReason: null, requestedAt: new Date(now.getTime() - 90000000).toISOString(), approvedAt: null, settledAt: null }] } };
    if (url.pathname === '/api/admin/audit') return { body: { data: [{ id: 'qa-audit', actorUserId: ADMIN, actorKind: 'ADMIN', action: 'dispute.resolved', subjectType: 'dispute', subjectId: 'qa', metadata: null, createdAt: now.toISOString() }] } };
    if (url.pathname === '/api/admin/disputes/deals/qa-deal/conversation') return { body: { ...deal, dispute: disputes[0] } };
    if (url.pathname === '/api/wallet') return { body: wallet };
    if (url.pathname === '/api/payouts') return { body: { data: [{ id: 'qa-payout', status: 'PAID', amount: money('2500000'), fee: money('0'), net: money('2500000'), method: 'MULTICAIXA_EXPRESS', destination: '+244 9•• ••• 111', failureReason: null, requestedAt: new Date(now.getTime() - 86400000).toISOString(), approvedAt: new Date(now.getTime() - 82000000).toISOString(), settledAt: new Date(now.getTime() - 80000000).toISOString() }] } };
    if (url.pathname === '/api/identity-verifications') return { body: { data: [{ id: 'qa-identity', documentType: 'BI', documentNumber: '••••1234', fullName: 'Nayara Kiala', status: 'APPROVED', rejectionReason: null, submittedAt: now.toISOString(), reviewedAt: now.toISOString() }] } };
    if (url.pathname === '/api/availability') return { body: { data: [] } };
    return null;
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });

  const allCases = [
    { route: '/nayarakiala', actor: '', mode: 'buyer', marker: '.profile-desktop-layout', mobileMarker: '.profile-mobile-flow', label: 'W1' },
    { route: '/estudio', actor: CREATOR, mode: 'creator', marker: '.w2-link', mobileMarker: '.studio-queue-mobile', label: 'W2' },
    { route: '/marca', actor: BUYER, mode: 'brand', marker: '.brand-sidebar-card', mobileMarker: '.app-screen', label: 'W3' },
    { route: '/nayarakiala/playlist/qa-playlist', actor: BUYER, mode: 'buyer', marker: '.content-unlock', mobileMarker: '.content-mobile-actions', label: 'W4' },
    { route: '/admin', actor: ADMIN, mode: 'buyer', marker: '.w6-table-head', mobileMarker: '.w6-table-row', label: 'W6' },
    { route: '/inicio', actor: BUYER, mode: 'buyer', marker: '.v7-viewer-header', mobileMarker: '.home-v4-top > header', label: 'W7' },
    { route: '/deals/qa-deal', actor: BUYER, mode: 'buyer', marker: '.v7-deal-side', mobileMarker: '.v7-deal-conversation', label: 'W8' },
    { route: '/deals/qa-deal/pagar', actor: BUYER, mode: 'buyer', marker: '.v7-payment-hero', mobileMarker: '.v7-payment-mobile-card', label: 'W9' },
    { route: '/entrar', actor: '', mode: 'buyer', marker: '.v7-login-auth', mobileMarker: '.p21-stage', label: 'W10' },
    { route: '/wallet', actor: CREATOR, mode: 'creator', marker: '.v7-wallet-chart', mobileMarker: '.wallet-highlight', label: 'W11' },
  ];
  const labelFilter = process.env.NADM_QA_LABEL?.trim();
  const cases = labelFilter ? allCases.filter(item => item.label === labelFilter) : allCases;
  if (!cases.length) throw new Error(`Unknown desktop v7 QA label: ${labelFilter}`);
  const results = [];

  for (const width of [1024, 1440]) {
    for (const item of cases) {
      activeRoute = item.route;
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const setup = await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('nadm.theme','dark');${item.actor ? `localStorage.setItem('nadm.dev-user',${JSON.stringify(item.actor)});localStorage.setItem('nadm.mode',${JSON.stringify(item.mode)});` : `localStorage.removeItem('nadm.dev-user');localStorage.removeItem('nadm.mode');`}` });
      await send('Page.navigate', { url: ORIGIN + item.route });
      // Avoid evaluating in the execution context that Chrome is replacing
      // during a full document navigation.
      await new Promise(done => setTimeout(done, 500));
      const deadline = Date.now() + 60_000;
      let ready = false;
      while (Date.now() < deadline) {
        ready = await evaluate(`location.pathname===${JSON.stringify(item.route)} && document.readyState==='complete' && (()=>{const e=document.querySelector(${JSON.stringify(item.marker)});return !!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0})() && !document.querySelector('svg[role=status]')`);
        if (ready) break;
        await new Promise(done => setTimeout(done, 400));
      }
      await evaluate('document.fonts.ready');
      await new Promise(done => setTimeout(done, 500));
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: setup.identifier });

      const result = await evaluate(`(() => {
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
        const marker=document.querySelector(${JSON.stringify(item.marker)});
        const controls=[...document.querySelectorAll('button,a,input,select,textarea')].filter(visible);
        return {
          route:location.pathname,width:innerWidth,ready:${ready},marker:marker?{width:Math.round(marker.getBoundingClientRect().width),height:Math.round(marker.getBoundingClientRect().height)}:null,
          overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main')].filter(visible).some(e=>e.scrollWidth>e.clientWidth+1),
          unnamed:controls.filter(e=>!e.innerText?.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.labels?.length).length,
          mainCount:[...document.querySelectorAll('main')].filter(visible).length,
          nav:[...document.querySelectorAll('nav a')].filter(visible).map(e=>e.textContent.trim()),
          title:document.querySelector('h1')?.textContent?.trim()??null,
        };
      })()`);
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(`${output}/${item.label}-${width}.png`, Buffer.from(shot.data, 'base64'));
      results.push({ label: item.label, ...result });
      console.log(JSON.stringify({ label: item.label, width, ready: result.ready, overflow: result.overflow, unnamed: result.unnamed, marker: result.marker }));
    }
  }

  // O mesmo DOM mantém a composição móvel original abaixo do breakpoint.
  for (const item of cases) {
    activeRoute = item.route;
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const setup = await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('nadm.theme','dark');${item.actor ? `localStorage.setItem('nadm.dev-user',${JSON.stringify(item.actor)});localStorage.setItem('nadm.mode',${JSON.stringify(item.mode)});` : `localStorage.removeItem('nadm.dev-user');localStorage.removeItem('nadm.mode');`}` });
    await send('Page.navigate', { url: ORIGIN + item.route });
    await new Promise(done => setTimeout(done, 500));
    const deadline = Date.now() + 60_000;
    let ready = false;
    while (Date.now() < deadline) {
      ready = await evaluate(`location.pathname===${JSON.stringify(item.route)} && document.readyState==='complete' && (()=>{const e=document.querySelector(${JSON.stringify(item.mobileMarker)});return !!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0})() && !document.querySelector('svg[role=status]')`);
      if (ready) break;
      await new Promise(done => setTimeout(done, 400));
    }
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: setup.identifier });
    const mobile = await evaluate(`(() => {const desktop=document.querySelector(${JSON.stringify(item.marker)});const mobile=document.querySelector(${JSON.stringify(item.mobileMarker)});return {ready:${ready},desktopVisible:!!desktop&&desktop.getBoundingClientRect().width>0,mobileVisible:!!mobile&&mobile.getBoundingClientRect().width>0,overflow:document.documentElement.scrollWidth>innerWidth+1,mainCount:[...document.querySelectorAll('main')].filter(e=>e.getBoundingClientRect().width>0).length}})()`);
    results.push({ label: `${item.label}-mobile`, width: 390, ...mobile });
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(`${output}/${item.label}-mobile.png`, Buffer.from(shot.data, 'base64'));
  }
  const reportName = labelFilter ? `report-${labelFilter}.json` : 'report.json';
  await writeFile(`${output}/${reportName}`, JSON.stringify(results, null, 2));
  await send('Fetch.disable');

  const failures = results.filter(result => result.label.endsWith('-mobile')
    ? !result.ready || result.desktopVisible || !result.mobileVisible || result.overflow || result.mainCount !== 1
    : !result.ready || result.overflow || result.unnamed || result.mainCount !== 1);
  if (failures.length) throw new Error('Desktop v7 visual QA failed: ' + JSON.stringify(failures));
}
