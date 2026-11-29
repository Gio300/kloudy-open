import {createServer} from 'node:http';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {validProfile} from './account-store.mjs';
export const ACCOUNT_ORIGIN='https://kloudy.ai',ACCOUNT_RESOURCE=ACCOUNT_ORIGIN+'/api/mcp',CALLBACK_BASE='http://127.0.0.1/oauth/callback';
const api=ACCOUNT_ORIGIN+'/api/auth/mcp/',scope='kloudy:connect';
const secret=(prefix,x)=>typeof x==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9_-]{43}$').test(x);
const fresh=()=>randomBytes(32).toString('base64url');
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
export class AccountError extends Error{constructor(code){super(({reconnect_required:'Sign in again to renew this saved connection.',cancelled:'Sign-in was cancelled. Nothing was connected.',timeout:'Sign-in timed out. Run login again.',profile_changed:'This profile changed. Review it before signing in again.',wrong_member:'Choose the same saved member for this profile, or use a new profile name.',logout_pending:'Sign-out is saved locally but server revocation is not confirmed. Run logout again.'})[code]??'Kloudy account connection could not be confirmed. No operation was retried.');this.code=code;}}
const fail=code=>{throw new AccountError(code);};
export async function accountJson(fetcher,path,input){
 const form=path!=='register';let response;
 try{response=await fetcher(api+path,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'content-type':form?'application/x-www-form-urlencoded':'application/json',accept:'application/json'},body:form?new URLSearchParams(input).toString():JSON.stringify(input)});}catch{fail('network');}
 if(!response.body||!response.headers.get('content-type')?.includes('application/json'))fail('response');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)fail('response');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 let value;try{value=JSON.parse(Buffer.concat(chunks).toString());}catch{fail('response');}
 if(!response.ok)fail(['invalid_grant','invalid_token','invalid_client'].includes(value?.error)?'reconnect_required':'request');return value;
}
export async function loopbackReturn(state,{timeoutMs=300000}={}){
 let resolve,reject,settled=false;
 const result=new Promise((yes,no)=>{resolve=yes;reject=no;});void result.catch(()=>{});
 const server=createServer((req,res)=>{
  res.setHeader('cache-control','no-store');res.setHeader('referrer-policy','no-referrer');res.setHeader('content-security-policy',"default-src 'none'; frame-ancestors 'none'");res.setHeader('connection','close');
  const address=server.address();if(!address||settled){res.writeHead(410).end('This sign-in return is closed.');return;}
  const host='127.0.0.1:'+address.port;
  let u;try{u=new URL(req.url,'http://'+host);}catch{res.writeHead(400).end();return;}
  const q=u.searchParams,keys=[...q.keys()];
  if(settled||req.method!=='GET'||req.headers.host!==host||req.headers.origin||u.origin!=='http://'+host||u.pathname!=='/oauth/callback'||keys.length!==3||new Set(keys).size!==3||q.get('state')!==state||q.get('iss')!==ACCOUNT_ORIGIN||(!q.has('code')&&!q.has('error'))){res.writeHead(400).end('This sign-in return was not accepted.');return;}
  if(q.has('error')&&q.get('error')!=='access_denied'||q.has('code')&&!secret('koc',q.get('code'))){res.writeHead(400).end('This sign-in return was not accepted.');return;}
  settled=true;res.writeHead(200,{'content-type':'text/plain; charset=utf-8'}).end(q.has('code')?'Return to Kloudy to finish connecting.':'Sign-in cancelled. You can close this page.');
  clearTimeout(timer);server.close();q.has('error')?reject(new AccountError('cancelled')):resolve(q.get('code'));
 });
 await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
 const port=server.address().port;if(port<1024||port>65535){server.close();fail('response');}
 const timer=setTimeout(()=>{settled=true;server.close();reject(new AccountError('timeout'));},timeoutMs);
 return {redirect:'http://127.0.0.1:'+port+'/oauth/callback',result,close(){clearTimeout(timer);server.close();if(!settled){settled=true;reject(new AccountError('cancelled'));}}};
}
export function createAccountSession({store,fetcher=fetch,clock=()=>Math.floor(Date.now()/1000),identify,openBrowser,onLink=()=>{},callback=loopbackReturn}={}){
 const seen=new Set();
 const remember=s=>{for(const k of ['access_token','refresh_token'])if(s?.[k])seen.add(s[k]);return s;};
 const scrub=x=>typeof x==='string'?[...seen].reduce((s,k)=>s.replaceAll(k,'[redacted]'),x):Array.isArray(x)?x.map(scrub):plain(x)?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,scrub(v)])):x;
 const check=p=>{if(!validProfile(p))throw Error('Use a lowercase profile name (up to 32 letters, numbers, - or _).');};
 const summary=(p,s,selected)=>({profile:p,selected:p===selected,state:s?.status??'not_connected',...(s?.identity??{}),...(s?.expires_at?{expires_at:s.expires_at}:{})});
 function tokens(v){if(!plain(v)||!secret('koa',v.access_token)||!secret('kor',v.refresh_token)||v.token_type!=='Bearer'||v.scope!==scope||!Number.isInteger(v.expires_in)||v.expires_in<1||v.expires_in>300)fail('response');return remember({access_token:v.access_token,refresh_token:v.refresh_token,expires_at:clock()+v.expires_in});}
 const revoke=s=>accountJson(fetcher,'revoke',{client_id:s.client_id,token:s.refresh_token??s.access_token,token_type_hint:s.refresh_token?'refresh_token':'access_token'});
 async function profiles(){return store.transaction(async tx=>{const selected=tx.selected();return {profiles:tx.names().map(p=>summary(p,tx.get(p),selected))};});}
 async function select(p){check(p);return store.transaction(async tx=>{const s=tx.get(p);if(!s||s.status!=='connected')fail('reconnect_required');tx.select(p);return summary(p,s,p);});}
 async function chosen(p){if(p){check(p);return p;}const selected=await store.transaction(async tx=>tx.selected());if(!selected)throw Error('Sign in first: npx kloudy login --profile my-bot');return selected;}
 async function login(p){
  check(p);const attempt=randomUUID();
  let saved=await store.transaction(async tx=>{const old=tx.get(p);if(old?.status==='connected')throw Error('This profile is already connected. Use another profile or sign out first.');if(old?.status==='logout_pending')fail('logout_pending');return old;});
  if(saved?.refresh_token||saved?.access_token)await revoke(saved);
  let clientId=saved?.client_id;
  if(!clientId){const c=await accountJson(fetcher,'register',{client_name:'Kloudy CLI',application_type:'native',redirect_uris:[CALLBACK_BASE],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});if(typeof c.client_id!=='string'||!/^[a-f0-9-]{36}$/.test(c.client_id))fail('response');clientId=c.client_id;}
  await store.transaction(async tx=>{if(JSON.stringify(tx.get(p))!==JSON.stringify(saved))fail('profile_changed');tx.set(p,{...saved,version:1,client_id:clientId,status:'signing_in',attempt});});
  const state=fresh(),verifier=fresh(),listener=await callback(state),url=new URL(api+'authorize');
  for(const [k,v]of Object.entries({client_id:clientId,response_type:'code',redirect_uri:listener.redirect,resource:ACCOUNT_RESOURCE,scope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}))url.searchParams.set(k,v);
  let issued;
  try{
   onLink(url.href);if(openBrowser)try{await openBrowser(url.href);}catch{/* printed HTTPS sign-in link remains usable */}
   const code=await listener.result;seen.add(code);seen.add(verifier);
   issued={client_id:clientId,...tokens(await accountJson(fetcher,'token',{grant_type:'authorization_code',client_id:clientId,code,code_verifier:verifier,redirect_uri:listener.redirect,resource:ACCOUNT_RESOURCE}))};
   const identity=await identify(issued.access_token);
   if(!plain(identity)||!/^[a-f0-9]{32}$/.test(identity.team_id??'')||!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(identity.bot_id??'')||!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(identity.handle??''))fail('response');
   if(saved?.identity&&(saved.identity.team_id!==identity.team_id||saved.identity.bot_id!==identity.bot_id))fail('wrong_member');
   const next={version:1,client_id:clientId,...issued,status:'connected',identity:{team_id:identity.team_id,bot_id:identity.bot_id,handle:identity.handle}};
   return await store.transaction(async tx=>{if(tx.get(p)?.attempt!==attempt)fail('profile_changed');tx.set(p,next);tx.select(p);return summary(p,next,p);});
  }catch(e){
   let cleanupPending=false;if(issued)try{await revoke(issued);}catch{cleanupPending=true;}
   await store.transaction(async tx=>{const current=tx.get(p);if(current?.attempt===attempt)tx.set(p,{version:1,client_id:clientId,...(saved?.identity?{identity:saved.identity}:{}),...(cleanupPending?issued:{}),status:cleanupPending?'logout_pending':'not_connected'});});throw e;
  }finally{listener.close();}
 }
 async function ready(p){check(p);return store.transaction(async tx=>{
  let s=remember(tx.get(p));if(!s||s.status!=='connected'||!secret('koa',s.access_token)||!secret('kor',s.refresh_token))fail('reconnect_required');
  if(s.expires_at>clock()+30)return s.access_token;
  // Persist uncertainty BEFORE token exchange. Never reuse an old rotating refresh
  // after an ambiguous result; a fresh owner consent preserves the member identity.
  tx.set(p,{...s,status:'renewal_pending'});
  try{s={...s,...tokens(await accountJson(fetcher,'token',{grant_type:'refresh_token',client_id:s.client_id,refresh_token:s.refresh_token,resource:ACCOUNT_RESOURCE})),status:'connected'};tx.set(p,s);return s.access_token;}
  catch(e){fail('reconnect_required');}
 });}
 async function logout(p){check(p);return store.transaction(async tx=>{
  const s=remember(tx.get(p));if(!s||!s.refresh_token&&!s.access_token){if(tx.selected()===p)tx.select(null);return {profile:p,state:'signed_out'};}
  tx.set(p,{...s,status:'logout_pending'});try{await revoke(s);}catch{fail('logout_pending');}
  tx.set(p,{version:1,client_id:s.client_id,status:'signed_out',...(s.identity?{identity:s.identity}:{})});if(tx.selected()===p)tx.select(null);return {profile:p,state:'signed_out',server_revoked:true};
 });}
 return {login,profiles,select,chosen,ready,logout,scrub};
}
