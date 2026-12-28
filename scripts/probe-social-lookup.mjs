// Sonda de fornecedores de contagem: mede o que responde, quanto demora e com
// que número. Não altera nada — serve para decidir com dados em vez de palpites.
//
//   node scripts/probe-social-lookup.mjs carlosromaodev
//
// Só inteiros exactos contam. Uma abreviação («48,2 mil») aparece no relatório
// como `aproximado`, e não é candidata a contagem.

const handle = (process.argv[2] ?? 'carlosromaodev').replace(/^@/, '').toLowerCase();
const AGENTE = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const TIMEOUT_MS = 20_000;

const exacto = valor => {
  if (typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0) return BigInt(valor);
  if (typeof valor === 'string' && /^\d{1,16}$/.test(valor)) return BigInt(valor);
  return null;
};

async function tentar(nome, rede, executar) {
  const inicio = Date.now();
  try {
    const resultado = await executar();
    return { nome, rede, ms: Date.now() - inicio, ...resultado };
  } catch (erro) {
    return { nome, rede, ms: Date.now() - inicio, estado: 'erro', detalhe: String(erro.message ?? erro).slice(0, 120) };
  }
}

async function obter(url, cabecalhos = {}) {
  const resposta = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': AGENTE, 'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8', ...cabecalhos },
  });
  return { http: resposta.status, corpo: await resposta.text() };
}

/** Procura o inteiro nos sítios onde cada rede o costuma pôr no estado embutido. */
function contarNoHtml(html, padroes) {
  for (const padrao of padroes) {
    const achado = padrao.exec(html);
    const conta = achado ? exacto(achado[1]) : null;
    if (conta !== null) return conta;
  }
  return null;
}

/** As abreviações servem para perceber se a página tem o dado — nunca como contagem. */
function aproximadoNoHtml(html) {
  const achado = /([\d.,]+\s*(?:K|M|mil|milhões|mi))\s*(?:Followers|seguidores|subscribers|subscritores|inscritos)/i.exec(html);
  return achado ? achado[1].trim() : null;
}

