import { beforeAll, describe, expect, it } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { vercelIngress } from './vercel-ingress';
const trust={owner:'cavinova-test',ownerId:'team_test',project:'nadm-piloto',projectId:'prj_test',audience:'https://backend.example.test'};
let key:Awaited<ReturnType<typeof generateKeyPair>>;
const claims={owner_id:trust.ownerId,project_id:trust.projectId,environment:'production',deployment_id:'dpl_test'};
const issuer='https://oidc.vercel.com/'+trust.owner;
const subject='owner:'+trust.owner+':project:'+trust.project+':environment:production';
beforeAll(async()=>{key=await generateKeyPair('RS256');});
async function signed(extra:Record<string,unknown>={},audience=trust.audience,subjectValue=subject){
  return 'Bearer '+await new SignJWT({...claims,...extra}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(issuer).setAudience(audience).setSubject(subjectValue).setIssuedAt().setNotBefore('0s').setExpirationTime('2m').sign(key.privateKey);
}
const verify=(token:unknown)=>vercelIngress(trust,async()=>key.publicKey)(token);
describe('Vercel private pilot ingress',()=>{
  it('accepts only signed production deployment identity for designated audience',async()=>{expect(await verify(await signed())).toBe(true);});
  it('denies missing credentials, wrong audience, other project and preview',async()=>{
    expect(await verify(undefined)).toBe(false);
    expect(await verify(await signed({},'https://other.example.test'))).toBe(false);
    expect(await verify(await signed({project_id:'prj_other'}))).toBe(false);
    expect(await verify(await signed({environment:'preview'}))).toBe(false);
    expect(await verify(await signed({owner_id:'team_other'}))).toBe(false);
    expect(await verify(await signed({deployment_id:undefined}))).toBe(false);
  });
  it('denies forged signature',async()=>{
    const other=await generateKeyPair('RS256');
    const fake=await new SignJWT(claims).setProtectedHeader({alg:'RS256'}).setIssuer(issuer).setAudience(trust.audience).setSubject(subject).setIssuedAt().setNotBefore('0s').setExpirationTime('2m').sign(other.privateKey);
    expect(await verify('Bearer '+fake)).toBe(false);
  });
});
