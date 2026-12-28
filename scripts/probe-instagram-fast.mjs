// Compara vias rápidas próprias com o fallback Bright Data pelo CLI oficial.
//
//   node scripts/probe-instagram-fast.mjs carlosromaodev
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const cliEntry = require.resolve('@brightdata/cli/dist/index.js');

const handle = (process.argv[2] ?? 'carlosromaodev').replace(/^@/, '').toLowerCase();
const env = Object.fromEntries((await readFile(new URL('../.env', import.meta.url), 'utf8'))
  .split('\n').filter(l => l.includes('=') && !l.trim().startsWith('#'))
  .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const apiKey = env.BRIGHT_DATA_API_TOKEN;
const zone = env.BRIGHT_DATA_UNLOCKER_ZONE;

const AGENTE = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const T = 45_000;
const exacto = v => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) ? BigInt(v)
  : (typeof v === 'string' && /^\d{1,16}$/.test(v)) ? BigInt(v) : null;

const contarIg = html => {
  for (const padrao of [/"edge_followed_by":\{"count":(\d{1,16})/, /"follower_count":(\d{1,16})/, /"followerCount":(\d{1,16})/]) {
    const c = exacto(padrao.exec(html)?.[1]);
    if (c !== null) return c;
  }
  return null;
};

async function medir(nome, executar) {
  const t = Date.now();
  try { const r = await executar(); return { nome, ms: Date.now() - t, ...r }; }
  catch (e) { return { nome, ms: Date.now() - t, estado: 'erro', detalhe: String(e.message ?? e).slice(0, 110) }; }
}

const sondas = [];

// ── 1. Web Unlocker pelo CLI local; nenhum endpoint REST Bright Data aqui. ──
if (apiKey && zone) {
  sondas.push(['bright data cli · scrape (instagram)', async () => {
    const childEnv = { BRIGHTDATA_API_KEY: apiKey, BRIGHTDATA_UNLOCKER_ZONE: zone, NO_COLOR: '1' };
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR']) {
      if (process.env[key]) childEnv[key] = process.env[key];
    }
    const { stdout: corpo } = await execFileAsync(process.execPath, [
      cliEntry, 'scrape', `https://www.instagram.com/${handle}/`, '--format', 'html', '--zone', zone,
    ], { encoding: 'utf8', env: childEnv, timeout: T, maxBuffer: 8 * 1024 * 1024 });
    const conta = contarIg(corpo);
    return conta !== null ? { estado: 'ok', contagem: conta.toString() }
      : { estado: 'sem contagem', detalhe: `${corpo.length} bytes` };
  }]);
}

// ── 2. Espelhos públicos de perfis do Instagram, sem chave. ─────────────────
const espelhos = [
  ['imginn', `https://imginn.com/${handle}/`],
  ['instanavigation', `https://instanavigation.com/profile/${handle}`],
  ['picnob', `https://www.picnob.com/profile/${handle}/`],
  ['pixwox', `https://www.pixwox.com/profile/${handle}/`],
  ['sotwe', `https://www.sotwe.com/${handle}`],
];
for (const [nome, url] of espelhos) {
  sondas.push([`espelho · ${nome}`, async () => {
    const r = await fetch(url, { headers: { 'User-Agent': AGENTE, 'Accept-Language': 'pt-PT,pt;q=0.9' }, signal: AbortSignal.timeout(T) });
    const corpo = await r.text();
    if (!r.ok) return { estado: 'http', http: r.status };
    const conta = contarIg(corpo)
      // Os espelhos costumam escrever o número em texto, com separadores.
      ?? exacto((/([\d.,\s]{1,20})\s*(?:followers|seguidores)/i.exec(corpo)?.[1] ?? '').replace(/[.,\s]/g, ''));
    return conta !== null ? { estado: 'ok', http: r.status, contagem: conta.toString() }
      : { estado: 'sem contagem', http: r.status, detalhe: `${corpo.length} bytes` };
  }]);
}

// ── 3. TikTok directo, para comparar. ───────────────────────────────────────
sondas.push(['tiktok · directo (referência)', async () => {
  const r = await fetch(`https://www.tiktok.com/@${handle}`, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(T) });
  const corpo = await r.text();
  const conta = exacto(/"followerCount":(\d{1,16})/.exec(corpo)?.[1]);
  return conta !== null ? { estado: 'ok', http: r.status, contagem: conta.toString() } : { estado: 'sem contagem', http: r.status };
}]);

const resultados = [];
for (const [nome, executar] of sondas) resultados.push(await medir(nome, executar));

const largura = Math.max(...resultados.map(r => r.nome.length));
console.log(`\nVias rápidas para @${handle}\n`);
for (const r of resultados) {
  const marca = r.estado === 'ok' ? '✓' : r.estado === 'erro' ? '✗' : '·';
  const detalhe = r.contagem ? `${r.contagem} seguidores` : r.detalhe ?? r.estado;
  console.log(`${marca} ${r.nome.padEnd(largura)}  ${String(r.ms).padStart(6)}ms  http=${r.http ?? '—'}  ${detalhe}`);
}
console.log();
