'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AppSheet } from '@/components/app-sheet';
import { Icon } from '@/components/icon';
import { CreatorBoundary, creatorLink } from '@/components/creator-ui';
import { Flor } from '@/components/flor';
import { Screen } from '@/components/screen';
import { LinhaDeSeccao, StudioHeader } from '@/components/studio-nav';
import { Botao, Pastilha, Rotulo, Vazio } from '@/components/ui';
import { api, ApiError, type Payout, type WalletEntry } from '@/lib/api';
import { identityState, parseKwanza, useCreatorData } from '@/lib/creator-api';
import { normalizeIban, validPayoutTarget, type PayoutChoice } from '@/lib/onboarding';
import { formatMoney } from '@/lib/money';
import { useSession } from '@/lib/session';

/**
 * P18 do design 6: o destino deixou de ser uma linha e passou a ser uma escolha
 * entre dois métodos, cada um com o seu prazo. Os dois são os do enum
 * `PayoutMethod` da base de dados — não há um terceiro a inventar.
 */
const METODOS = {
  express: { api: 'MULTICAIXA_EXPRESS', nome: 'MULTICAIXA Express', prazo: 'na hora', custo: 'sem custo', icone: 'phone', rodape: 'Chega na hora, ao número Express que indicares.' },
  iban: { api: 'BANK_TRANSFER', nome: 'Conta bancária · IBAN', prazo: '1–2 dias úteis', custo: 'sem custo', icone: 'wallet', rodape: 'Chega em 1 a 2 dias úteis, à conta em teu nome.' },
} as const;

const ESTADO_DO_LEVANTAMENTO: Record<Payout['status'], { rotulo: string; tom: 'ok' | 'espera' | 'mau' }> = {
  REQUESTED: { rotulo: 'à espera de aprovação', tom: 'espera' },
  APPROVED: { rotulo: 'aprovado', tom: 'espera' },
  PROCESSING: { rotulo: 'a caminho', tom: 'espera' },
  PAID: { rotulo: 'pago', tom: 'ok' },
  FAILED: { rotulo: 'falhou', tom: 'mau' },
  CANCELLED: { rotulo: 'cancelado', tom: 'mau' },
};

