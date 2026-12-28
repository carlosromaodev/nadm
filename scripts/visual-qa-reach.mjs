// Inspecção do passo das redes (P22) com oito redes: mede em vez de confiar.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const saida = '/tmp/nadm-design-qa/alcance';
await mkdir(saida, { recursive: true });
const perfil = await mkdtemp('/tmp/nadm-reach-chrome-');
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
    // `GET /api/profiles/:handle` a 404 é **a resposta certa**: quer dizer que o
    // link está livre. Contá-la como erro esconderia os erros a sério.
    const linkLivre = /\/api\/profiles\/[a-z0-9_.]+$/.test(entrada.url ?? '') && /404/.test(entrada.text);
    if (!linkLivre) erros.push(entrada.url ? `${entrada.text} — ${entrada.url}` : entrada.text);
  }
});
const send = (method, params = {}) => new Promise(pronto => { id += 1; pendentes.set(id, pronto); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

const relatorio = [];
for (const largura of [360, 375, 768, 1440]) {
  for (const tema of ['dark', 'light']) {
    await send('Emulation.setDeviceMetricsOverride', { width: largura, height: 844, deviceScaleFactor: 1, mobile: largura <= 375 });
    // Cada passagem começa do zero: o rascunho fica no navegador e, sem isto, a
    // segunda abria o ecrã no passo onde a primeira o deixou.
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/criar-perfil' });
    await new Promise(pronto => setTimeout(pronto, 600));
    await evaluate('localStorage.clear()');
    await send('Page.navigate', { url: 'http://127.0.0.1:3001/criar-perfil' });
    const prazo = Date.now() + 25_000;
    while (Date.now() < prazo && !await evaluate(`!!document.querySelector('.p22-account')`)) await new Promise(pronto => setTimeout(pronto, 200));
    await evaluate(`localStorage.setItem('nadm.theme', ${JSON.stringify(tema)});document.documentElement.setAttribute('data-skin', ${JSON.stringify(tema)})`);

    // Conduzir a hidratação: clicar antes de o React ligar os eventos não faz
    // nada e o ecrã fica no primeiro passo. Insiste até o passo mudar.
    const ate = async (condicao, accao, prazoMs = 20_000) => {
      const limite = Date.now() + prazoMs;
      while (Date.now() < limite) {
        if (await evaluate(condicao)) return true;
        await evaluate(accao);
        await new Promise(pronto => setTimeout(pronto, 300));
      }
      return false;
    };

    // 1. Escolher criador e avançar para o link.
    await ate(`!!document.querySelector('.p22-field input')`, `(() => {
      const botoes = [...document.querySelectorAll('button')];
      botoes.find(b => /Quero vender o que faço/.test(b.textContent))?.click();
      document.querySelector('footer button')?.click();
    })()`);

    // 2. Escrever o link e esperar que o servidor o dê como livre.
    await evaluate(`(() => {
      const campo = document.querySelector('.p22-field input');
      if (!campo) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(campo, 'nayara' + Math.floor(Math.random() * 100000));
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    const prazoLink = Date.now() + 20_000;
    while (Date.now() < prazoLink && await evaluate(`document.querySelector('footer button').disabled`)) await new Promise(pronto => setTimeout(pronto, 250));

    // 3. Avançar para as redes.
    await ate(`!!document.querySelector('.p22-networks')`, `document.querySelector('footer button')?.click()`);

    const medidas = await evaluate(`(() => {
      const grelha = document.querySelector('.p22-networks');
      if (!grelha) return { erro: 'passo das redes não abriu' };
      const pastilhas = [...grelha.querySelectorAll('.p22-network-choice')];
      const caixas = pastilhas.map(p => p.getBoundingClientRect());
      const nomes = pastilhas.map(p => {
        const span = p.querySelector('span:last-of-type');
        return span ? span.scrollWidth <= span.clientWidth + 1 : false;
      });
      return {
        redes: pastilhas.length,
        // Nenhuma pastilha pode ser mais estreita do que o alvo de toque.
        larguraMinima: Math.round(Math.min(...caixas.map(c => c.width))),
        alturaMinima: Math.round(Math.min(...caixas.map(c => c.height))),
        nomesInteiros: nomes.every(Boolean),
        transborda: document.documentElement.scrollWidth > innerWidth + 1,
        grelhaTransborda: grelha.scrollWidth > grelha.clientWidth + 1,
      };
    })()`);

    const captura = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${saida}/redes-${largura}-${tema}.png`, Buffer.from(captura.result.data, 'base64'));
    relatorio.push({ largura, tema, ...medidas });

    if (medidas.erro) throw new Error(`${largura}/${tema}: ${medidas.erro}`);
    if (medidas.redes !== 8) throw new Error(`${largura}/${tema}: ${medidas.redes} redes, esperava 8`);
    if (medidas.transborda || medidas.grelhaTransborda) throw new Error(`${largura}/${tema}: transbordo horizontal`);
    if (medidas.alturaMinima < 44) throw new Error(`${largura}/${tema}: pastilha com ${medidas.alturaMinima}px de altura`);
    if (!medidas.nomesInteiros) throw new Error(`${largura}/${tema}: nome de rede cortado`);
  }
}

await writeFile(`${saida}/relatorio.json`, JSON.stringify({ relatorio, erros }, null, 2));
console.log(JSON.stringify({ relatorio, erros }, null, 2));
ws.close(); chrome.kill();
if (erros.length) { console.error('Erros de JavaScript:', erros); process.exit(1); }
