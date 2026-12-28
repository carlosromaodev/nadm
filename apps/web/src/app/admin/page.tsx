'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AdminQueue, AdminShift } from '@/components/admin-console';
import {
  AdminAnalytics, AdminAuditoria, AdminCarteiras, AdminConteudo, AdminContas, AdminCriadores,
  AdminEquipa, AdminNotaParcial, AdminNotificacoes, AdminPagamentos, AdminPerfis, AdminPorLigar,
  AdminSistema, AdminVisao,
} from '@/components/admin-screens';
import { Flor } from '@/components/flor';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ACarregar, AvisoSemSessao } from '@/components/states';
import { Botao, Vazio } from '@/components/ui';
import { LoadError } from '@/components/viewer-ui';
import { adminArea, adminGroups } from '@/lib/admin-areas';
import { api, ApiError, type PlatformMetrics, type ReconciliationFinding } from '@/lib/api';
import { useResource, type ViewerProfile } from '@/lib/viewer-data';
import { useSession } from '@/lib/session';

/**
 * A consola de operação — os trinta ecrãs de `NaDMAdminScreen.dc.html`.
 *
 * É a única parte do produto em que o papel decide o acesso, e por isso a única
 * em que um 403 é a resposta certa: quem aqui chega sem ser administração não
 * fica a saber nada que já não soubesse.
 *
 * **Todas as áreas do desenho estão aqui e todas abrem.** As que têm dados reais
 * mostram-nos; as que não têm dizem o que falta no servidor, com o nome do
 * endereço que faria falta. Nenhuma desenha uma tabela de exemplo — numa consola
 * que decide dinheiro, um número inventado é pior do que um ecrã vazio.
 */
export default function AdminPage() {
  return <Suspense fallback={<ACarregar />}><AdminConsole /></Suspense>;
}