export default function WalletPage() {
  const { userId } = useSession();
  const state = useCreatorData();
  const [payoutInfo, setPayoutInfo] = useState(false);
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState<PayoutChoice>('express');
  const [express, setExpress] = useState('');
  const [iban, setIban] = useState('');
  const [erroLevantamento, setErroLevantamento] = useState<string | null>(null);
  const [aLevantar, setALevantar] = useState(false);
  const wallet = state.data?.wallet;
  const identidade = identityState(state.data?.identity ?? []);
  const levantamentos = state.data?.payouts ?? [];
  const earningBars = monthlyEarnings(wallet?.entries ?? []);

  const destinoPronto = validPayoutTarget(metodo, express, iban);
  async function pedirLevantamento() {
    const minor = parseKwanza(valor);
    if (!minor || !userId || !destinoPronto) return;

    setALevantar(true);
    setErroLevantamento(null);

    try {
      await api('/payouts', {
        method: 'POST',
        actorUserId: userId,
        body: {
          amountMinor: minor,
          method: METODOS[metodo].api,
          destination: metodo === 'express' ? '+244' + express : normalizeIban(iban),
        },
      });
      setPayoutInfo(false);
      setValor('');
      state.reload();
    } catch (cause) {
      setErroLevantamento(
        cause instanceof ApiError ? cause.message : 'O pedido de levantamento falhou.',
      );
    } finally {
      setALevantar(false);
    }
  }

  async function cancelarLevantamento(payoutId: string) {
    if (!userId) return;

    try {
      await api(`/payouts/${payoutId}/cancel`, { method: 'POST', actorUserId: userId });
      state.reload();
    } catch (cause) {
      setErroLevantamento(
        cause instanceof ApiError ? cause.message : 'Não foi possível cancelar.',
      );
    }
  }
  function exportStatement() {
    if (!wallet) return;
    const rows = [['Data', 'Descrição', 'Direcção', 'Valor (cêntimos)', 'Moeda', 'Pedido'], ...wallet.entries.map((entry) => [entry.occurredAt, entry.description, entry.direction, entry.amount.amount, entry.amount.currency, entry.dealId ?? ''])];
    const csv = rows.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'nadm-movimentos.csv'; anchor.click(); URL.revokeObjectURL(url);
  }
  return <Screen header={<StudioHeader titulo="Carteira" subtitulo="Os teus ganhos, sempre à mão" />}>
    <CreatorBoundary {...state} loading={!state.data} retry={state.reload}>{wallet && <>
      <div className="wallet-v7-layout">
      <div className="wallet-highlight wallet-v7-highlight relative overflow-hidden rounded-[28px] bg-lime px-[18px] py-5 text-lime-ink"><Flor className="pointer-events-none absolute -right-10 -bottom-11 size-[162px] opacity-[0.14]" fill="var(--color-lime-ink)" /><div className="relative w-full"><p className="text-[10px] font-[800] uppercase tracking-[0.14em] opacity-70">Disponível para levantar</p><div className="algarismos my-1 text-[38px] font-[1000] tracking-[-0.045em]">{formatMoney(wallet.available)}</div><p className="text-[12px] font-[800] opacity-75">Dos teus trabalhos concluídos</p>{identidade.verified ? <button type="button" onClick={() => { const guardado = state.data?.profile.settings?.expressPhone; if (guardado && !express) setExpress(guardado.replace('+244', '')); setPayoutInfo(true); }} aria-haspopup="dialog" className="mt-4 flex h-[46px] w-full items-center justify-center rounded-full bg-lime-ink text-[14px] font-[900] text-[#e1f83b]">Levantar</button> : <Link href="/wallet/identidade" className="mt-4 flex h-[46px] w-full items-center justify-center rounded-full bg-lime-ink text-[14px] font-[900] text-[#e1f83b]">{identidade.pending ? 'Identidade em análise' : 'Verificar identidade para levantar'}</Link>}</div></div>
      <section className="v7-wallet-chart" aria-label="Ganhos creditados nos últimos doze meses">
        <div className="flex items-baseline justify-between"><Rotulo>Ganhos · 12 meses</Rotulo><span className="text-[11px] font-[800] text-dim">a partir dos movimentos registados</span></div>
        <div className="wallet-v7-chart-bars">{earningBars.map(bar => <span key={bar.key} style={{ height: bar.height }} title={`${bar.label}: ${formatMoney(bar.amount)}`} />)}</div>
        <div className="wallet-v7-chart-labels"><span>{earningBars[0]?.label}</span><span>{earningBars.at(-1)?.label}</span></div>
      </section>
      {payoutInfo && <AppSheet title="Levantar" onClose={() => setPayoutInfo(false)}>
        <p className="text-[13px] font-bold leading-relaxed text-dim">Tens {formatMoney(wallet.available)} disponíveis. O valor sai da carteira assim que pedires, e volta se o levantamento for cancelado ou falhar.</p>
        <label className="mt-4 block rounded-[20px] border border-line bg-surface px-3.5 py-3"><Rotulo>Quanto queres levantar</Rotulo><input value={valor} onChange={(evento) => setValor(evento.target.value)} inputMode="numeric" placeholder="10 000" aria-label="Valor a levantar, em Kwanzas" className="algarismos mt-1.5 w-full bg-transparent text-[20px] font-[1000] outline-none placeholder:text-dim" /></label>
        <div className="mt-4 mb-2"><Rotulo>Levantar para</Rotulo></div>
        <div className="space-y-[7px]">{(['express', 'iban'] as const).map((chave) => { const conf = METODOS[chave]; const activo = metodo === chave; return <button key={chave} type="button" aria-pressed={activo} onClick={() => setMetodo(chave)} className={`toque flex w-full items-center gap-[11px] rounded-[22px] p-3 text-left ${activo ? 'border-[1.5px] border-lime-text bg-[color-mix(in_oklch,var(--color-lime)_8%,var(--color-surface))]' : 'border border-line bg-surface'}`}><span className={`flex size-[42px] shrink-0 items-center justify-center rounded-[14px] ${activo ? 'bg-[color-mix(in_oklch,var(--color-lime)_14%,var(--color-surface2))] text-lime-text' : 'bg-surface2 text-dim'}`}><Icon name={conf.icone} className="size-[18px]" /></span><span className="min-w-0 flex-1"><span className="block text-[13.5px] font-[1000]">{conf.nome}</span><span className="algarismos mt-0.5 block truncate text-[11px] font-bold text-dim">{chave === 'express' ? (express ? '+244 ' + express : 'por confirmar') : (iban ? normalizeIban(iban) : 'por confirmar')}</span></span><span className="shrink-0 text-right"><span className={`block text-[11.5px] font-[1000] ${activo ? 'text-lime-text' : 'text-dim'}`}>{conf.prazo}</span><span className="mt-0.5 block text-[10px] font-bold text-dim">{conf.custo}</span></span></button>; })}</div>
        <Link href="/estudio/perfil?tab=account" className="toque mt-[7px] flex w-full items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line px-[13px] py-2.5 text-[12px] font-[1000] text-lime-text"><Icon name="plus" className="size-3.5" />Adicionar outra conta</Link>
        {metodo === 'express'
          ? <label className="mt-2.5 block rounded-[20px] border border-line bg-surface px-3.5 py-3"><Rotulo>Número Express</Rotulo><span className="mt-1.5 flex items-center gap-2"><span className="algarismos text-[13.5px] font-[1000]">+244</span><input value={express} onChange={(evento) => setExpress(evento.target.value.replace(/\D/g, '').slice(0, 9))} inputMode="tel" type="tel" autoComplete="off" placeholder="923 000 000" aria-label="Número Express de destino" className="algarismos min-w-0 flex-1 bg-transparent text-[13.5px] font-[900] outline-none placeholder:text-dim" /></span></label>
          : <label className="mt-2.5 block rounded-[20px] border border-line bg-surface px-3.5 py-3"><Rotulo>IBAN de destino</Rotulo><input value={iban} onChange={(evento) => setIban(evento.target.value.toUpperCase().slice(0, 34))} autoComplete="off" spellCheck={false} placeholder="AO06 0000 0000 0000 0000 0000 0" aria-label="IBAN de destino" className="algarismos mt-1.5 w-full bg-transparent text-[13.5px] font-[900] outline-none placeholder:text-dim" /></label>}
        {!destinoPronto && (metodo === 'express' ? express : iban) ? <p className="mt-2 text-[11.5px] font-bold text-dim">{metodo === 'express' ? 'O número Express tem nove dígitos e começa por 9.' : 'Um IBAN angolano tem AO e 23 dígitos.'}</p> : null}
        {erroLevantamento ? <p className="mt-2.5 text-[12px] font-[800] text-danger" role="alert">{erroLevantamento}</p> : null}
        <Botao bloco className="mt-4" onClick={() => void pedirLevantamento()} disabled={aLevantar || !parseKwanza(valor) || !destinoPronto}>{aLevantar ? 'A pedir…' : metodo === 'express' ? 'Levantar para Express' : 'Levantar para o IBAN'}</Botao>
        <p className="mt-2 text-center text-[11px] font-[700] text-dim">{METODOS[metodo].rodape} A NaDM confirma e envia; enquanto não for aprovado, podes cancelar.</p>
      </AppSheet>}
      <aside className="wallet-v7-side">
        <div className="wallet-v7-metrics mt-2.5 grid grid-cols-2 gap-2.5"><div className="rounded-[22px] border border-line bg-surface p-3.5"><Rotulo>Retido em trabalhos</Rotulo><p className="algarismos mt-1 text-[22px] font-[1000]">{formatMoney(wallet.reserved)}</p></div><div className="rounded-[22px] border border-line bg-surface p-3.5"><Rotulo>Pendente</Rotulo><p className="algarismos mt-1 text-[22px] font-[1000]">{formatMoney(wallet.pending)}</p></div></div>
        <div className="wallet-v7-data mt-3"><LinhaDeSeccao href="/estudio/perfil?tab=account" titulo="Dados de recebimento" nota={state.data?.profile.settings?.expressPhone ? 'Número Express guardado · por verificar' : 'Adicionar número Express'} icone={<Icon name="phone" />} /></div>
        <div className="wallet-v7-export"><button type="button" onClick={exportStatement} disabled={!wallet.entries.length} className="mt-2 min-h-12 w-full rounded-[22px] border border-line bg-wash px-4 text-left text-[13px] font-[900] disabled:opacity-40">Exportar movimentos · CSV ↓</button><p className="mt-1 px-2 text-[11px] font-[700] text-dim">Extracto informativo. Não substitui recibo fiscal.</p></div>
        {levantamentos.length ? <div className="wallet-v7-payouts mt-5"><Rotulo>Levantamentos</Rotulo><div className="mt-2">{levantamentos.map((payout) => { const estado = ESTADO_DO_LEVANTAMENTO[payout.status]; return <div key={payout.id} className="flex items-center gap-3 border-b border-line py-3"><div className="min-w-0 flex-1"><p className="algarismos truncate text-[13px] font-[900]">{formatMoney(payout.amount)} · {payout.destination}</p><p className="mt-0.5 text-[10.5px] font-extrabold text-dim">{payout.method === 'MULTICAIXA_EXPRESS' ? METODOS.express.nome : METODOS.iban.nome}</p><p className="mt-0.5 text-[11px] font-[700] text-dim">{new Date(payout.requestedAt).toLocaleString('pt-AO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{payout.failureReason ? ` · ${payout.failureReason}` : ''}</p></div><Pastilha tom={estado.tom}>{estado.rotulo}</Pastilha>{payout.status === 'REQUESTED' ? <button type="button" onClick={() => void cancelarLevantamento(payout.id)} className="shrink-0 text-[11.5px] font-[900] text-danger">Cancelar</button> : null}</div>; })}</div></div> : null}
      </aside>

      <section className="wallet-v7-movements"><div className="mt-5 mb-2 flex items-baseline justify-between"><Rotulo>Movimentos</Rotulo><span className="text-[11px] font-[800] text-dim">{wallet.entries.length} mais recentes</span></div>
      {wallet.entries.length ? <div>{wallet.entries.map((entry) => <div key={entry.id} className="flex items-center gap-3 border-b border-line py-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-[13px] bg-surface2 font-black text-lime-text">{entry.direction === 'CREDIT' ? '↓' : '↑'}</span><div className="min-w-0 flex-1">{entry.dealId ? <Link href={`/deals/${entry.dealId}`} className="block truncate text-[13px] font-[900]">{entry.description}</Link> : <p className="truncate text-[13px] font-[900]">{entry.description}</p>}<p className="mt-0.5 text-[11px] font-[700] text-dim">{new Date(entry.occurredAt).toLocaleString('pt-AO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></div><span className={`algarismos shrink-0 text-[13px] font-[1000] ${entry.direction === 'CREDIT' ? 'text-lime-text' : 'text-dim'}`}>{entry.direction === 'CREDIT' ? '+' : '−'}{formatMoney(entry.amount)}</span></div>)}</div> : <Vazio titulo="Ainda sem movimentos" texto="Os valores dos teus trabalhos aparecem aqui quando forem registados." accao={<Link href="/estudio/ofertas" className={creatorLink}>Ver as minhas ofertas</Link>} />}</section>
      </div>
    </>}</CreatorBoundary>
  </Screen>;
}

function monthlyEarnings(entries: WalletEntry[]) {
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (11 - index), 1);
    return { key: `${date.getFullYear()}-${date.getMonth()}`, label: date.toLocaleDateString('pt-AO', { month: 'short', year: index === 0 ? 'numeric' : undefined }), total: 0n };
  });
  const byKey = new Map(months.map(month => [month.key, month]));
  for (const entry of entries) {
    if (entry.direction !== 'CREDIT') continue;
    const date = new Date(entry.occurredAt);
    const month = byKey.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (month) month.total += BigInt(entry.amount.amount);
  }
  const max = months.reduce((value, month) => month.total > value ? month.total : value, 0n);
  return months.map(month => ({
    ...month,
    amount: { amount: month.total.toString(), currency: 'AOA' as const },
    height: max === 0n ? '4%' : `${((month.total * 96n) / max + 4n).toString()}%`,
  }));
}