const sondas = [
  // ── Instagram ─────────────────────────────────────────────────────────────
  ['instagram · web_profile_info (x-ig-app-id)', 'instagram', async () => {
    // O endpoint valida Sec-Fetch antes da autenticação. Sem estes cabeçalhos
    // devolve `SecFetch Policy violation`, escondendo o `401 require_login` que
    // interessa à comparação das vias anónima e autenticada.
    const { http, corpo } = await obter(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${handle}`, {
      Accept: '*/*', Referer: 'https://www.instagram.com/', Priority: 'u=1, i',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'X-ASBD-ID': '129477', 'X-IG-App-ID': '936619743392459', 'X-Requested-With': 'XMLHttpRequest',
      'Sec-CH-Prefers-Color-Scheme': 'dark', 'Sec-CH-UA-Mobile': '?0', 'Sec-CH-UA-Model': '""',
      'Sec-CH-UA-Platform': '"Linux"', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin',
    });
    if (http !== 200) return { estado: 'http', http, detalhe: corpo.slice(0, 80) };
    const dados = JSON.parse(corpo);
    const conta = exacto(dados?.data?.user?.edge_followed_by?.count);
    return conta === null ? { estado: 'sem contagem', http } : { estado: 'ok', http, contagem: conta.toString() };
  }],
  ['instagram · HTML público', 'instagram', async () => {
    const { http, corpo } = await obter(`https://www.instagram.com/${handle}/`);
    const conta = contarNoHtml(corpo, [/"edge_followed_by":\{"count":(\d{1,16})/, /"follower_count":(\d{1,16})/]);
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo) };
  }],

  // ── TikTok ────────────────────────────────────────────────────────────────
  ['tiktok · HTML público', 'tiktok', async () => {
    const { http, corpo } = await obter(`https://www.tiktok.com/@${handle}`);
    const conta = contarNoHtml(corpo, [/"followerCount":(\d{1,16})/, /"fans":(\d{1,16})/]);
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo) };
  }],
  ['tiktok · oembed', 'tiktok', async () => {
    const { http, corpo } = await obter(`https://www.tiktok.com/oembed?url=https://www.tiktok.com/@${handle}`);
    if (http !== 200) return { estado: 'http', http };
    // O oembed confirma que a conta existe, mas não traz seguidores.
    return { estado: 'sem contagem', http, detalhe: 'oembed não publica seguidores' };
  }],

  // ── Facebook ──────────────────────────────────────────────────────────────
  ['facebook · OpenGraph público', 'facebook', async () => {
    // Facebook devolve hoje erro 400 ao HTTP simples que finge ser Chrome, mas
    // serve os metadados completos das Pages a um colector que se identifica.
    const { http, corpo } = await obter(`https://www.facebook.com/${handle}/`, {
      'User-Agent': 'NaDM-social-metrics/1.0', 'Accept-Language': 'en-US,en;q=0.9',
    });
    if (http !== 200) return { estado: 'http', http };
    const meta = /<meta\b[^>]*(?:property|name)=["'](?:og:description|description|twitter:description)["'][^>]*content=["']([^"']*)["']/gi;
    for (const tag of corpo.matchAll(meta)) {
      const raw = /(?:^|[^\d,.])((?:\d{1,3}(?:,\d{3})+)|\d+)\s+followers\b/i.exec(tag[1])?.[1];
      const conta = raw ? exacto(raw.replaceAll(',', '')) : null;
      if (conta !== null) return { estado: 'ok', http, contagem: conta.toString() };
    }
    return { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo), detalhe: 'Page sem inteiro no OpenGraph' };
  }],

  // ── YouTube ───────────────────────────────────────────────────────────────
  ['youtube · HTML público', 'youtube', async () => {
    const { http, corpo } = await obter(`https://www.youtube.com/@${handle}`);
    const conta = contarNoHtml(corpo, [/"subscriberCount":"?(\d{1,16})"?/]);
    const texto = /"subscriberCountText":\{"simpleText":"([^"]+)"/.exec(corpo)?.[1]
      ?? /(\d[\d.,]*\s*(?:K|M|mil|mi)?)\s*(?:subscribers|subscritores|inscritos)/i.exec(corpo)?.[1];
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: texto ?? null };
  }],

  // ── X, Threads, Twitch ────────────────────────────────────────────────────
  ['x · HTML público', 'x', async () => {
    const { http, corpo } = await obter(`https://x.com/${handle}`);
    const conta = contarNoHtml(corpo, [/"followers_count":(\d{1,16})/]);
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo) };
  }],
  ['threads · HTML público', 'threads', async () => {
    const { http, corpo } = await obter(`https://www.threads.net/@${handle}`);
    const conta = contarNoHtml(corpo, [/"follower_count":(\d{1,16})/, /"followerCount":(\d{1,16})/]);
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo) };
  }],
  ['twitch · HTML público', 'twitch', async () => {
    const { http, corpo } = await obter(`https://www.twitch.tv/${handle}`);
    const conta = contarNoHtml(corpo, [/"followers":\{"totalCount":(\d{1,16})/]);
    return conta !== null ? { estado: 'ok', http, contagem: conta.toString() }
      : { estado: 'sem contagem', http, aproximado: aproximadoNoHtml(corpo) };
  }],
  ['twitch · GQL público (client-id de cliente web)', 'twitch', async () => {
    const resposta = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ user(login: "${handle}") { followers { totalCount } } }` }),
    });
    const corpo = await resposta.text();
    if (resposta.status !== 200) return { estado: 'http', http: resposta.status, detalhe: corpo.slice(0, 80) };
    const conta = exacto(JSON.parse(corpo)?.data?.user?.followers?.totalCount);
    return conta === null ? { estado: 'sem contagem', http: 200, detalhe: corpo.slice(0, 80) }
      : { estado: 'ok', http: 200, contagem: conta.toString() };
  }],
];

const resultados = [];
for (const [nome, rede, executar] of sondas) resultados.push(await tentar(nome, rede, executar));

const largura = Math.max(...resultados.map(r => r.nome.length));
console.log(`\nSonda de contagem para @${handle}\n`);
for (const r of resultados) {
  const marca = r.estado === 'ok' ? '✓' : r.estado === 'erro' ? '✗' : '·';
  const detalhe = r.contagem ? `${r.contagem} seguidores`
    : r.aproximado ? `só aproximado: ${r.aproximado}`
    : r.detalhe ?? r.estado;
  console.log(`${marca} ${r.nome.padEnd(largura)}  ${String(r.ms).padStart(6)}ms  http=${r.http ?? '—'}  ${detalhe}`);
}
console.log();
