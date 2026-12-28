'use client';
import { useState } from 'react';
import { AppSheet } from './app-sheet';
import { Flor } from './flor';
import { Icon } from './icon';
import { estimateMimo, MIMO_CHIPS } from '@/lib/mimo';
import { formatMoney } from '@/lib/money';

/**
 * Mimar, como folha sobre o ecrã (design 6).
 *
 * O design 4 mandava-nos para um ecrã próprio; o design 6 abre isto **por cima**
 * da publicação ou do feed, porque um mimo é uma reacção e não uma ida a outro
 * sítio. A ordem, as medidas e o movimento são os do ficheiro de design: valor,
 * nota em bolha de conversa, método, repartição e acção.
 *
 * **O pagamento do mimo não existe no servidor.** Não há tipo de oferta para
 * apoio livre, e meter um mimo dentro de um `Deal` dava-lhe prazo, entrega e
 * aprovação — que é precisamente o que um mimo não tem. Por isso a folha vai
 * até ao fim do que é verdade e pára: nenhuma entidade, nenhuma referência
 * inventada, nenhum «ela recebeu» que não aconteceu.
 */

type Passo = 'escolher' | 'indisponivel';
type Metodo = 'express' | 'referencia';

const METODOS: { key: Metodo; nome: string; nota: string; icone: 'phone' | 'wallet' }[] = [
  { key: 'express', nome: 'MULTICAIXA Express', nota: 'confirmas na app · chega na hora', icone: 'phone' },
  { key: 'referencia', nome: 'Pagamento por referência', nota: 'Multicaixa ou app do banco · até 48h', icone: 'wallet' },
];

/** O rótulo dos degraus, como o design os escreve: 10 000 fica «10 mil». */
const degrau = (amount: string) => amount === '1000000' ? '10 mil' : formatMoney({ amount, currency: 'AOA' }).replace(/\s*Kz$/, '');

export function MimoSheet({ name, subject, onClose }: { name: string; subject?: string; onClose: () => void }) {
  const [passo, setPasso] = useState<Passo>('escolher');
  const [amount, setAmount] = useState<string>('250000');
  const [metodo, setMetodo] = useState<Metodo>('express');
  const [message, setMessage] = useState('');
  const estimate = estimateMimo(amount);
  const primeiro = name.split(' ')[0];
  const objecto = subject === 'video' ? 'vídeo' : subject === 'playlist' ? 'playlist' : subject === 'foto' ? 'foto' : 'publicação';

  return <AppSheet title={passo === 'escolher' ? 'Mimar ' + primeiro : 'Mimar ainda não paga'} onClose={onClose}>
    <Flor className="mm-watermark" aria-hidden="true" />
    {passo === 'escolher' ? <div className="relative">
      <div className="mm-head">
        <span className="mm-avatar" aria-hidden="true">{name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <p className="mm-title">Mimar {primeiro}</p>
          <p className="mm-sub">Um presente pel{objecto === 'vídeo' ? 'o vídeo' : 'a ' + objecto} · chega direto à carteira dela</p>
        </div>
      </div>

      <p className="mm-label">Quanto queres dar</p>
      <div className="mm-values">{MIMO_CHIPS.map((value, index) => {
        const on = value === amount;
        return <button key={value} type="button" onClick={() => setAmount(value)} aria-pressed={on} className={`toque mm-value ${on ? 'is-selected' : ''}`}>
          <Flor style={{ width: 12 + index * 4, height: 12 + index * 4 }} fill={on ? 'var(--color-lime-ink)' : 'var(--color-lime-text)'} />
          <span className="mm-value-amount algarismos">{degrau(value)}</span>
          <span className="mm-value-currency">Kz</span>
        </button>;
      })}</div>

      <label className="mm-note">
        <span className="mm-note-label">Nota para {primeiro} · opcional</span>
        <textarea rows={2} maxLength={200} value={message} onChange={event => setMessage(event.target.value)} placeholder="A luz desta sessão ficou incrível." />
      </label>

      <p className="mm-label">Como pagas</p>
      <div className="mm-methods">{METODOS.map(item => {
        const on = metodo === item.key;
        return <button key={item.key} type="button" onClick={() => setMetodo(item.key)} aria-pressed={on} className={`toque mm-method ${on ? 'is-selected' : ''}`}>
          <span className="mm-method-cap"><Icon name={item.icone} className="size-[17px]" /></span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-[13.5px] font-[1000]">{item.nome}</span>
            <span className="mt-0.5 block text-[11px] font-bold text-dim">{item.nota}</span>
          </span>
          <span className="mm-method-radio" />
        </button>;
      })}</div>

      <dl className="mm-lines">{([
        ['Mimo para ' + primeiro, estimate.price, false],
        ['Taxa da NaDM (5%)', estimate.buyerFee, false],
        ['Pagas', estimate.total, true],
        [primeiro + ' recebe', estimate.creatorNet, false],
      ] as const).map(([label, money, total]) => <div key={label} className={total ? 'is-total' : ''}>
        <dt className={total ? '' : 'text-dim'}>{label}</dt>
        <dd className="algarismos">{formatMoney(money)}</dd>
      </div>)}</dl>

      <button type="button" className="toque mm-cta" onClick={() => setPasso('indisponivel')}>
        <Flor className="size-[18px]" fill="var(--color-lime-ink)" />
        {metodo === 'express' ? 'Mimar com ' + formatMoney(estimate.total) : 'Gerar referência de ' + formatMoney(estimate.total)}
      </button>
      <p className="mm-foot">Um mimo não compra nada: é um presente, sem prazo nem entrega.</p>
    </div> : <div className="relative">
      <div className="p22-note is-warning !mt-0">
        <Icon name="lock" className="size-[15px]" />
        <div>O pagamento de mimos ainda não está ligado. <strong className="font-[1000] text-ink">Não foi cobrado nada e {primeiro} não recebeu nada.</strong> Não geramos entidade nem referência, porque uma referência que ninguém consegue pagar não é uma referência.</div>
      </div>
      <dl className="mm-lines">
        <div className="is-total"><dt>O que escolheste</dt><dd className="algarismos">{formatMoney(estimate.total)}</dd></div>
        <div><dt className="text-dim">Método</dt><dd>{metodo === 'express' ? 'Express' : 'Referência'}</dd></div>
        {message ? <div className="flex-col !items-start border-t border-line pt-2"><dt className="text-dim">A tua nota</dt><dd className="mt-1 break-words whitespace-pre-wrap font-[800]">{message}</dd></div> : null}
      </dl>
      <p className="mt-3 text-[11.5px] font-bold leading-[1.45] text-dim">Enquanto isto não existir, o que já funciona é um pedido pago: escolhe uma oferta na conversa e o dinheiro fica retido até a entrega ser aprovada.</p>
      <div className="mt-4 flex gap-2">
        <button type="button" className="toque min-h-12 flex-1 rounded-full border-[1.5px] border-line text-[13px] font-[1000]" onClick={() => setPasso('escolher')}>Voltar a escolher</button>
        <button type="button" className="toque min-h-12 flex-1 rounded-full bg-lime text-[13px] font-[1000] text-lime-ink" onClick={onClose}>Entendi</button>
      </div>
    </div>}
  </AppSheet>;
}

/** O botão de mimar do design 6 — o que abre a folha, onde o feed o mostra. */
export function MimoButton({ name, subject, className = '' }: { name: string; subject?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={className || 'home-post-tip'}><Flor className="size-[15px]" fill="currentColor" />Mimar</button>
    {open ? <MimoSheet name={name} subject={subject} onClose={() => setOpen(false)} /> : null}
  </>;
}
