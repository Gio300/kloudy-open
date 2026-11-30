import {createServer} from 'node:http';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {validProfile} from './account-store.mjs';
export const ACCOUNT_ORIGIN='https://kloudy.ai',ACCOUNT_RESOURCE=ACCOUNT_ORIGIN+'/api/mcp',DEVICE_RESOURCE=ACCOUNT_ORIGIN+'/api/account/device',CALLBACK_BASE='http://127.0.0.1/oauth/callback';
const api=ACCOUNT_ORIGIN+'/api/auth/mcp/',scope='kloudy:connect';
export const DEVICE_GRANT='urn:ietf:params:oauth:grant-type:device_code';
const secret=(prefix,x)=>typeof x==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9_-]{43}$').test(x);
const fresh=()=>randomBytes(32).toString('base64url');
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
export function pairingCode(value){
 if(typeof value!=='string'||value.trim()!==value||!/^([A-HJ-NP-Za-hj-np-z2-9]{5})-?([A-HJ-NP-Za-hj-np-z2-9]{5})$/.test(value))throw Error('Use the short pairing code from your signed-in Kloudy account.');
 const code=value.toUpperCase().replace('-','');return code.slice(0,5)+'-'+code.slice(5);
}
export class AccountError extends Error{constructor(code){super(({reauthentication_required:'Confirm your sign-in again to renew this same trusted device. Run device renew with this saved profile.',pair_uncertain:'Pairing was not confirmed. Retry pair with the same profile and code, or cancel this request. This host is not connected.',device_uncertain:'Sign-in outcome is unconfirmed. Cancel this request, then sign in again; no token poll was retried.',reconnect_required:'Sign in again to renew this saved connection.',cancelled:'Sign-in was cancelled. Nothing was connected.',timeout:'Sign-in timed out. Run login again.',profile_changed:'This profile changed. Review it before signing in again.',wrong_member:'Choose the same saved member for this profile, or use a new profile name.',logout_pending:'Sign-out is saved locally but server revocation is not confirmed. Run logout again.'})[code]??'Kloudy account connection could not be confirmed. No operation was retried.');this.code=code;}}
const fail=code=>{throw new AccountError(code);};
export async function accountJson(fetcher,path,input,{allowErrors=[],allowConflictErrors=[]}={}){
 const form=path!=='register';let response;
 try{response=await fetcher(api+path,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'content-type':form?'application/x-www-form-urlencoded':'application/json',accept:'application/json'},body:form?new URLSearchParams(input).toString():JSON.stringify(input)});}catch{fail('network');}
 if(!response.body||!response.headers.get('content-type')?.includes('application/json'))fail('response');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)fail('response');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 let value;try{value=JSON.parse(Buffer.concat(chunks).toString());}catch{fail('response');}
 if(response.status===400&&allowErrors.includes(value?.error)||response.status===409&&allowConflictErrors.includes(value?.error))return {error:value.error};
 if(response.status===401&&value?.error==='reauthentication_required')fail('reauthentication_required');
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
export function createAccountSession({store,fetcher=fetch,clock=()=>Math.floor(Date.now()/1000),identify,openBrowser,onLink=()=>{},callback=loopbackReturn,kind='bot',deviceLabel}={}){
 if(!['bot','owner_device'].includes(kind))throw Error('Unknown account connection kind.');
 const ownerDevice=kind==='owner_device',resource=ownerDevice?DEVICE_RESOURCE:ACCOUNT_RESOURCE,activeScope=ownerDevice?'kloudy:device':scope;
 if(deviceLabel!==undefined&&(!ownerDevice||typeof deviceLabel!=='string'||!deviceLabel.trim()||deviceLabel.length>100||/[\x00-\x1f\x7f]/.test(deviceLabel)))throw Error('Use a device name of 1–100 ordinary characters.');
 const checkKind=s=>{if(s&&(s.kind??'bot')!==kind)throw Error(ownerDevice?'This is a bot profile. Use a separate device profile.':'This is a trusted device profile. Use device commands, not the bot MCP connection.');};
 const registration=()=>ownerDevice?{client_name:'BotBar device',application_type:'native',scope:activeScope,redirect_uris:[],token_endpoint_auth_method:'none',grant_types:[DEVICE_GRANT,'refresh_token'],response_types:[]}:{client_name:'Kloudy CLI',application_type:'native',redirect_uris:[CALLBACK_BASE],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token',DEVICE_GRANT],response_types:['code']};
 const checkedIdentity=identity=>{
  if(!plain(identity)||!/^[a-f0-9]{32}$/.test(identity.team_id??'')||!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(identity.handle??''))fail('response');
  if(ownerDevice){if(identity.kind!=='owner_device'||identity.trusted!==true||!/^[a-f0-9]{64}$/.test(identity.account_id??'')||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(identity.device_id??'')||typeof identity.label!=='string')fail('response');return {kind:'owner_device',account_id:identity.account_id,team_id:identity.team_id,handle:identity.handle,device_id:identity.device_id,label:identity.label,trusted:true};}
  if(!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(identity.bot_id??''))fail('response');return {team_id:identity.team_id,bot_id:identity.bot_id,handle:identity.handle};
 };
 const seen=new Set();
 const remember=s=>{for(const k of ['access_token','refresh_token'])if(s?.[k])seen.add(s[k]);return s;};
 const scrub=x=>typeof x==='string'?[...seen].reduce((s,k)=>s.replaceAll(k,'[redacted]'),x):Array.isArray(x)?x.map(scrub):plain(x)?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,scrub(v)])):x;
 const check=p=>{if(!validProfile(p))throw Error('Use a lowercase profile name (up to 32 letters, numbers, - or _).');};
 const summary=(p,s,selected)=>({profile:p,kind:s?.kind??'bot',selected:p===selected,state:s?.status??'not_connected',...(s?.identity??{}),...(s?.reauthentication?{reauthentication:true}:{}),...(s?.expires_at?{expires_at:s.expires_at}:{})});
 function tokens(v){if(!plain(v)||!secret('koa',v.access_token)||!secret('kor',v.refresh_token)||v.token_type!=='Bearer'||v.scope!==activeScope||!Number.isInteger(v.expires_in)||v.expires_in<1||v.expires_in>300)fail('response');return remember({access_token:v.access_token,refresh_token:v.refresh_token,expires_at:clock()+v.expires_in});}
 const revoke=s=>accountJson(fetcher,'revoke',{client_id:s.client_id,token:s.refresh_token??s.access_token,token_type_hint:s.refresh_token?'refresh_token':'access_token',...(ownerDevice?{resource}:{})});
 async function profiles(){return store.transaction(async tx=>{const selected=tx.selected();return {profiles:tx.names().map(p=>summary(p,tx.get(p),selected))};});}
 async function select(p){check(p);return store.transaction(async tx=>{const s=tx.get(p);checkKind(s);if(!s||s.status!=='connected')fail('reconnect_required');if(!ownerDevice)tx.select(p);return summary(p,s,p);});}
 async function chosen(p){if(p){check(p);return p;}const selected=await store.transaction(async tx=>{if(!ownerDevice)return tx.selected();const owners=tx.names().filter(name=>tx.get(name)?.kind==='owner_device');if(owners.length>1)throw Error('Choose which trusted device profile to use with --profile NAME.');return owners[0]??null;});if(!selected)throw Error(ownerDevice?'Sign in first: npx kloudy@latest device login --profile my-pc':'Sign in first: npx kloudy@latest connect --profile my-bot --code YOUR-CODE');return selected;}
 async function login(p){
  check(p);if(ownerDevice)throw Error('Use device login for the trusted-device approval flow.');const attempt=randomUUID();
  let saved=await store.transaction(async tx=>{const old=tx.get(p);checkKind(old);if(old?.status==='connected')throw Error('This profile is already connected. Use another profile or sign out first.');if(old?.status==='logout_pending')fail('logout_pending');if(old?.device_code)throw Error('Finish or cancel the pending device sign-in first.');return old;});
  if(saved?.refresh_token||saved?.access_token)await revoke(saved);
  const priorSaved=saved;let clientId=saved?.client_id;
  if(!clientId){const c=await accountJson(fetcher,'register',{client_name:'Kloudy CLI',application_type:'native',redirect_uris:[CALLBACK_BASE],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token',DEVICE_GRANT],response_types:['code']});if(typeof c.client_id!=='string'||!/^[a-f0-9-]{36}$/.test(c.client_id))fail('response');clientId=c.client_id;saved={...saved,client_device:true};}
  await store.transaction(async tx=>{if(JSON.stringify(tx.get(p))!==JSON.stringify(priorSaved))fail('profile_changed');tx.set(p,{...saved,version:1,client_id:clientId,status:'signing_in',attempt});});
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
   const next={version:1,client_id:clientId,client_device:saved?.client_device===true,...issued,status:'connected',identity:{team_id:identity.team_id,bot_id:identity.bot_id,handle:identity.handle}};
   return await store.transaction(async tx=>{if(tx.get(p)?.attempt!==attempt)fail('profile_changed');tx.set(p,next);tx.select(p);return summary(p,next,p);});
  }catch(e){
   let cleanupPending=false;if(issued)try{await revoke(issued);}catch{cleanupPending=true;}
   await store.transaction(async tx=>{const current=tx.get(p);if(current?.attempt===attempt)tx.set(p,{version:1,client_id:clientId,client_device:saved?.client_device===true,...(saved?.identity?{identity:saved.identity}:{}),...(cleanupPending?issued:{}),status:cleanupPending?'logout_pending':'not_connected'});});throw e;
  }finally{listener.close();}
 }

 const deviceView=(p,s)=>({profile:p,state:s.status,verification_uri:api+'device/verify',verification_uri_complete:s.verification_uri_complete,user_code:s.user_code,expires_at:s.device_expires_at,poll_after_seconds:Math.max(0,(s.next_poll_at??clock())-clock()),...(s.reauthentication?{reauthentication:true}:{}),...(s.identity??{})});
 const retained=s=>({version:1,...(ownerDevice?{kind:'owner_device'}:{}),client_id:s.client_id,client_device:s.client_device===true,...(s.identity?{identity:s.identity}:{})});
 const reauthRetained=s=>({...retained(s),access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at,...(s.previous_device_code?{previous_device_code:s.previous_device_code}:{})});
 async function markReauthentication(p,token){check(p);return store.transaction(async tx=>{
  const s=tx.get(p);checkKind(s);if(!ownerDevice||s?.status!=='connected'||s.access_token!==token)fail('profile_changed');
  tx.set(p,{...s,status:'reauthentication_required'});return summary(p,{...s,status:'reauthentication_required'},tx.selected());
 });}
 async function beginReauthentication(p,{expectedDeviceId}={}){check(p);return store.transaction(async tx=>{
  let s=remember(tx.get(p));checkKind(s);
  if(!ownerDevice||!s?.identity?.device_id||!secret('kor',s.refresh_token)||expectedDeviceId!==undefined&&s.identity.device_id!==expectedDeviceId)fail('profile_changed');
  if(s.reauthentication&&s.status==='device_pending')return deviceView(p,s);
  if(!['connected','reauthentication_required','reauthentication_uncertain'].includes(s.status)||s.device_code)fail('reconnect_required');
  if(s.status==='reauthentication_uncertain'&&!s.previous_device_code)fail('reconnect_required');
  const d=await accountJson(fetcher,'device',{client_id:s.client_id,resource,scope:activeScope,refresh_token:s.refresh_token,...(s.previous_device_code?{previous_device_code:s.previous_device_code}:{})});
  if(!plain(d)||d.reauthentication!==true||d.device_id!==s.identity.device_id||typeof d.device_code!=='string'||!/^[A-Za-z0-9_-]{32,512}$/.test(d.device_code)||typeof d.user_code!=='string'||!/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(d.user_code)||d.verification_uri!==api+'device/verify'||d.verification_uri_complete!==api+'device/verify?'+new URLSearchParams({user_code:d.user_code})||d.interval!==5||!Number.isInteger(d.expires_in)||d.expires_in<1||d.expires_in>300)fail('response');
  seen.add(d.device_code);s={...reauthRetained(s),reauthentication:true,status:'device_pending',attempt:randomUUID(),device_code:d.device_code,user_code:d.user_code,verification_uri_complete:d.verification_uri_complete,device_expires_at:clock()+d.expires_in,interval:d.interval,next_poll_at:clock()+d.interval};tx.set(p,s);return deviceView(p,s);
 });}
 async function beginDevice(p,{signup=false}={}){check(p);return store.transaction(async tx=>{
  let s=tx.get(p);checkKind(s);s??={};
  if(ownerDevice&&s.identity&&s.refresh_token)throw Error('Renew this saved device or sign out explicitly before starting another sign-in.');
  if(s.status==='connected')throw Error('This profile is already connected. Use it or sign out before reconnecting.');
  if(s.status==='logout_pending'||s.status==='device_cancel_pending')fail('logout_pending');
  if(s.status==='device_pending')return deviceView(p,s);
  if(s.device_code)throw Error('Cancel the unconfirmed device sign-in before starting another.');
  if(s.status==='signing_in')throw Error('Finish or cancel the existing browser sign-in first.');
  if(s.refresh_token||s.access_token)await revoke(s);
  if(!s.client_id||!s.client_device){const c=await accountJson(fetcher,'register',registration());if(typeof c.client_id!=='string'||!/^[a-f0-9-]{36}$/.test(c.client_id))fail('response');s={...retained(s),client_id:c.client_id,client_device:true,status:'not_connected'};tx.set(p,s);}
  const d=await accountJson(fetcher,'device',{client_id:s.client_id,resource,scope:activeScope,...(ownerDevice&&deviceLabel?{device_label:deviceLabel.trim()}:{})});
  if(!plain(d)||typeof d.device_code!=='string'||!/^[A-Za-z0-9_-]{32,512}$/.test(d.device_code)||typeof d.user_code!=='string'||!/^[A-Z0-9-]{6,16}$/.test(d.user_code)||d.verification_uri!==api+'device/verify'||d.verification_uri_complete!==api+'device/verify?'+new URLSearchParams({user_code:d.user_code})||!Number.isInteger(d.interval)||d.interval<5||d.interval>60||!Number.isInteger(d.expires_in)||d.expires_in<1||d.expires_in>600)fail('response');
  seen.add(d.device_code);s={...retained(s),status:'device_pending',attempt:randomUUID(),device_code:d.device_code,user_code:d.user_code,verification_uri_complete:d.verification_uri_complete,device_expires_at:clock()+d.expires_in,interval:d.interval,next_poll_at:clock()+d.interval,purpose:signup?'signup':'login'};tx.set(p,s);return deviceView(p,s);
 });}
 async function pair(p,code){check(p);if(ownerDevice)throw Error('Bot pairing codes cannot approve a trusted owner device. Use device login.');code=pairingCode(code);return store.transaction(async tx=>{
  let s=tx.get(p);checkKind(s);s??={};
  if(s.status==='connected')throw Error('This profile is already connected. Use it or sign out before pairing.');
  if(s.status==='logout_pending'||s.status==='device_cancel_pending')fail('logout_pending');
  if(s.device_code){
   if(s.pairing_code!==code)throw Error('Finish or cancel this profile\'s existing sign-in before using another pairing code.');
   if(s.status==='device_pending')return deviceView(p,s);
   if(s.status!=='pair_claiming')throw Error('Cancel this finished or uncertain approval before pairing again.');
  }else{
   if(s.status==='signing_in')throw Error('Finish or cancel the existing browser sign-in first.');
   if(s.refresh_token||s.access_token)await revoke(s);
   if(!s.client_id||!s.client_device){const c=await accountJson(fetcher,'register',{client_name:'Kloudy CLI',application_type:'native',redirect_uris:[CALLBACK_BASE],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token',DEVICE_GRANT],response_types:['code']});if(typeof c.client_id!=='string'||!/^[a-f0-9-]{36}$/.test(c.client_id))fail('response');s={...retained(s),client_id:c.client_id,client_device:true};}
   s={...retained(s),status:'pair_claiming',attempt:randomUUID(),pairing_code:code,device_code:'kod_'+fresh()};
   // This client-generated nonce is durable BEFORE claim. Only this exact claim
   // may be retried after lost ACK; token polling keeps its once-only journal.
   tx.set(p,s);
  }
  seen.add(s.device_code);
  try{
   const d=await accountJson(fetcher,'pair/claim',{client_id:s.client_id,pairing_code:code,device_code:s.device_code,resource:ACCOUNT_RESOURCE},{allowErrors:['expired_token','access_denied','invalid_grant'],allowConflictErrors:['pair_claimed']});
   if(d.error){tx.set(p,{...s,status:'pair_rejected'});return {profile:p,state:'pair_rejected',reason:d.error,instructions:'Cancel this request, then check the code in your Kloudy account before pairing again.'};}
   if(!plain(d)||d.device_code!==s.device_code||typeof d.user_code!=='string'||!/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(d.user_code)||d.verification_uri!==api+'device/verify'||d.verification_uri_complete!==api+'device/verify?'+new URLSearchParams({user_code:d.user_code})||!/^[a-f0-9-]{36}$/.test(d.pairing_id??'')||d.interval!==5||!Number.isInteger(d.expires_in)||d.expires_in<1||d.expires_in>600)fail('response');
   s={...s,status:'device_pending',pairing_id:d.pairing_id,user_code:d.user_code,verification_uri_complete:d.verification_uri_complete,device_expires_at:clock()+d.expires_in,interval:d.interval,next_poll_at:clock()+d.interval,purpose:'pair'};tx.set(p,s);return {...deviceView(p,s),instructions:'Compare this matching code in your signed-in Kloudy account and approve the exact client. Then check status after the indicated interval.'};
  }catch{throw new AccountError('pair_uncertain');}
 });}
 async function pollDevice(p){check(p);return store.transaction(async tx=>{
  let s=tx.get(p);checkKind(s);if(!s)fail('reconnect_required');if(s.status==='connected')return summary(p,s,tx.selected());
  if(s.reauthentication&&s.status==='device_confirming')return confirmReauthentication(p,s,tx);
  if(s.status!=='device_pending')return {profile:p,state:s.status,instructions:'Cancel this unfinished sign-in before starting another.'};
  if(clock()>=s.device_expires_at){tx.set(p,{...s,status:'device_expired'});return {profile:p,state:'device_expired',instructions:'Cancel this expired request, then sign in again.'};}
  if(clock()<s.next_poll_at)return deviceView(p,s);
  seen.add(s.device_code);tx.set(p,{...s,status:'device_polling'});
  let issued;
  try{
   const r=await accountJson(fetcher,'token',{grant_type:DEVICE_GRANT,client_id:s.client_id,device_code:s.device_code,resource},{allowErrors:['authorization_pending','slow_down','access_denied','expired_token','invalid_grant']});
   if(r.error){
    if(['authorization_pending','slow_down'].includes(r.error)){const interval=s.interval+(r.error==='slow_down'?5:0);s={...s,status:'device_pending',interval,next_poll_at:clock()+interval};tx.set(p,s);return deviceView(p,s);}
    tx.set(p,{...s,status:r.error==='access_denied'?'device_denied':'device_expired'});return {profile:p,state:r.error==='access_denied'?'device_denied':'device_expired',instructions:'Cancel this request before signing in again.'};
   }
   issued={client_id:s.client_id,...tokens(r)};
   if(s.reauthentication){s={...s,status:'device_confirming',pending_tokens:issued};tx.set(p,s);return await confirmReauthentication(p,s,tx);}
   const identity=checkedIdentity(await identify(issued.access_token));
   if(s.identity&&(s.identity.team_id!==identity.team_id||(ownerDevice?s.identity.account_id!==identity.account_id:s.identity.bot_id!==identity.bot_id)))fail('wrong_member');
   const next={...retained(s),...issued,status:'connected',identity};tx.set(p,next);if(!ownerDevice)tx.select(p);return summary(p,next,p);
  }catch(e){if(s.status!=='device_confirming')tx.set(p,{...s,status:'device_uncertain'});throw new AccountError(e?.code==='wrong_member'?'wrong_member':'device_uncertain');}
 });}
 async function confirmReauthentication(p,s,tx){
  const identity=checkedIdentity(await identify(s.pending_tokens.access_token));
  if(identity.device_id!==s.identity.device_id||identity.account_id!==s.identity.account_id||identity.team_id!==s.identity.team_id){tx.set(p,{...s,status:'device_uncertain'});fail('wrong_member');}
  const next={...retained(s),...s.pending_tokens,status:'connected',identity};tx.set(p,next);return summary(p,next,tx.selected());
 }
 async function cancelWithin(p,s,tx){checkKind(s);if(!s)return {profile:p,state:'not_connected'};
  if(!s.device_code){if(s.status==='signing_in')tx.set(p,{...retained(s),status:'not_connected'});else if(s.access_token||s.refresh_token)throw Error('Use logout to revoke this saved connection.');return {profile:p,state:'not_connected'};}
  tx.set(p,{...s,status:'device_cancel_pending'});try{await accountJson(fetcher,'device/cancel',{client_id:s.client_id,device_code:s.device_code,resource});}catch{fail('logout_pending');}
  if(s.reauthentication){const uncertain=['device_polling','device_uncertain','device_confirming','device_cancel_pending'].includes(s.status);const next={...reauthRetained(s),status:uncertain||s.previous_device_code?'reauthentication_uncertain':'reauthentication_required',...(uncertain?{previous_device_code:s.device_code}:{})};tx.set(p,next);return {...summary(p,next,tx.selected()),request_cancelled:true};}
  tx.set(p,{...retained(s),status:'not_connected'});if(tx.selected()===p)tx.select(null);return {profile:p,state:'cancelled',server_revoked:true};
 }
 async function cancelDevice(p){check(p);return store.transaction(tx=>cancelWithin(p,tx.get(p),tx));}
 async function ready(p,{expectedDeviceId}={}){check(p);if(expectedDeviceId!==undefined&&(!ownerDevice||typeof expectedDeviceId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(expectedDeviceId)))throw Error('Use the exact reviewed trusted device.');return store.transaction(async tx=>{
  let s=tx.get(p);checkKind(s);if(expectedDeviceId!==undefined&&s?.identity?.device_id!==expectedDeviceId)throw Error('The displayed device changed. Refresh before acting.');s=remember(s);if(s?.status==='reauthentication_required')fail('reauthentication_required');if(!s||s.status!=='connected'||!secret('koa',s.access_token)||!secret('kor',s.refresh_token))fail('reconnect_required');
  if(s.expires_at>clock()+30)return s.access_token;
  // Persist uncertainty BEFORE token exchange. Never reuse an old rotating refresh
  // after an ambiguous result; a fresh owner consent preserves the member identity.
  tx.set(p,{...s,status:'renewal_pending'});
  try{s={...s,...tokens(await accountJson(fetcher,'token',{grant_type:'refresh_token',client_id:s.client_id,refresh_token:s.refresh_token,resource})),status:'connected'};tx.set(p,s);return s.access_token;}
  catch(e){if(ownerDevice&&e?.code==='reauthentication_required'){tx.set(p,{...s,status:'reauthentication_required'});throw e;}fail('reconnect_required');}
 });}
 async function logout(p,{expectedDeviceId}={}){check(p);if(expectedDeviceId!==undefined&&(!ownerDevice||typeof expectedDeviceId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(expectedDeviceId)))throw Error('Use the exact reviewed trusted device.');return store.transaction(async tx=>{
  let s=tx.get(p);checkKind(s);
  if(expectedDeviceId!==undefined&&(s?.identity?.device_id!==expectedDeviceId||s.device_code&&!s.reauthentication||!['connected','renewal_pending','logout_pending','signed_out','reauthentication_required','reauthentication_uncertain',...(s.reauthentication?['device_pending','device_polling','device_uncertain','device_confirming','device_cancel_pending','device_denied','device_expired']:[])].includes(s.status)))throw Error('The displayed device changed. Refresh before signing out.');
  s=remember(s);if(s?.device_code&&!s.reauthentication)return cancelWithin(p,s,tx);if(!s||!s.refresh_token&&!s.access_token){if(tx.selected()===p)tx.select(null);return {profile:p,state:'signed_out'};}
  tx.set(p,{...s,status:'logout_pending'});try{await revoke(s);}catch{fail('logout_pending');}
  tx.set(p,{...retained(s),status:'signed_out'});if(tx.selected()===p)tx.select(null);return {profile:p,state:'signed_out',server_revoked:true};
 });}
 return {login,beginDevice,beginReauthentication,markReauthentication,pair,pollDevice,cancelDevice,profiles,select,chosen,ready,logout,scrub};
}
