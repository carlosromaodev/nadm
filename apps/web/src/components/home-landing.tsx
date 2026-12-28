'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Flor } from './flor';
import { Icon } from './icon';
import { useTheme } from '@/components/theme-provider';
import { formatMoney } from '@/lib/money';
import './home-landing.css';

/**
 * A home pública, do design 7 (`NaDMHome.dc.html` e `NaDMHomeWeb.dc.html`).
 *
 * É o que um visitante sem sessão vê. Substitui a página institucional
 * anterior, e junta num só componente as duas disposições do design: o telefone
 * com a barra fixa em baixo, a secretária com navegação de topo e colunas de
 * rodapé. O que difere é a folha de estilo; o texto é um só, para não haver duas
 * versões da mesma frase a divergir.
 *
 * **Os números do cartão são ilustração, e não dados de ninguém.** É o argumento
 * de venda da NaDM desenhado pelo próprio design — a mesma Nayara dos ecrãs —,
 * não um perfil real lido da API. Uma landing que fosse buscar um criador vivo
 * poria a conta dele a vender o produto sem ele saber.
 */

const REDES = [
  { nome: 'Instagram', icone: 'instagram', seguidores: 48200, cor: 'var(--color-lime)' },
  { nome: 'TikTok', icone: 'tiktok', seguidores: 12400, cor: 'var(--color-amber)' },
  { nome: 'YouTube', icone: 'youtube', seguidores: 5300, cor: 'color-mix(in oklch, var(--color-ink) 72%, transparent)' },
  { nome: 'Facebook', icone: 'facebook', seguidores: 3100, cor: 'var(--color-dim)' },
] as const;

const OFERTAS = [
  { titulo: 'Pergunta escrita', nota: 'resposta em 24 h', preco: '3 675 Kz', destaque: false },
  { titulo: 'Resposta em vídeo', nota: 'até 60 s · 3 dias · 2 vagas', preco: '18 900 Kz', destaque: true },
  { titulo: 'Chamada de 15 min', nota: 'vídeo na NaDM · sexta', preco: '47 250 Kz', destaque: false },
];

const PASSOS = [
  { n: '1', titulo: 'Alguém pede na tua DM', texto: 'Um fã ou uma marca escreve-te como sempre. A NaDM mostra as tuas ofertas logo ali, com preço e prazo.', chip: 'Fazes um vídeo para a minha irmã?', tom: 'bubble' },
  { n: '2', titulo: 'Paga e o valor fica guardado', texto: 'Pelo MULTICAIXA Express ou por referência. O dinheiro fica retido na NaDM, não na tua conta nem na dele.', chip: 'Pago · retido até à entrega', tom: 'held' },
  { n: '3', titulo: 'Entregas e recebes', texto: 'Quando a entrega é aprovada — ou passam dois dias sem queixa — o valor entra na tua carteira.', chip: '+17 100 Kz na carteira', tom: 'paid' },
] as const;

type Porta = 'criador' | 'fa' | 'marca';
const PORTAS: Record<Porta, { aba: string; sub: string; kicker: string; titulo: string; pontos: string[]; cta: string; tom: 'lime' | 'surface' | 'lilac'; papel: string }> = {
  criador: {
    aba: 'Criador', sub: 'Vendo o que faço', kicker: 'Conta de criador', titulo: 'Vende o que já fazes na DM.',
    pontos: ['Link próprio para a bio, com ofertas e preços', 'Alcance somado de todas as redes que ligares', 'Levantas para o Express ou para o IBAN'],
    cta: 'Criar conta de criador', tom: 'lime', papel: 'creator',
  },
  fa: {
    aba: 'Fã', sub: 'Acompanho quem sigo', kicker: 'Conta de fã', titulo: 'Chega mais perto de quem segues.',
    pontos: ['Feed só com quem segues', 'Uma mensagem grátis por semana a cada criador', 'Se o pedido não chegar a tempo, recebes tudo de volta'],
    cta: 'Criar conta de fã', tom: 'surface', papel: 'fan',
  },
  marca: {
    aba: 'Marca', sub: 'Contrato criadores', kicker: 'Conta de marca', titulo: 'Contrata criadores com números reais.',
    pontos: ['Alcance e taxa de resposta de cada criador', 'Propostas a vários ao mesmo tempo, entregas peça a peça', 'Uma factura por mês, com NIF'],
    cta: 'Criar conta de marca', tom: 'lilac', papel: 'brand',
  },
};

