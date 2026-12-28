// Mede o fallback oficial da Bright Data exactamente como a API o usa:
// CLI local → Web Unlocker → pipeline de perfil, sem chamadas REST próprias.
//
//   node scripts/probe-brightdata.mjs instagram carlosromaodev
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const cliEntry = require.resolve('@brightdata/cli/dist/index.js');

const rede = (process.argv[2] ?? 'instagram').toLowerCase();
const handle = (process.argv[3] ?? 'carlosromaodev').replace(/^@/, '');
const envFile = Object.fromEntries((await readFile(new URL('../.env', import.meta.url), 'utf8'))
  .split('\n').filter(linha => linha.includes('=') && !linha.trim().startsWith('#'))
  .map(linha => [linha.slice(0, linha.indexOf('=')).trim(), linha.slice(linha.indexOf('=') + 1).trim()]));

const apiKey = envFile.BRIGHT_DATA_API_TOKEN;
const zone = envFile.BRIGHT_DATA_UNLOCKER_ZONE;
const timeoutMs = Number(envFile.BRIGHT_DATA_CLI_TIMEOUT_MS ?? 90_000);
if (!apiKey) { console.error('Sem BRIGHT_DATA_API_TOKEN no .env'); process.exit(1); }

const urls = {
  instagram: `https://www.instagram.com/${handle}/`,
  tiktok: `https://www.tiktok.com/@${handle}`,
  facebook: `https://www.facebook.com/${handle}/`,
  youtube: `https://www.youtube.com/@${handle}`,
  x: `https://x.com/${handle}`,
  threads: `https://www.threads.net/@${handle}`,
};
const pipelines = {
  instagram: 'instagram_profiles',
  tiktok: 'tiktok_profiles',
  youtube: 'youtube_profiles',
};
const url = urls[rede];
if (!url) { console.error(`Rede sem probe CLI: ${rede}`); process.exit(1); }

const childEnv = {
  BRIGHTDATA_API_KEY: apiKey,
  BRIGHTDATA_POLLING_TIMEOUT: String(Math.max(1, Math.floor(timeoutMs / 1_000))),
  NO_COLOR: '1',
};
if (zone) childEnv.BRIGHTDATA_UNLOCKER_ZONE = zone;
for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR']) {
  if (process.env[key]) childEnv[key] = process.env[key];
}

const inicio = Date.now();
const desde = () => `${((Date.now() - inicio) / 1_000).toFixed(1)}s`;
const run = async args => (await execFileAsync(process.execPath, [cliEntry, ...args], {
  encoding: 'utf8', env: childEnv, timeout: timeoutMs + 5_000, maxBuffer: 8 * 1024 * 1024,
})).stdout;
const exactFromText = text => {
  const patterns = [
    /["'](?:followers_count|follower_count|followers|subscriber_count|subscribers_count|subscribers)["']\s*:\s*["']?(\d{1,16})/i,
    /(?:followers_count|follower_count|subscriber_count)\\?"?\s*[:=]\s*\\?"?(\d{1,16})/i,
  ];
  return patterns.map(pattern => text.match(pattern)?.[1]).find(Boolean) ?? null;
};

console.log(`\nBright Data CLI · ${rede} · @${handle}\n`);

if (zone && rede !== 'youtube') {
  try {
    const html = await run(['scrape', url, '--format', 'html', '--zone', zone]);
    const seguidores = exactFromText(html);
    console.log(`scrape    ${desde()}  bytes=${Buffer.byteLength(html)}  seguidores=${seguidores ?? 'não encontrado'}`);
    if (seguidores !== null) {
      console.log(`\nTEMPO TOTAL ATÉ AO NÚMERO: ${desde()}\n`);
      process.exit(0);
    }
  } catch {
    // O probe replica a cadeia: uma página indisponível ainda pode cair no pipeline.
    console.log(`scrape    ${desde()}  indisponível`);
  }
}

const pipeline = pipelines[rede];
if (!pipeline) {
  console.error(`\nSem contagem exacta e sem pipeline de perfil para ${rede}.\n`);
  process.exit(1);
}

try {
  const output = await run([
    'pipelines', pipeline, url, '--format', 'json', '--json',
    '--timeout', String(Math.max(1, Math.floor(timeoutMs / 1_000))),
  ]);
  const seguidores = exactFromText(output);
  console.log(`pipeline  ${desde()}  bytes=${Buffer.byteLength(output)}  seguidores=${seguidores ?? 'não encontrado'}`);
  if (seguidores === null) process.exitCode = 1;
  else console.log(`\nTEMPO TOTAL ATÉ AO NÚMERO: ${desde()}\n`);
} catch {
  console.error(`pipeline  ${desde()}  indisponível (detalhes ocultos para proteger a credencial)`);
  process.exitCode = 1;
}
