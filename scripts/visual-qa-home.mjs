// Inspecção da home do design 7: mede a página em vez de confiar nela.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const saida = '/tmp/nadm-design-qa/home';
await mkdir(saida, { recursive: true });
const perfil = await mkdtemp('/tmp/nadm-home-chrome-');
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', '--user-data-dir=' + perfil, 'about:blank'], { stdio: 'ignore' });

let url;
for (let tentativa = 0; tentativa < 40; tentativa += 1) {
  try {
    const porta = (await readFile(resolve(perfil, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    url = 'http://127.0.0.1:' + porta;
    await fetch(url + '/json/version');
    break;
  } catch { url = undefined; await new Promise(pronto => setTimeout(pronto, 500)); }
}
if (!url) { chrome.kill(); throw new Error('Chrome de teste não iniciou.'); }

const alvo = await (await fetch(url + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((pronto, falha) => { ws.addEventListener('open', pronto, { once: true }); ws.addEventListener('error', falha, { once: true }); });

let id = 0;
const pendentes = new Map();
const erros = [];
ws.addEventListener('message', evento => {
  const mensagem = JSON.parse(evento.data);
  if (mensagem.id && pendentes.has(mensagem.id)) { pendentes.get(mensagem.id)(mensagem); pendentes.delete(mensagem.id); }
  if (mensagem.method === 'Runtime.exceptionThrown') erros.push(mensagem.params.exceptionDetails.text ?? 'excepção');
  if (mensagem.method === 'Log.entryAdded' && mensagem.params.entry.level === 'error') {
    const entrada = mensagem.params.entry;
    erros.push(entrada.url ? `${entrada.text} — ${entrada.url}` : entrada.text);
  }
});
const send = (method, params = {}) => new Promise(pronto => { id += 1; pendentes.set(id, pronto); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

const relatorio = [];
for (const largura of [360, 390, 768, 1024, 1440]) {
  for (const tema of ['dark', 'light']) {
    await send('Emulation.setDeviceMetricsOverride', { width: largura, height: 900, deviceScaleFactor: 1, mobile: largura <= 430 });
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/' });
    const prazo = Date.now() + 30_000;
    while (Date.now() < prazo && !await evaluate(`!!document.querySelector('.home-title')`)) await new Promise(pronto => setTimeout(pronto, 250));
    await evaluate(`localStorage.setItem('nadm.theme', ${JSON.stringify(tema)});document.documentElement.setAttribute('data-skin', ${JSON.stringify(tema)})`);

    // Esperar pelo fim das animações de entrada antes de medir. Medir a meio
    // dava zero à barra que entra com `scaleX`, e trocar para a largura de
    // layout esconderia uma barra que nunca chegasse a desenhar — o que é
    // precisamente o que esta sonda existe para apanhar.
    await evaluate(`Promise.all(document.getAnimations()
      .filter(a => a.effect && !(a.effect.getComputedTiming().iterations === Infinity))
      .map(a => a.finished.catch(() => {}))).then(() => true)`);
    await new Promise(pronto => setTimeout(pronto, 300));

    const medidas = await evaluate(`(() => {
      const casa = document.querySelector('.home');
      if (!casa) return { erro: 'a home não abriu' };
      const visivel = selector => {
        const no = document.querySelector(selector);
        if (!no) return false;
        const caixa = no.getBoundingClientRect();
        return caixa.width > 0 && caixa.height > 0;
      };
      const alvoDeToque = [...document.querySelectorAll('.home button, .home a')]
        .map(no => no.getBoundingClientRect())
        .filter(caixa => caixa.width > 0 && caixa.height > 0)
        .map(caixa => Math.round(caixa.height));
      return {
        titulo: document.querySelector('.home-title')?.textContent?.trim() ?? null,
        // A barra fixa é do telefone; a navegação de topo e as colunas são da secretária.
        barraFixa: visivel('.home-dock'),
        navegacaoTopo: visivel('.home-nav'),
        colunasRodape: visivel('.home-foot-columns'),
        portas: document.querySelectorAll('.home-tab').length,
        passos: document.querySelectorAll('.home-step').length,
        precos: document.querySelectorAll('.home-price').length,
        recebe: document.querySelector('.home-calc-rows .is-total dd')?.textContent?.trim() ?? null,
        transborda: document.documentElement.scrollWidth > innerWidth + 1,
        alvoMinimo: alvoDeToque.length ? Math.min(...alvoDeToque) : 0,
        altura: Math.round(casa.scrollHeight),
        // O anel do alcance e a barra das redes são o argumento visual da home:
        // se não desenharem, o cartão deixa de dizer o que promete.
        anel: (() => { const no = document.querySelector('.home-avatar-ring'); if (!no) return null;
          const c = getComputedStyle(no); return c.backgroundImage.includes('conic-gradient') ? Math.round(no.getBoundingClientRect().width) : 'sem gradiente'; })(),
        barras: [...document.querySelectorAll('.home-bar > span')].map(no => Math.round(no.getBoundingClientRect().width)),
        // Título e nota de cada oferta em linhas próprias, e não colados.
        ofertaEmpilhada: (() => { const t = document.querySelector('.home-offer-title'), n = document.querySelector('.home-offer-note');
          return !!t && !!n && n.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1; })(),
      };
    })()`);

    const captura = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${saida}/home-${largura}-${tema}.png`, Buffer.from(captura.result.data, 'base64'));
    relatorio.push({ largura, tema, ...medidas });

    if (medidas.erro) throw new Error(`${largura}/${tema}: ${medidas.erro}`);
    if (medidas.transborda) throw new Error(`${largura}/${tema}: transbordo horizontal`);
    if (medidas.portas !== 3) throw new Error(`${largura}/${tema}: ${medidas.portas} portas, esperava 3`);
    if (medidas.passos !== 3) throw new Error(`${largura}/${tema}: ${medidas.passos} passos, esperava 3`);
    // A disposição certa para cada largura, e não as duas ao mesmo tempo.
    const telefone = largura < 900;
    if (medidas.barraFixa !== telefone) throw new Error(`${largura}/${tema}: barra fixa ${medidas.barraFixa ? 'presente' : 'ausente'} onde não devia`);
    if (medidas.navegacaoTopo === telefone) throw new Error(`${largura}/${tema}: navegação de topo na disposição errada`);
    if (medidas.colunasRodape === telefone) throw new Error(`${largura}/${tema}: colunas de rodapé na disposição errada`);
    if (medidas.alvoMinimo < 32) throw new Error(`${largura}/${tema}: alvo de toque de ${medidas.alvoMinimo}px`);
    if (typeof medidas.anel !== 'number' || medidas.anel < 40) throw new Error(`${largura}/${tema}: anel do alcance ${medidas.anel}`);
    if (medidas.barras.length !== 4 || medidas.barras.some(l => l < 6)) throw new Error(`${largura}/${tema}: barras ${JSON.stringify(medidas.barras)}`);
    if (!medidas.ofertaEmpilhada) throw new Error(`${largura}/${tema}: título e nota da oferta na mesma linha`);
  }
}

await writeFile(`${saida}/relatorio.json`, JSON.stringify({ relatorio, erros }, null, 2));
for (const linha of relatorio) {
  console.log(`${String(linha.largura).padStart(5)} ${linha.tema.padEnd(6)} barra=${linha.barraFixa ? 'sim' : 'não'} nav=${linha.navegacaoTopo ? 'sim' : 'não'} colunas=${linha.colunasRodape ? 'sim' : 'não'} recebe=${linha.recebe} alvo=${linha.alvoMinimo}px anel=${linha.anel} barras=${linha.barras.join('/')} altura=${linha.altura}px`);
}
ws.close(); chrome.kill();
if (erros.length) { console.error('\nErros de JavaScript:', erros); process.exit(1); }