function AdminConsole() {
  const { userId, ready } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const area = adminArea(params.get('area'));
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [findings, setFindings] = useState<ReconciliationFinding[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [aTrabalhar, setATrabalhar] = useState(false);
  // Os perfis públicos alimentam Criadores, Perfis e Conteúdo; não são da administração.
  const perfis = useResource<{ profiles: ViewerProfile[] }>(['criadores', 'perfis', 'conteudo'].includes(area.key) ? '/profiles' : null);

  const carregar = useCallback(async () => {
    if (!userId) return;
    try {
      const [m, f] = await Promise.all([
        api<PlatformMetrics>('/admin/metrics', { actorUserId: userId }),
        api<{ data: ReconciliationFinding[] }>('/admin/reconciliation', { actorUserId: userId }),
      ]);
      setMetrics(m);
      setFindings(f.data);
      setSemAcesso(false);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        setSemAcesso(true);
        return;
      }
      setErro(cause instanceof Error ? cause.message : 'Não foi possível abrir o painel.');
    }
  }, [userId]);

  useEffect(() => {
    if (ready) void carregar();
  }, [ready, carregar]);

  const abrir = useCallback((key: string) => router.push(key === 'posto' ? '/admin' : `/admin?area=${key}`), [router]);

  if (!ready) return null;
  if (!userId) return <AvisoSemSessao />;
  if (semAcesso) {
    return <Screen header={<h1 className="text-[19px] font-[1000]">Operação</h1>}>
      <Vazio titulo="Esta área é da administração" texto="A tua conta não tem acesso a esta parte da NaDM." />
    </Screen>;
  }
  if (!metrics || !findings) {
    return erro
      ? <Screen header={<h1 className="text-xl font-black">Operação</h1>}><LoadError message={erro} retry={carregar} /></Screen>
      : <ACarregar />;
  }

  async function correrReconciliacao() {
    setATrabalhar(true);
    setErro(null);
    try {
      await api('/admin/reconciliation/run', { method: 'POST', actorUserId: userId! });
      await carregar();
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : 'A reconciliação falhou.');
    } finally {
      setATrabalhar(false);
    }
  }

  const abertas = findings.filter(finding => finding.status === 'OPEN');
  const fila = metrics.filas.disputasAbertas + metrics.filas.identidadesPorDecidir + metrics.filas.levantamentosPorDecidir + abertas.length;
  const lista = perfis.data?.profiles ?? [];

  return <div data-skin="light" className="admin-workspace rolo min-h-0 flex-1 bg-bg text-ink">
    <aside className="admin-sidebar">
      <Link href="/admin" className="admin-brand"><Flor className="size-[26px]" /><span><b>NaDM</b><small>Operações</small></span></Link>
      <nav aria-label="Consola de operação">
        {adminGroups().map(group => <div key={group.nome} className="admin-nav-group">
          <p className="admin-nav-label"><i data-tom={group.tom} aria-hidden="true" />{group.nome}</p>
          {group.areas.map(item => <Link
            key={item.key}
            href={item.key === 'posto' ? '/admin' : `/admin?area=${item.key}`}
            aria-current={item.key === area.key ? 'page' : undefined}
            className={item.key === area.key ? 'active' : undefined}
          >
            {item.nome}
            {item.key === 'posto' && fila ? <span className="admin-nav-count algarismos">{fila}</span> : null}
          </Link>)}
        </div>)}
      </nav>
      <AdminShift userId={userId} fila={fila} divergencias={abertas.length} />
      <span className="admin-sidebar-foot">Consola administrativa · cada decisão fica na auditoria</span>
    </aside>

    <main className="admin-main">
      <header className="admin-header">
        <div>
          <span className="rotulo">{area.grupo}</span>
          <h1>{area.nome}</h1>
          <p>{area.sub}</p>
        </div>
        {(area.key === 'posto' || area.key === 'carteiras' || area.key === 'pagamentos') &&
          <Botao onClick={() => void correrReconciliacao()} disabled={aTrabalhar}>{aTrabalhar ? 'A cruzar…' : 'Correr reconciliação'}</Botao>}
      </header>
      {erro && <p className="mt-4 rounded-2xl bg-wash p-3 text-sm font-[800] text-danger" role="alert">{erro}</p>}

      <div className="admin-area">
        {area.key === 'posto' && <>
          <AdminVisao metrics={metrics} findings={findings} onAbrir={abrir} />
          <AdminQueue userId={userId} findings={findings} onChanged={carregar} />
        </>}
        {area.key === 'visao' && <AdminVisao metrics={metrics} findings={findings} onAbrir={abrir} />}
        {area.key === 'analytics' && <><AdminAnalytics metrics={metrics} /><AdminNotaParcial>Estes números são os que a NaDM mede: pedidos e dinheiro do razão. Visitas ao perfil não são contadas, por isso não há funil de visita a pedido.</AdminNotaParcial></>}
        {area.key === 'sistema' && <><AdminSistema metrics={metrics} /><AdminNotaParcial>Mede-se o atraso do despacho e os pagamentos que ficaram a meio. Latência e erros por minuto ainda não são recolhidos.</AdminNotaParcial></>}
        {area.key === 'auditoria' && <AdminAuditoria userId={userId} />}

        {area.key === 'utilizadores' && <><AdminContas userId={userId} onChanged={carregar} /><AdminNotaParcial>Não há lista de contas: o identificador copia-se de uma linha da auditoria ou de uma disputa.</AdminNotaParcial></>}
        {area.key === 'criadores' && (perfis.loading ? <ACarregar /> : perfis.error ? <LoadError message={perfis.error} retry={perfis.retry} /> : <AdminCriadores perfis={lista} />)}
        {area.key === 'perfis' && (perfis.loading ? <ACarregar /> : perfis.error ? <LoadError message={perfis.error} retry={perfis.retry} /> : <><AdminPerfis perfis={lista} /><AdminNotaParcial>Ocultar, limitar ou retirar o selo ainda não são possíveis. A única medida disponível é suspender a conta inteira.</AdminNotaParcial></>)}
        {area.key === 'conteudo' && (perfis.loading ? <ACarregar /> : perfis.error ? <LoadError message={perfis.error} retry={perfis.retry} /> : <><AdminConteudo perfis={lista} userId={userId} /><AdminNotaParcial>Abre-se o catálogo de um criador de cada vez. Abrir conteúdo pago aqui não conta como venda nem como visualização.</AdminNotaParcial></>)}

        {area.key === 'dm' && <><AdminPorLigar area={area} /><AdminNotaParcial>Entrar numa conversa exige disputa aberta, e cada leitura fica na auditoria. Faz-se pela fila de casos.</AdminNotaParcial><Link href="/admin" className="admin-link-action">Abrir a fila de casos</Link></>}
        {area.key === 'moderacao' && <><AdminContas userId={userId} onChanged={carregar} /><AdminNotaParcial>Suspender e repor são as únicas medidas que existem. Advertência, remoção de conteúdo e recurso ainda não.</AdminNotaParcial></>}

        {area.key === 'pagamentos' && <AdminPagamentos metrics={metrics} findings={findings} />}
        {area.key === 'carteiras' && <AdminCarteiras findings={findings} />}
        {(area.key === 'levantamentos' || area.key === 'disputas' || area.key === 'kyc') && <AdminQueue userId={userId} findings={[]} onChanged={carregar} inicial={area.key === 'levantamentos' ? 'Levantamentos' : area.key === 'disputas' ? 'Disputas' : 'Identidade'} />}

        {area.key === 'notificacoes' && <><AdminNotificacoes metrics={metrics} /><AdminNotaParcial>Só o SMS sai mesmo. Push e email continuam em canal de desenvolvimento e ficam registados como tal.</AdminNotaParcial></>}
        {area.key === 'equipa' && <AdminEquipa />}

        {area.estado === 'por-ligar' && area.key !== 'dm' && <AdminPorLigar area={area} />}
      </div>
    </main>
  </div>;
}
