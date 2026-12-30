import { getVercelOidcToken } from '@vercel/oidc';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const noStore={'cache-control':'no-store','referrer-policy':'no-referrer'};
const error=(status:number,message:string)=>Response.json({message},{status,headers:noStore});
async function proxy(req:Request,{params}:{params:Promise<{path:string[]}>}) {
  const {path}=await params;
  if(!path.length||path.some(s=>s==='.'||s==='..'||!/^[-A-Za-z0-9._~]+$/.test(s)))return error(400,'Caminho inválido.');
  const remote=process.env.NADM_PILOT_API_ORIGIN;
  const base=remote ? new URL(remote) : new URL(process.env.API_INTERNAL_URL??'http://127.0.0.1:3333/api');
  if(remote && (base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash))return error(503,'Serviço em preparação.');
  if(process.env.VERCEL && !remote)return error(503,'Backend em preparação.');
  const target=new URL(base.pathname.replace(/\/$/,'')+(remote?'/api':'')+'/'+path.map(encodeURIComponent).join('/'),base.origin);
  target.search=new URL(req.url).search;
  const outgoing=new Headers();
  for(const name of ['content-type','accept','origin','if-none-match']){const v=req.headers.get(name);if(v)outgoing.set(name,v);}
  // Only NaDM session cookies reach the VPS; Vercel deployment credentials never leave it.
  const cookie=(req.headers.get('cookie')??'').split(';').map(v=>v.trim()).filter(v=>/^__Host-nadm_(session|oauth)=/.test(v)).join('; ');
  if(cookie)outgoing.set('cookie',cookie);
  if(remote){
    try{outgoing.set('authorization','Bearer '+await getVercelOidcToken({audience:base.origin}));}
    catch{return error(503,'Ligação segura indisponível.');}
  }else if(req.headers.has('x-dev-user'))outgoing.set('x-dev-user',req.headers.get('x-dev-user')!);
  try{
    const body=['GET','HEAD'].includes(req.method)?undefined:await req.arrayBuffer();
    if(body && body.byteLength>15*1024*1024)return error(413,'Pedido demasiado grande.');
    const upstream=await fetch(target,{method:req.method,headers:outgoing,body,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(25000)});
    const headers=new Headers(noStore);
    for(const name of ['content-type','content-disposition','etag']){const v=upstream.headers.get(name);if(v)headers.set(name,v);}
    for(const c of upstream.headers.getSetCookie())if(/^__Host-nadm_(oauth|session)=/.test(c))headers.append('set-cookie',c);
    const location=upstream.headers.get('location');
    if(location){if(!location.startsWith('/')||location.startsWith('//')||location.includes('\\'))return error(502,'Retorno inválido.');headers.set('location',location);}
    return new Response([204,304].includes(upstream.status)||req.method==='HEAD'?null:upstream.body,{status:upstream.status,headers});
  }catch{return error(502,'Serviço temporariamente indisponível.');}
}
export const GET=proxy, POST=proxy,PATCH=proxy,PUT=proxy,DELETE=proxy,HEAD=proxy,OPTIONS=proxy;