const FACTOS = [
  { icone: 'phone', titulo: 'Pagamentos que já usas', texto: 'MULTICAIXA Express e referência Multicaixa. Sem cartão.' },
  { icone: 'wallet', titulo: 'Levantas quando quiseres', texto: 'Para o Express no mesmo dia, ou para o IBAN em 1 a 2 dias úteis.' },
  { icone: 'shield', titulo: 'Alguém do teu lado', texto: 'Identidade verificada, denúncia num toque e apoio em até 24 horas.' },
] as const;

/** Os degraus do simulador, em cêntimos — o dinheiro nunca passa por `Number`. */
const PRECOS = ['350000', '1800000', '4500000'] as const;

const RODAPE = [
  { titulo: 'Produto', ligacoes: [['Para criadores', '/criar-perfil?role=creator'], ['Para fãs', '/criar-perfil?role=fan'], ['Para marcas', '/criar-perfil?role=brand']] },
  { titulo: 'Confiança', ligacoes: [['Como funciona o dinheiro', '/seguranca'], ['Devoluções', '/seguranca'], ['Segurança', '/seguranca']] },
  { titulo: 'NaDM', ligacoes: [['Termos', '/seguranca'], ['Privacidade', '/seguranca'], ['Apoio', '/definicoes?area=ajuda']] },
] as const;

const milFmt = (valor: number) => valor >= 1000
  ? `${String(Math.round(valor / 100) / 10).replace('.', ',').replace(/,0$/, '')} mil`
  : String(valor);

/** A repartição de 5% de cada lado, em inteiros. Nada de vírgula flutuante. */
function reparticao(precoMinor: string) {
  const preco = BigInt(precoMinor);
  const taxa = preco * 5n / 100n;
  const kz = (valor: bigint) => formatMoney({ amount: valor.toString(), currency: 'AOA' });
  return { paga: kz(preco + taxa), nadm: kz(taxa * 2n), recebe: kz(preco - taxa) };
}

