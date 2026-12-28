/**
 * O catálogo da consola de administração (`NaDMAdminScreen.dc.html`).
 *
 * São **trinta ecrãs em sete grupos**. O desenho distribui-os por nove papéis —
 * Super Admin, Operações, Suporte, Trust & Safety, Finanças, Risco/KYC,
 * Integrações, Análise e Leitura — com uma matriz de quem vê e quem age.
 *
 * **Essa matriz não está aqui a filtrar nada, e é de propósito.** A autorização
 * é verificada no servidor a cada pedido; hoje o servidor tem um papel só,
 * `ADMIN`, imposto pelo `RolesGuard` em `/admin/**`. Esconder entradas no
 * cliente por um papel que o servidor não conhece seria desenhar um cadeado sem
 * fechadura. A matriz fica como o que é — a especificação do que falta decidir —
 * e vive no ecrã «Equipa e papéis».
 *
 * `estado` diz o que cada ecrã é hoje:
 *
 * - `ligado` — lê dados reais da API e as acções que oferece existem;
 * - `parcial` — mostra a parte que a API dá e diz o que falta;
 * - `por-ligar` — não há backend; o ecrã explica o que seria preciso, e **não
 *   desenha números inventados**.
 */
export type AdminAreaState = 'ligado' | 'parcial' | 'por-ligar';
export type AdminTone = 'lime' | 'lilac' | 'amber' | 'danger';

export interface AdminArea {
  key: string;
  nome: string;
  grupo: string;
  tom: AdminTone;
  /** A frase do desenho, que diz para que serve o ecrã. */
  sub: string;
  estado: AdminAreaState;
  /** O que a API dá hoje. Vazio quando não dá nada. */
  fonte?: string;
  /** O que falta para o ecrã ficar inteiro. Obrigatório fora de `ligado`. */
  falta?: string;
}

export const ADMIN_GROUPS: { nome: string; tom: AdminTone }[] = [
  { nome: 'O teu posto', tom: 'lime' },
  { nome: 'Visão', tom: 'lime' },
  { nome: 'Contas', tom: 'lilac' },
  { nome: 'Conteúdo e conversa', tom: 'amber' },
  { nome: 'Dinheiro', tom: 'lime' },
  { nome: 'Risco e produtos', tom: 'danger' },
  { nome: 'Plataforma', tom: 'lilac' },
];

