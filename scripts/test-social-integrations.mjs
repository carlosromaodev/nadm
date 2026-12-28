import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, ...parseEnv(await readFile(new URL('../apps/api/.env', import.meta.url), 'utf8')) };
const database = `nadm_social_qa_${process.pid}_${Date.now()}`;
function run(command, args, childEnv = env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env: childEnv, stdio: 'inherit' });
    child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${command} falhou (${code}).`)));
  });
}
function databaseUrl(value) { const url = new URL(value); url.pathname = `/${database}`; return url.toString(); }
let created = false;
try {
  await run('docker', ['exec', 'nadm_postgres', 'psql', '-U', 'nadm', '-d', 'postgres', '-c', `CREATE DATABASE "${database}"`]); created = true;
  const isolated = { ...env, DATABASE_URL: databaseUrl(env.DATABASE_URL), DIRECT_DATABASE_URL: databaseUrl(env.DIRECT_DATABASE_URL),
    SMS_PROVIDER: 'fake', SOCIAL_METRICS_PROVIDER: 'fake', DEAL_DEADLINE_SWEEP_MS: '0', OUTBOX_SWEEP_MS: '0', RECONCILIATION_SWEEP_MS: '0' };
  await run('npm', ['run', 'db:migrate', '-w', 'apps/api'], isolated);
  await run('npm', ['run', 'test:e2e', '-w', 'apps/api', '--', 'test/social-accounts.e2e-spec.ts', '--maxWorkers=1', '--minWorkers=1'], isolated);
} finally {
  if (created && /^nadm_social_qa_\d+_\d+$/.test(database)) await run('docker', ['exec', 'nadm_postgres', 'psql', '-U', 'nadm', '-d', 'postgres', '-c', `DROP DATABASE "${database}"`]);
}
