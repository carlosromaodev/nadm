import { mkdir, writeFile } from 'node:fs/promises';

/**
 * A sonda da consola de operação (`NaDMAdminScreen.dc.html`).
 *
 * Percorre as áreas da consola com dados interceptados e exige, em cada uma: a
 * área pedida aberta, uma região principal visível, ausência de transbordo e
 * controlos com nome acessível. Mede em 1440 e 1280 px, que são as larguras em
 * que a consola se usa, e confirma que **a barra do catálogo de design não está
 * lá** — a navegação é a da própria consola.
 */

const ADMIN = '44444444-4444-4444-8444-444444444444';
const now = new Date();
const money = amount => ({ amount, currency: 'AOA' });
const deal = {
  id: 'qa-deal', reference: 'A-2481', status: 'DELIVERED', escrowStatus: 'HELD',
  price: money('1800000'), buyerFee: money('90000'), amount: money('1890000'),
  platformFee: money('180000'), creatorFee: money('90000'), creatorNet: money('1710000'),
  offer: { id: 'qa-offer', title: 'Resposta em vídeo', kind: 'VIDEO_RESPONSE', slaHours: 72, revisionsIncluded: 1 },
  revisionCount: 1, revisionsRemaining: 0, brief: 'Um vídeo para a Madalena.',
  dueAt: new Date(now.getTime() - 86400000).toISOString(), expiresAt: null,
  createdAt: new Date(now.getTime() - 7 * 86400000).toISOString(), lastMessageAt: null,
  viewerRole: 'creator', messages: [],
  deliveries: [{ id: 'd1', version: 1, note: 'O briefing dizia Madalena.', submittedAt: new Date(now.getTime() - 2 * 86400000).toISOString(), acceptedAt: null }],
};
const metrics = {
  negocio: { dealsCriados: 184, dealsAceites: 171, dealsConcluidos: 158, dealsDisputados: 4 },
  dinheiro: { retidoMinor: '142000000', libertadoMinor: '981500000', devolvidoMinor: '18900000' },
  integridade: { divergenciasAbertas: 1, eventosPorProcessar: 0, intencoesPresas: 2 },
  filas: { disputasAbertas: 1, levantamentosPorDecidir: 1, identidadesPorDecidir: 1 },
};
const findings = [{ id: 'qa-finding', kind: 'WALLET_DIVERGENCE', severity: 'CRITICAL', status: 'OPEN', subjectType: 'wallet', subjectId: 'qa-wallet', detail: 'A projecção não bate com o razão.', metadata: {}, detectedAt: new Date(now.getTime() - 7200000).toISOString(), resolvedAt: null, resolutionNote: null }];
const disputes = [{ id: 'qa-dispute', dealId: deal.id, status: 'OPEN', resolution: null, reason: 'Entrega fora do combinado', decisionNote: null, openedByUserId: 'buyer', openedAt: new Date(now.getTime() - 5 * 86400000).toISOString(), decidedAt: null }];
const profiles = [
  { id: 'c1', handle: 'nayarakiala', displayName: 'Nayara Kiala', bio: 'Beleza e cabelo em Luanda.', avatarUrl: null, availabilityStatus: 'AVAILABLE', offers: [{ id: 'o1', kind: 'VIDEO_RESPONSE', title: 'Resposta em vídeo', description: null, price: money('1800000'), slaHours: 72, revisionsIncluded: 1, requiresBrief: true }], category: 'Beleza', location: 'Luanda', responseTimeHours: 2, completedDeals: 84, verified: true },
  { id: 'c2', handle: 'edu.nzinga', displayName: 'Edú Nzinga', bio: 'Música.', avatarUrl: null, availabilityStatus: 'PAUSED', offers: [], category: 'Música', location: 'Benguela', responseTimeHours: 6, completedDeals: 12, verified: false },
];
const audit = Array.from({ length: 12 }, (_, index) => ({
  id: `qa-audit-${index}`, actorUserId: ADMIN, actorKind: index % 3 ? 'ADMIN' : 'SYSTEM',
  action: ['dispute.resolved', 'payout.paid', 'identity.approved', 'admin.conversation_read', 'user.suspended', 'deal.created'][index % 6],
  subjectType: 'deal', subjectId: 'qa-subject-' + index, metadata: null,
  createdAt: new Date(now.getTime() - index * 3600000).toISOString(),
}));

const ORIGIN = process.env.NADM_QA_ORIGIN?.trim() || 'http://127.0.0.1:3001';

