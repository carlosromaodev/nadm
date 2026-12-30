# Login profissional com Instagram — ensaio NaDM

A autorização usa a **Instagram API with Instagram Login** (não Facebook Login). O botão
na tela de entrada redirecciona para Instagram e regressa ao NaDM através do backend.

## Configuração no painel Meta

1. No produto Instagram da aplicação NaDM, abrir API setup with Instagram login >
   Set up Instagram business login. Obter o **Instagram App ID** e o segredo do
   produto. O ID da aplicação Meta não é automaticamente o ID Instagram.
2. Registar o callback HTTPS exacto, no host de ensaio:
   `https://<host-de-ensaio>/api/auth/instagram/callback`. Configurar também
   política de privacidade, remoção de dados e os papéis de teste exigidos pelo painel.
3. Usar uma conta profissional (Business ou Creator) autorizada para Standard Access.
   Confirmar as permissões no painel; para contas externas aos papéis de teste, será
   necessário o Advanced Access/App Review aplicável.
4. Com uma base PostgreSQL exclusiva de ensaio, aplicar as migrações; configurar
   `AUTH_ADAPTER=real` e as variáveis comentadas em `apps/api/.env.example`.
   O segredo Instagram e a chave de cifra são privados; não entram no frontend,
   Git ou logs. A chave aleatória de 32 bytes é necessária para ler os tokens já guardados.
5. Servir web e API no mesmo host HTTPS, com a reescrita de `/api/*` para o backend,
   restringir o acesso ao ensaio e testar o botão com a conta profissional autorizada.
   A aplicação rejeita `NODE_ENV=production` e fornecedores reais de pagamento ou
   notificações neste adaptador de ensaio. Não expor o adaptador `dev` publicamente.

## O que a autenticação faz

- Usa `instagram_business_basic` inicialmente. State aleatório, ligado ao navegador,
  expira em 10 minutos e só pode ser consumido uma vez. O código é trocado no backend.
- O ID estável Instagram associa uma conta NaDM; nunca nome, telefone ou email.
  Sem inventar contactos ou declarar identidade civil verificada.
- O token válido é cifrado AES-256-GCM, com associação ao subject. A sessão NaDM
  tem cookie Secure, HttpOnly, SameSite=Lax, expiração de 12h e revogação no logout.
  O cabeçalho X-Dev-User não autentica no modo real. A sessão não dá acesso administrativo.
- O utilizador conclui a criação do perfil antes de o publicar. A primeira autorização
  não publica conteúdos, não envia mensagens e não lê conversas ou métricas.
- Cancelamento, estado expirado, reuso de código, origem incorrecta e divergência de
  sujeito são rejeitados. Não devolve tokens nem segredos ao navegador.

## Roteiro de permissões

| Permissão | Uso previsto | Estado deste ensaio |
|---|---|---|
| instagram_business_basic | iniciar sessão, perfil profissional | implementação |
| instagram_business_content_publish | publicação autorizada pelo criador | futuro, revisão e implementação |
| instagram_business_manage_comments | leitura/resposta e moderação de comentários | futuro |
| instagram_business_manage_messages | atendimento e conversas autorizadas | futuro |
| instagram_business_manage_insights | alcance, interacções e métricas disponíveis | futuro |

Não se presume que todas as métricas ou a edição de publicações sejam suportadas
pela API. Validar cada operação e apresentar prova de uso na App Review.

## Antes de produção

- Completar DP-01: revogação/desligamento Instagram e devolução/eliminação de dados,
  futura renovação de token, recuperação da conta, autenticação administrativa/MFA,
  validação de telefone quando exigida e revisão de segurança.
- Limitar pedidos de autorização por origem/conta no proxy de produção; não manter
  credenciais expiradas indefinidamente. Definir políticas de retenção.
- Testar com credenciais reais do produto e conta profissional autorizada em HTTPS;
  os testes automatizados usam respostas Meta simuladas, mas PostgreSQL real.
- Não activar pagamentos nem publicar a versão de ensaio como produção.

Referências oficiais:
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login/
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started/

## Piloto hospedado Vercel + VPS

O frontend é uma instalação independente, protegida por Vercel Authentication
em todos os domínios. O Route Handler `/api/[...path]` obtém uma identidade
OIDC de curta duração da Vercel para a audiência HTTPS do backend.
O backend valida assinatura JWKS, expiração, issuer, audiência, subject,
ID da equipa e do projecto, e o ambiente da implantação; pedidos directos
sem token são rejeitados. Não envia cookies de autenticação Vercel à VPS.
A conta Instagram pode permanecer indisponível (`INSTAGRAM_LOGIN_ENABLED=false`)
até configurar o segredo real no servidor; o adaptador continua real e não aceita
identidades de desenvolvimento. O projecto de ensaio não activa dinheiro real.

Para executar no servidor, criar ficheiros locais privados `db.env`,
`migrate.env` e `api.env` para `infra/pilot/compose.yml`, utilizar
PostgreSQL exclusivamente do piloto e gerar as senhas na VPS.
A imagem da API deve ser etiquetada com o SHA exacto; a migração usa o papel
dono, o processo API o papel restrito. Nunca expor a porta PostgreSQL.
Configurar `NADM_PILOT_API_ORIGIN` na Vercel e as variáveis
`VERCEL_PILOT_OWNER`, `VERCEL_PILOT_OWNER_ID`, `VERCEL_PILOT_PROJECT`,
`VERCEL_PILOT_PROJECT_ID`, `VERCEL_PILOT_AUDIENCE` na VPS.
A audiência deve ser a origem HTTPS do backend. Usar o callback da origem
estável do frontend, não o hostname interno do backend.
GIFs e media grandes precisam de fluxo de upload dedicado antes do lançamento
devido aos limites de tamanho de pedido do proxy Vercel.

Referências: https://vercel.com/docs/oidc/api e https://vercel.com/docs/oidc/reference.
