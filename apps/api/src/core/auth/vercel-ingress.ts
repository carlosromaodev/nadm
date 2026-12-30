import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
export type PilotTrust={owner:string;ownerId:string;project:string;projectId:string;audience:string};
export function vercelIngress(trust:PilotTrust, keys?:JWTVerifyGetKey) {
  const issuer='https://oidc.vercel.com/'+trust.owner;
  const jwks=keys??createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'),{timeoutDuration:5000,cooldownDuration:30000});
  return async function allowed(authorization:unknown):Promise<boolean>{
    if(typeof authorization!=='string'||!/^Bearer [A-Za-z0-9_.-]{20,8192}$/.test(authorization))return false;
    try {
      const {payload}=await jwtVerify(authorization.slice(7),jwks,{
        algorithms:['RS256'],issuer,audience:trust.audience,
        subject:'owner:'+trust.owner+':project:'+trust.project+':environment:production',
        requiredClaims:['iat','exp','nbf','sub','iss','aud'],clockTolerance:5,
      });
      return payload.owner_id===trust.ownerId&&payload.project_id===trust.projectId&&payload.environment==='production'&&typeof payload.deployment_id==='string'&&payload.deployment_id.startsWith('dpl_');
    }catch{return false;}
  };
}