export async function verifyAdmin({ send, evaluate, setRequestHandler }) {
  const output = '/tmp/nadm-design-qa/admin';
  await mkdir(output, { recursive: true });

  setRequestHandler(request => {
    const url = new URL(request.url);
    if (url.pathname === '/api/admin/metrics') return { body: metrics };
    if (url.pathname === '/api/admin/reconciliation') return { body: { data: findings } };
    if (url.pathname === '/api/admin/disputes') return { body: { data: disputes } };
    if (url.pathname === '/api/admin/disputes/deals/qa-deal/conversation') return { body: { ...deal, dispute: disputes[0] } };
    if (url.pathname === '/api/admin/identity-verifications') return { body: { data: [{ id: 'qa-id', documentType: 'BI', documentNumber: '••••7788', fullName: 'Mauro Kiaku', status: 'PENDING', rejectionReason: null, submittedAt: new Date(now.getTime() - 50000000).toISOString(), reviewedAt: null }] } };
    if (url.pathname === '/api/admin/payouts') return { body: { data: [{ id: 'qa-payout', status: 'APPROVED', amount: money('9620000'), fee: money('0'), net: money('9620000'), method: 'MULTICAIXA_EXPRESS', destination: '+244 9•• ••• 222', failureReason: null, requestedAt: new Date(now.getTime() - 90000000).toISOString(), approvedAt: null, settledAt: null }] } };
    if (url.pathname === '/api/admin/audit') return { body: { data: audit } };
    if (url.pathname === '/api/profiles') return { body: { profiles } };
    const content = url.pathname.match(/^\/api\/profiles\/([^/]+)\/content$/);
    if (content) return { body: { items: [{ id: 'qa-content', kind: 'VIDEO', title: 'Base que aguenta o calor', caption: 'Um vídeo curto.', visibility: 'PUBLIC', price: null, publishedAt: now.toISOString(), coverUrl: null, access: 'GRANTED', media: [] }] } };
    return null;
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });

  // Uma por grupo mais as que mexem em dinheiro: cobre os sete grupos da consola.
  const todas = [
    { area: '', marker: '.w6-table', label: 'posto' },
    { area: 'visao', marker: '.admin-grid-12', label: 'visao' },
    { area: 'analytics', marker: '.admin-pair', label: 'analytics' },
    { area: 'sistema', marker: '.admin-kpis', label: 'sistema' },
    { area: 'auditoria', marker: '.admin-audit-row', label: 'auditoria' },
    { area: 'utilizadores', marker: '.admin-panel', label: 'utilizadores' },
    { area: 'criadores', marker: '.admin-creator-row', label: 'criadores' },
    { area: 'perfis', marker: '.admin-profile-row', label: 'perfis' },
    { area: 'conteudo', marker: '.admin-content-row', label: 'conteudo' },
    { area: 'moderacao', marker: '.admin-panel', label: 'moderacao' },
    { area: 'pagamentos', marker: '.admin-kpis', label: 'pagamentos' },
    { area: 'carteiras', marker: '.admin-panel-rule', label: 'carteiras' },
    { area: 'levantamentos', marker: '.w6-table', label: 'levantamentos' },
    { area: 'disputas', marker: '.w6-table', label: 'disputas' },
    { area: 'kyc', marker: '.w6-table', label: 'kyc' },
    { area: 'notificacoes', marker: '.admin-kpis', label: 'notificacoes' },
    { area: 'equipa', marker: '.admin-roles', label: 'equipa' },
    { area: 'u360', marker: '.admin-area', label: 'u360' },
    { area: 'suporte', marker: '.admin-area', label: 'suporte' },
    { area: 'flags', marker: '.admin-area', label: 'flags' },
  ];
  const filtro = process.env.NADM_QA_AREA?.trim();
  const casos = filtro ? todas.filter(item => item.label === filtro) : todas;
  if (!casos.length) throw new Error(`Área desconhecida: ${filtro}`);
  const results = [];

  for (const width of [1440, 1280]) {
    for (const item of casos) {
      const rota = item.area ? `/admin?area=${item.area}` : '/admin';
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const setup = await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('nadm.theme','dark');localStorage.setItem('nadm.dev-user',${JSON.stringify(ADMIN)});` });
      await send('Page.navigate', { url: ORIGIN + rota });
      await new Promise(done => setTimeout(done, 500));
      const deadline = Date.now() + 60_000;
      let ready = false;
      while (Date.now() < deadline) {
        ready = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(item.marker)});return !!e&&e.getBoundingClientRect().height>0})() && document.readyState==='complete' && !document.querySelector('svg[role=status]')`);
        if (ready) break;
        await new Promise(done => setTimeout(done, 400));
      }
      await evaluate('document.fonts.ready');
      await new Promise(done => setTimeout(done, 300));
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: setup.identifier });

      const result = await evaluate(`(() => {
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
        const controls=[...document.querySelectorAll('button,a,input,select,textarea')].filter(visible);
        return {
          ready:${ready}, width:innerWidth,
          titulo:document.querySelector('h1')?.textContent?.trim()??null,
          areas:[...document.querySelectorAll('.admin-sidebar nav a')].length,
          grupos:[...document.querySelectorAll('.admin-nav-label')].length,
          overflow:document.documentElement.scrollWidth>innerWidth+1||[...document.querySelectorAll('main')].filter(visible).some(e=>e.scrollWidth>e.clientWidth+1),
          unnamed:controls.filter(e=>!e.innerText?.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.labels?.length).length,
          mainCount:[...document.querySelectorAll('main')].filter(visible).length,
          /* A barra do catálogo de design numera os ecrãs A01…A38; aqui não pode existir. */
          catalogo:/\\bA0[1-9]\\b|\\bA[12][0-9]\\b/.test(document.querySelector('.admin-sidebar')?.innerText ?? ''),
        };
      })()`);
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(`${output}/${item.label}-${width}.png`, Buffer.from(shot.data, 'base64'));
      results.push({ label: item.label, ...result });
      console.log(JSON.stringify({ label: item.label, width, ready: result.ready, overflow: result.overflow, unnamed: result.unnamed, areas: result.areas, titulo: result.titulo }));
    }
  }

  await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
  await send('Fetch.disable');

  const failures = results.filter(result => !result.ready || result.overflow || result.unnamed || result.mainCount !== 1
    || result.areas !== 30 || result.grupos !== 7 || result.catalogo);
  if (failures.length) throw new Error('Admin visual QA failed: ' + JSON.stringify(failures));
}
