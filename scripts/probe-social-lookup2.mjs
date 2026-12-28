// Segunda volta da sonda: afinar os que falharam e provar os mecanismos com
// contas que existem de certeza.
const AGENTE = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const T = 20_000;
const exacto = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) ? BigInt(v)
  : (typeof v === 'string' && /^\d{1,16}$/.test(v)) ? BigInt(v) : null;

async function medir(nome, executar) {
  const t = Date.now();
  try { const r = await executar(); return { nome, ms: Date.now() - t, ...r }; }
  catch (e) { return { nome, ms: Date.now() - t, estado: 'erro', detalhe: String(e.message ?? e).slice(0, 110) }; }
}

/** Os cabeçalhos que o `www.instagram.com` envia a si próprio. Sem eles é 400. */
const cabecalhosInstagram = alvo => ({
  'User-Agent': DESKTOP,
  'x-ig-app-id': '936619743392459',
  'x-requested-with': 'XMLHttpRequest',
  'x-asbd-id': '129477',
  Accept: '*/*',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: `https://www.instagram.com/${alvo}/`,
  Origin: 'https://www.instagram.com',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
});

const sondas = [
  ['instagram · web_profile_info com cabeçalhos completos (carlosromaodev)', async () => {
    const alvo = 'carlosromaodev';
    const r = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${alvo}`,
      { headers: cabecalhosInstagram(alvo), signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    if (r.status !== 200) return { estado: 'http', http: r.status, detalhe: corpo.slice(0, 90) };
    const conta = exacto(JSON.parse(corpo)?.data?.user?.edge_followed_by?.count);
    return conta === null ? { estado: 'sem contagem', http: 200, detalhe: corpo.slice(0, 90) }
      : { estado: 'ok', http: 200, contagem: conta.toString() };
  }],
  ['instagram · i.instagram com cabeçalhos completos (carlosromaodev)', async () => {
    const alvo = 'carlosromaodev';
    const r = await fetch(`https://i.instagram.com/api/v1/users/web_profile_info/?username=${alvo}`,
      { headers: cabecalhosInstagram(alvo), signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    if (r.status !== 200) return { estado: 'http', http: r.status, detalhe: corpo.slice(0, 90) };
    const conta = exacto(JSON.parse(corpo)?.data?.user?.edge_followed_by?.count);
    return conta === null ? { estado: 'sem contagem', http: 200 } : { estado: 'ok', http: 200, contagem: conta.toString() };
  }],
  ['instagram · mesma via, conta grande de controlo (instagram)', async () => {
    const alvo = 'instagram';
    const r = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${alvo}`,
      { headers: cabecalhosInstagram(alvo), signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    if (r.status !== 200) return { estado: 'http', http: r.status, detalhe: corpo.slice(0, 90) };
    const conta = exacto(JSON.parse(corpo)?.data?.user?.edge_followed_by?.count);
    return conta === null ? { estado: 'sem contagem', http: 200 } : { estado: 'ok', http: 200, contagem: conta.toString() };
  }],

  ['tiktok · confirmação com agente de secretária (carlosromaodev)', async () => {
    const r = await fetch('https://www.tiktok.com/@carlosromaodev', { headers: { 'User-Agent': DESKTOP }, signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    const conta = exacto(/"followerCount":(\d{1,16})/.exec(corpo)?.[1]);
    return conta === null ? { estado: 'sem contagem', http: r.status } : { estado: 'ok', http: r.status, contagem: conta.toString() };
  }],

  ['youtube · canal que existe, conta exacta ou arredondada (@MrBeast)', async () => {
    const r = await fetch('https://www.youtube.com/@MrBeast', { headers: { 'User-Agent': DESKTOP, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    const exactos = /"subscriberCount":"?(\d{1,16})"?/.exec(corpo)?.[1];
    const texto = /"subscriberCountText":\{"simpleText":"([^"]+)"/.exec(corpo)?.[1]
      ?? /([\d.,]+[KMB]?) subscribers/.exec(corpo)?.[1];
    return exactos ? { estado: 'ok', http: r.status, contagem: exactos }
      : { estado: 'sem contagem', http: r.status, aproximado: texto ?? null };
  }],

  ['twitch · GQL com canal que existe (ninja)', async () => {
    const r = await fetch('https://gql.twitch.tv/gql', {
      method: 'POST', signal: AbortSignal.timeout(T),
      headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ user(login: "ninja") { followers { totalCount } } }' }),
    });
    const corpo = await r.text();
    const conta = exacto(JSON.parse(corpo)?.data?.user?.followers?.totalCount);
    return conta === null ? { estado: 'sem contagem', http: r.status, detalhe: corpo.slice(0, 90) }
      : { estado: 'ok', http: r.status, contagem: conta.toString() };
  }],

  ['threads · via API do Instagram (carlosromaodev)', async () => {
    const alvo = 'carlosromaodev';
    const r = await fetch(`https://www.threads.net/@${alvo}`, {
      headers: { 'User-Agent': DESKTOP, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(T),
    });
    const corpo = await r.text();
    const conta = exacto(/"follower_count":(\d{1,16})/.exec(corpo)?.[1] ?? /"followerCount":(\d{1,16})/.exec(corpo)?.[1]);
    return conta === null ? { estado: 'sem contagem', http: r.status, detalhe: `${corpo.length} bytes` }
      : { estado: 'ok', http: r.status, contagem: conta.toString() };
  }],
];

const resultados = [];
for (const [nome, executar] of sondas) resultados.push(await medir(nome, executar));
const largura = Math.max(...resultados.map(r => r.nome.length));
console.log('');
for (const r of resultados) {
  const marca = r.estado === 'ok' ? '✓' : r.estado === 'erro' ? '✗' : '·';
  const detalhe = r.contagem ? `${r.contagem}` : r.aproximado ? `só aproximado: ${r.aproximado}` : r.detalhe ?? r.estado;
  console.log(`${marca} ${r.nome.padEnd(largura)}  ${String(r.ms).padStart(6)}ms  http=${r.http ?? '—'}  ${detalhe}`);
}
console.log('');