export function HomeLanding() {
  const { theme, setTheme } = useTheme();
  const [porta, setPorta] = useState<Porta>('criador');
  const [preco, setPreco] = useState<string>(PRECOS[1]);
  const [preso, setPreso] = useState(false);
  const topo = useRef<HTMLDivElement>(null);

  // A linha do topo só aparece depois de a página rolar, como no design.
  useEffect(() => {
    const alvo = topo.current;
    if (!alvo) return;
    const rolo = alvo.parentElement;
    if (!rolo) return;
    const aoRolar = () => setPreso(rolo.scrollTop > 8);
    rolo.addEventListener('scroll', aoRolar, { passive: true });
    return () => rolo.removeEventListener('scroll', aoRolar);
  }, []);

  const total = REDES.reduce((soma, rede) => soma + rede.seguidores, 0);
  let acumulado = 0;
  const anel = `conic-gradient(from -90deg, ${REDES.map(rede => {
    const inicio = acumulado;
    acumulado += rede.seguidores / total * 100;
    return `${rede.cor} ${inicio.toFixed(1)}% ${(acumulado - 0.9).toFixed(1)}%, transparent ${(acumulado - 0.9).toFixed(1)}% ${acumulado.toFixed(1)}%`;
  }).join(', ')})`;
  const conta = reparticao(preco);
  const actual = PORTAS[porta];

  return <div className="home home-rolo">
    <div ref={topo} className={`home-top ${preso ? 'is-stuck' : ''}`}>
      <span className="home-brand"><Flor /><span>NaDM</span></span>
      <nav className="home-nav" aria-label="Secções da página">
        <a href="#como">Como funciona</a>
        <a href="#quem">Criadores</a>
        <a href="#quem">Fãs</a>
        <a href="#quem">Marcas</a>
        <a href="#precos">Preços</a>
      </nav>
      <div className="home-top-actions">
        <button type="button" className="home-icon-button toque" aria-label={theme === 'dark' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} className="size-4" />
        </button>
        <Link href="/entrar" className="home-ghost toque flex items-center">Entrar</Link>
        <Link href="/criar-perfil" className="home-solid toque hidden items-center md:flex">Criar conta</Link>
      </div>
    </div>

    <section className="home-hero">
      <div className="home-rise">
        <p className="home-eyebrow"><span /> Criadores, fãs e marcas · Angola</p>
        <h1 className="home-title">A tua DM<br />passa a <em>loja.</em></h1>
        <p className="home-lead">Os pedidos que já te chegam por mensagem ganham preço, prazo e pagamento. A NaDM cobra, guarda o dinheiro e só o liberta quando entregas.</p>
        <div className="home-hero-actions">
          <Link href="/criar-perfil" className="home-cta toque"><Flor fill="var(--color-lime-ink)" />Criar o meu NaDM</Link>
          <Link href="/entrar" className="home-ghost toque hidden h-14 items-center px-6 text-[15px] md:flex">Entrar</Link>
        </div>
        <p className="home-signin">Já tens conta?<Link href="/entrar">Entrar</Link></p>
        <div className="home-guarantees">
          {['Grátis para começar', 'MULTICAIXA Express e referência', 'Devolução automática'].map(item =>
            <span key={item}><Icon name="check" className="text-lime-text" />{item}</span>)}
        </div>
      </div>

      <article className="home-card home-rise" aria-label="Exemplo de um perfil na NaDM">
        <Flor className="home-card-watermark" />
        <div className="home-card-head">
          <span className="home-avatar">
            <span className="home-avatar-ring" aria-hidden="true" style={{ background: anel }} />
            <span className="home-avatar-face" aria-hidden="true">N</span>
          </span>
          <div className="min-w-0">
            <p className="home-card-name">Nayara Kiala<Flor fill="var(--color-lime-text)" /></p>
            <p className="home-card-label">Alcance total · {REDES.length} redes</p>
            <p className="home-card-reach"><span className="algarismos">{milFmt(total)}</span><span>seguidores</span></p>
          </div>
        </div>
        <div className="home-bar" aria-hidden="true">
          {REDES.map((rede, indice) => <span key={rede.nome} style={{ flex: rede.seguidores, background: rede.cor, animation: `hgrow .7s cubic-bezier(.2,.8,.2,1) ${(0.7 + indice * 0.08).toFixed(2)}s both` }} />)}
        </div>
        <div className="home-legend">
          {REDES.map(rede => <span key={rede.nome}><Icon name={rede.icone} style={{ color: rede.cor }} />{milFmt(rede.seguidores)}</span>)}
        </div>
        <div className="home-offers">
          {OFERTAS.map(oferta => <div key={oferta.titulo} className="home-offer">
            <span className="min-w-0"><span className="home-offer-title">{oferta.titulo}</span><span className="home-offer-note">{oferta.nota}</span></span>
            <span className={`home-offer-price algarismos ${oferta.destaque ? '' : '!bg-transparent !text-ink border border-line'}`}>{oferta.preco}</span>
          </div>)}
        </div>
        <p className="home-bubble">Fazes um vídeo para os 18 anos da minha irmã?</p>
        <p className="home-held"><Icon name="lock" />Pago · retido até à entrega</p>
      </article>
    </section>

    <section id="como" className="home-section">
      <div className="home-section-head">
        <div><p className="home-kicker">Como funciona</p><h2 className="home-h2">Três passos, a mesma conversa.</h2></div>
        <p className="home-lead !max-w-none">Não muda a forma como falas com quem te segue. Muda o que acontece quando alguém quer pagar.</p>
      </div>
      <ol className="home-steps">
        <span className="home-steps-rail" aria-hidden="true" />
        {PASSOS.map(passo => <li key={passo.n} className={`home-step ${passo.tom === 'paid' ? 'is-paid' : ''}`}>
          <span className="home-step-number">{passo.n}</span>
          <div className="min-w-0">
            <p className="home-step-title">{passo.titulo}</p>
            <p className="home-step-text">{passo.texto}</p>
            <span className={`home-chip is-${passo.tom === 'bubble' ? 'bubble' : passo.tom === 'held' ? 'held' : 'paid'}`}>{passo.chip}</span>
          </div>
        </li>)}
      </ol>
    </section>

    <section id="quem" className="home-section">
      <div className="home-doors">
        <div>
          <p className="home-kicker">Para quem</p>
          <h2 className="home-h2">Uma conta para cada lado.</h2>
          <div className="home-tabs" role="tablist" aria-label="Tipo de conta">
            {(Object.keys(PORTAS) as Porta[]).map(chave => {
              const opcao = PORTAS[chave];
              return <button key={chave} role="tab" aria-selected={porta === chave} onClick={() => setPorta(chave)}
                className={`home-tab toque ${porta === chave ? 'is-selected' : ''} ${chave === 'marca' ? 'is-brand' : chave === 'fa' ? 'is-fan' : ''}`}>
                <span className="home-tab-dot" aria-hidden="true" />
                <span className="home-tab-text"><span>{opcao.aba}</span><span>{opcao.sub}</span></span>
              </button>;
            })}
          </div>
        </div>
        <article key={porta} className={`home-door is-${actual.tom}`}>
          <Flor className="home-door-watermark" fill="currentColor" />
          <p className="home-door-kicker">{actual.kicker}</p>
          <h3 className="home-door-title">{actual.titulo}</h3>
          <div className="home-door-list">
            {actual.pontos.map(ponto => <div key={ponto}><Icon name="check" />{ponto}</div>)}
          </div>
          <Link href={`/criar-perfil?role=${actual.papel}`} className="home-door-cta toque inline-flex items-center">{actual.cta}</Link>
        </article>
      </div>
    </section>

    <section id="precos" className="home-rule">
      <Flor className="home-rule-watermark" fill="var(--color-lime-ink)" />
      <div className="relative">
        <p className="home-kicker">A regra da NaDM</p>
        <h2 className="home-h2">O dinheiro espera pela entrega.</h2>
        <p className="home-lead">Se não entregares no prazo, o fã recebe tudo de volta sem ter de pedir. Cobramos 5% a quem paga e 5% a quem vende, e mais nada.</p>
      </div>
      <div className="home-calc">
        <p className="home-calc-label">Escolhe o teu preço</p>
        <div className="home-prices">
          {PRECOS.map(valor => <button key={valor} type="button" aria-pressed={preco === valor} onClick={() => setPreco(valor)}
            className={`home-price toque algarismos ${preco === valor ? 'is-selected' : ''}`}>{formatMoney({ amount: valor, currency: 'AOA' })}</button>)}
        </div>
        <dl className="home-calc-rows">
          <div><dt>O fã paga</dt><dd className="algarismos">{conta.paga}</dd></div>
          <div><dt>Taxa da NaDM</dt><dd className="algarismos">{conta.nadm}</dd></div>
          <div className="is-total"><dt>Tu recebes</dt><dd className="algarismos">{conta.recebe}</dd></div>
        </dl>
      </div>
    </section>

    <section className="home-facts">
      {FACTOS.map(facto => <div key={facto.titulo} className="home-fact">
        <span className="home-fact-cap"><Icon name={facto.icone} className="text-lime-text" /></span>
        <div><p className="home-fact-title">{facto.titulo}</p><p className="home-fact-text">{facto.texto}</p></div>
      </div>)}
    </section>

    <section className="home-close">
      <Flor className="home-close-watermark" />
      <div className="relative">
        <h2 className="home-h2">Já respondes de graça. Começa a ser pago por isso.</h2>
        <p className="home-lead mx-auto md:mx-0">Abrir conta não custa nada. Leva dois minutos.</p>
      </div>
      <div className="home-close-actions relative mt-6 flex justify-center gap-3 md:mt-0">
        <Link href="/criar-perfil" className="home-cta toque !mt-0">Criar o meu NaDM</Link>
        <Link href="/entrar" className="home-ghost toque hidden h-14 items-center px-6 text-[15px] md:flex">Entrar</Link>
      </div>
    </section>

    <footer className="home-foot">
      <div>
        <span className="home-brand !text-[18px]"><Flor fill="var(--color-lime-text)" /><span>NaDM</span></span>
        <p className="home-foot-note mt-2">Feito em Luanda. Pagamentos em kwanza pelo MULTICAIXA Express.</p>
      </div>
      <div className="home-foot-links">
        <Link href="/seguranca">Como funciona o dinheiro</Link>
        <Link href="/seguranca">Termos</Link>
        <Link href="/seguranca">Privacidade</Link>
        <Link href="/definicoes?area=ajuda">Apoio</Link>
      </div>
      <div className="home-foot-columns">
        {RODAPE.map(coluna => <div key={coluna.titulo}>
          <strong>{coluna.titulo}</strong>
          {coluna.ligacoes.map(([texto, destino]) => <Link key={texto} href={destino}>{texto}</Link>)}
        </div>)}
      </div>
    </footer>

    <div className="home-dock">
      <Link href="/criar-perfil" className="toque flex items-center justify-center">Criar conta</Link>
      <Link href="/entrar" className="toque">Entrar<Icon name="arrow" className="size-4" /></Link>
    </div>
  </div>;
}