export const ADMIN_AREAS: AdminArea[] = [
  { key: 'posto', nome: 'O meu posto', grupo: 'O teu posto', tom: 'lime', estado: 'ligado', fonte: '/admin/disputes · /admin/identity-verifications · /admin/payouts · /admin/reconciliation',
    sub: 'A tua primeira página: o que te pede decisão hoje, numa fila só.' },

  { key: 'visao', nome: 'Visão geral', grupo: 'Visão', tom: 'lime', estado: 'ligado', fonte: '/admin/metrics · /admin/reconciliation',
    sub: 'O que está a acontecer agora em toda a NaDM. Cada número abre a área onde se resolve.' },
  { key: 'analytics', nome: 'Analytics', grupo: 'Visão', tom: 'lime', estado: 'parcial', fonte: '/admin/metrics',
    sub: 'Funis, receita, retenção e desempenho — só leitura, sem acções destrutivas.',
    falta: 'As métricas existentes são contagens e somas do razão. Funil de visita a pedido, retenção e desempenho do suporte precisam de eventos de produto que não são recolhidos.' },
  { key: 'sistema', nome: 'Sistema', grupo: 'Visão', tom: 'lime', estado: 'parcial', fonte: '/admin/metrics (integridade)',
    sub: 'Saúde da API, filas, base de dados, jobs, webhooks e incidentes.',
    falta: 'O que se mede hoje é o atraso do outbox e as intenções de pagamento presas. Latência, erros por minuto, estado do Postgres e dos webhooks exigem recolha de telemetria que o SDD §15 ainda não fecha.' },
  { key: 'auditoria', nome: 'Auditoria', grupo: 'Visão', tom: 'lime', estado: 'ligado', fonte: '/admin/audit',
    sub: 'Quem fez o quê, em que conta, quando e porquê. Só se acrescenta; ninguém edita nem apaga.' },

  { key: 'utilizadores', nome: 'Utilizadores', grupo: 'Contas', tom: 'lilac', estado: 'parcial', fonte: '/admin/users/:id/suspend · /admin/users/:id/reinstate',
    sub: 'Qualquer conta, com estado, verificações e restrições.',
    falta: 'Suspender e repor existem e funcionam, mas não há listagem de contas: falta um `GET /admin/users`. Até lá parte-se de um identificador vindo da auditoria ou de uma disputa.' },
  { key: 'u360', nome: 'Conta 360', grupo: 'Contas', tom: 'lilac', estado: 'por-ligar',
    sub: 'Tudo sobre uma conta num ecrã, em vez de quinze páginas.',
    falta: 'Os onze separadores do desenho juntam perfil, conteúdo, DM, pedidos, financeiro, eventos, adesões, segurança, denúncias e auditoria de uma pessoa. Nenhum endpoint devolve isso por conta, e juntá-los sem regra de acesso própria abriria a conversa de qualquer pessoa a quem é administração (RN-064).' },
  { key: 'criadores', nome: 'Criadores', grupo: 'Contas', tom: 'lilac', estado: 'ligado', fonte: '/profiles',
    sub: 'Perfil, ofertas, disponibilidade e reputação de quem vende.' },
  { key: 'marcas', nome: 'Marcas', grupo: 'Contas', tom: 'lilac', estado: 'por-ligar',
    sub: 'Empresas, equipas, campanhas, criadores contratados e o que pagaram.',
    falta: 'A conta de marca é hoje um modo de organizar os pedidos da mesma conta, e os seus dados vivem no navegador de quem a usa (ver `lib/brand-account.ts`). Não existe entidade de empresa na base de dados para listar aqui.' },
  { key: 'perfis', nome: 'Perfis', grupo: 'Contas', tom: 'lilac', estado: 'parcial', fonte: '/profiles',
    sub: 'Ver o perfil como o público o vê, e decidir sobre visibilidade.',
    falta: 'A listagem é real. Ocultar, limitar e retirar o selo são acções de moderação que o servidor ainda não tem — só suspender a conta inteira existe.' },

  { key: 'conteudo', nome: 'Conteúdo', grupo: 'Conteúdo e conversa', tom: 'amber', estado: 'parcial', fonte: '/profiles/:handle/content',
    sub: 'Publicações, playlists e conteúdo pago, com o acesso de cada um.',
    falta: 'Lê-se o catálogo de um criador de cada vez, porque não há listagem global. Histórico de versões e remoção com versão guardada não existem no modelo de conteúdo.' },
  { key: 'dm', nome: 'DM e chats', grupo: 'Conteúdo e conversa', tom: 'amber', estado: 'parcial', fonte: '/admin/disputes/deals/:id/conversation',
    sub: 'Metadados sempre; o conteúdo só com motivo, registo e disputa aberta.',
    falta: 'A entrada numa conversa existe e é auditada, mas **só com disputa aberta** (RN-064) — é por isso que se faz pela fila de casos. O break glass com segundo factor e aviso à direcção que o desenho mostra é uma decisão por tomar.' },
  { key: 'suporte', nome: 'Suporte', grupo: 'Conteúdo e conversa', tom: 'amber', estado: 'por-ligar',
    sub: 'Tickets com o contexto da conta ao lado, macros, notas internas e SLA.',
    falta: 'Não existe entidade de ticket, nem canal de entrada, nem prazo de serviço definido no SDD. É produto novo, não interface em falta.' },
  { key: 'denuncias', nome: 'Denúncias', grupo: 'Conteúdo e conversa', tom: 'amber', estado: 'por-ligar',
    sub: 'Perfil, conteúdo, mensagem, fraude, assédio, spam, marca, pagamento ou evento.',
    falta: 'Denunciar não existe em lado nenhum do produto — nem no ecrã do fã, nem na API. Sem a denúncia não há fila de denúncias.' },
  { key: 'moderacao', nome: 'Moderação', grupo: 'Conteúdo e conversa', tom: 'amber', estado: 'parcial', fonte: '/admin/users/:id/suspend · /admin/users/:id/reinstate',
    sub: 'Evidência, regra aplicada e proposta lado a lado, com o recurso revisto por outra pessoa.',
    falta: 'Suspender e repor uma conta são as únicas medidas que existem. Advertência, remoção de conteúdo, suspensão temporária, banimento com duas pessoas e recurso são regras que não estão no SDD §7.' },

  { key: 'pedidos', nome: 'Pedidos', grupo: 'Dinheiro', tom: 'lime', estado: 'por-ligar',
    sub: 'Todas as interacções pagas, com o estado e o prazo de cada uma.',
    falta: 'A listagem de pedidos é sempre pelo papel de quem pede (`/deals?role=…`), porque ninguém vê o pedido de outrem. Uma vista de operação precisa de um `GET /admin/deals` próprio, com a sua regra de acesso e auditoria.' },
  { key: 'eventos', nome: 'Eventos', grupo: 'Dinheiro', tom: 'lime', estado: 'por-ligar',
    sub: 'Bilhetes vendidos, check-ins, cancelamentos e reembolsos.',
    falta: 'Bilheteira não existe. O ecrã de eventos do criador é um rascunho local, e não há bilhete, check-in nem reembolso de evento na base de dados.' },
  { key: 'pagamentos', nome: 'Pagamentos', grupo: 'Dinheiro', tom: 'lime', estado: 'parcial', fonte: '/admin/reconciliation · /admin/metrics',
    sub: 'Intenções, referência do parceiro, falhas e o que falta reconciliar.',
    falta: 'Vê-se o que a reconciliação encontrou — intenções presas, capturas sem lançamento, divergências com o parceiro. A lista de cada cobrança exige um `GET /admin/payment-intents` que não existe.' },
  { key: 'carteiras', nome: 'Carteiras', grupo: 'Dinheiro', tom: 'lime', estado: 'parcial', fonte: '/admin/reconciliation',
    sub: 'Disponível, retido e o razão que o explica. Contabilidade, não um número.',
    falta: 'A consola mostra as divergências entre a projecção e o razão. **Não existe «alterar saldo», e não vai existir**: o saldo é o resultado dos movimentos (RN-050). Um ajuste seria um lançamento com motivo e segunda pessoa, e esse mecanismo é decisão por tomar.' },
  { key: 'levantamentos', nome: 'Levantamentos', grupo: 'Dinheiro', tom: 'lime', estado: 'ligado', fonte: '/admin/payouts',
    sub: 'Pedidos de saída, com aprovação, processamento, confirmação e falha.' },
  { key: 'disputas', nome: 'Disputas', grupo: 'Dinheiro', tom: 'lime', estado: 'ligado', fonte: '/admin/disputes',
    sub: 'Comprador contra criador, com a evidência, os registos e as duas saídas.' },

  { key: 'kyc', nome: 'KYC e risco', grupo: 'Risco e produtos', tom: 'danger', estado: 'ligado', fonte: '/admin/identity-verifications',
    sub: 'Documentos submetidos, estado de verificação e decisão.' },
  { key: 'pro', nome: 'NaDM Pro', grupo: 'Risco e produtos', tom: 'danger', estado: 'por-ligar',
    sub: 'Assinaturas do plano da NaDM aos criadores, com cobranças e o que cada plano abre.',
    falta: 'O ecrã do Pro no estúdio é apresentação: não há subscrição, nem cobrança recorrente, nem plano guardado na conta.' },
  { key: 'memberships', nome: 'Memberships', grupo: 'Risco e produtos', tom: 'danger', estado: 'por-ligar',
    sub: 'Os tiers que cada criador vende aos fãs, assinantes e cobranças falhadas.',
    falta: 'A oferta de adesão existe como preço no perfil, mas a cobrança recorrente não está ligada. Sem cobrança não há assinante nem falha de cobrança para listar.' },

  { key: 'apis', nome: 'APIs e integrações', grupo: 'Plataforma', tom: 'lilac', estado: 'por-ligar',
    sub: 'Providers, webhooks, quotas, custos e credenciais — que nunca se mostram inteiras.',
    falta: 'Os fornecedores de SMS e de contagem social são escolhidos por variável de ambiente e validados no arranque. Expô-los numa consola exige um endpoint que leia estado sem revelar segredo, e isso ainda não existe.' },
  { key: 'notificacoes', nome: 'Notificações', grupo: 'Plataforma', tom: 'lilac', estado: 'parcial', fonte: '/admin/metrics (integridade)',
    sub: 'Push, SMS e email: enviados, falhados, templates e filas.',
    falta: 'Vê-se o que falta despachar do outbox. Taxa de entrega por template exige que o canal devolva o resultado — e push e email continuam no canal falso.' },
  { key: 'flags', nome: 'Feature flags', grupo: 'Plataforma', tom: 'lilac', estado: 'por-ligar',
    sub: 'Ligar uma função para todos, um país, uma conta ou um grupo de teste.',
    falta: 'Não há sistema de flags. O que existe são variáveis de ambiente lidas no arranque, que mudam de valor com um reinício e não por conta.' },
  { key: 'config', nome: 'Configuração', grupo: 'Plataforma', tom: 'lilac', estado: 'por-ligar',
    sub: 'Taxas, limites, prazos e regras. Mudar uma taxa pede duas pessoas.',
    falta: 'A taxa dos 5% de cada lado e os prazos vivem na configuração validada no arranque, não numa tabela. Mudá-los em funcionamento mudaria a conta de pagamentos já feitos, e por isso exige uma decisão sobre versões de preço antes de qualquer interface.' },
  { key: 'aprovacoes', nome: 'Aprovações', grupo: 'Plataforma', tom: 'lilac', estado: 'por-ligar',
    sub: 'O que uma pessoa sozinha não pode fazer. Quem pede nunca aprova.',
    falta: 'O duplo controlo não existe no servidor: hoje qualquer administração decide sozinha, e o que fica é o registo de auditoria. Pôr um segundo par de olhos a sério é uma mudança de modelo, não um ecrã.' },
  { key: 'equipa', nome: 'Equipa e papéis', grupo: 'Plataforma', tom: 'lilac', estado: 'parcial',
    sub: 'Os papéis da consola e o que cada um pode ver e fazer.',
    falta: 'O servidor tem um papel só — `ADMIN` — imposto pelo `RolesGuard` em `/admin/**`. Os nove papéis do desenho são a especificação do que falta decidir, e estão aqui como tal.' },
];

