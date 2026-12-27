// Test-only deterministic academy owner/teacher membership fixture.
import {createHash} from 'node:crypto';
export const FIXTURE_AUTH={SUPABASE_URL:'https://academy.fixture.invalid',SUPABASE_ANON_KEY:'fixture'};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
export function actorHeaders(seed){
 const hex=createHash('sha256').update(String(seed)).digest('hex').slice(0,32),id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 return {authorization:'Bearer '+b64({alg:'ES256'})+'.'+b64({sub:id})+'.fixture'};
}
export function fakeAuth(url,options){
 const u=new URL(String(url));if(u.hostname!=='academy.fixture.invalid')return null;
 const id=JSON.parse(Buffer.from(options.headers.authorization.split('.')[1],'base64url')).sub;
 if(u.pathname==='/rest/v1/rpc/is_pro')return new Response('false');
 if(u.pathname==='/rest/v1/ac_members'&&u.searchParams.get('user_id')==='eq.'+id)return new Response(JSON.stringify([{user_id:id,role:'teacher'}]));
 throw Error('unexpected fixture auth route');
}