export function adminArea(key: string | null | undefined): AdminArea {
  return ADMIN_AREAS.find(area => area.key === key) ?? ADMIN_AREAS[0];
}

/** Os grupos com as suas áreas, pela ordem do desenho. */
export function adminGroups(): { nome: string; tom: AdminTone; areas: AdminArea[] }[] {
  return ADMIN_GROUPS.map(group => ({
    ...group,
    areas: ADMIN_AREAS.filter(area => area.grupo === group.nome),
  }));
}

/**
 * Os nove papéis do desenho, com o que cada um abre. É especificação: nenhum
 * deles existe no servidor.
 */
export const ADMIN_ROLES = [
  { key: 'sa', nome: 'Super Admin', resumo: 'Aprova o que ninguém aprova sozinho. Único que muda papéis — e nunca o próprio.' },
  { key: 'ops', nome: 'Operations', resumo: 'Mantém a NaDM a andar: sistema, pedidos, eventos e notificações.' },
  { key: 'sup', nome: 'Support', resumo: 'Responde às pessoas. Vê contexto, não vê dinheiro.' },
  { key: 'ts', nome: 'Trust & Safety', resumo: 'Denúncias, moderação e conteúdo. Com a direcção, o único que faz break glass.' },
  { key: 'fin', nome: 'Finance', resumo: 'Pagamentos, carteiras, levantamentos e disputas com dinheiro travado.' },
  { key: 'risk', nome: 'Risk/KYC', resumo: 'Documentos, verificação e contas ligadas.' },
  { key: 'api', nome: 'Partnerships/API', resumo: 'Providers, quotas e credenciais. Com a direcção, o único que lhes mexe.' },
  { key: 'an', nome: 'Analyst', resumo: 'Lê os números sem os poder mudar.' },
  { key: 'ro', nome: 'Read Only', resumo: 'Audita de fora: vê o suficiente para auditar e nada que permita agir.' },
] as const;
