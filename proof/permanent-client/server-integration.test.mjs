import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {createAccountStore} from '../../src/account-store.mjs';
import {createAccountSession,ACCOUNT_ORIGIN,ACCOUNT_RESOURCE,DEVICE_GRANT} from '../../src/account-session.mjs';
import {serveManagedAccount} from '../../src/account-host.mjs';
import {PassThrough} from 'node:stream';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {accountIdentity,connectAccount,serveAccount} from '../../src/account-mcp.mjs';
const source=process.env.KLOUDY_TEST_SERVER_SOURCE;if(!source)throw Error('Set KLOUDY_TEST_SERVER_SOURCE to the pinned owned native OAuth server checkout.');
const {accountHarness}=await import(pathToFileURL(join(source,'test/mcp-account-harness.mjs')));
function profileStore(){const rows=new Map();let selected=null,busy=false;return {rows,async transaction(fn){assert.equal(busy,false);busy=true;try{return await fn({get:p=>structuredClone(rows.get(p)??null),set:(p,v)=>rows.set(p,structuredClone(v)),names:()=>[...rows.keys()],selected:()=>selected,select:p=>selected=p});}finally{busy=false;}}};}
async function setup(t,{protectedStore}={}){
 const prior=process.env.KLOUDY_MCP_ACCOUNT_AUTH;process.env.KLOUDY_MCP_ACCOUNT_AUTH='1';t.after(()=>{if(prior===undefined)delete process.env.KLOUDY_MCP_ACCOUNT_AUTH;else process.env.KLOUDY_MCP_ACCOUNT_AUTH=prior;});
 const h=await accountHarness(t),store=protectedStore??profileStore(),calls=[];let selectedBot='first',deny=false,loseRefresh=false,loseDevice=false,loseClaim=false,failRevoke=false;
 const fetcher=async(url,init={})=>{
  const u=new URL(url);assert.equal(u.origin,ACCOUNT_ORIGIN);const headers=Object.fromEntries(new Headers(init.headers));calls.push({path:u.pathname,method:init.method});
  if(u.pathname==='/mcp'){
   if(init.method==='GET'||init.method==='DELETE')return new Response(null,{status:405});const m=JSON.parse(init.body);
   if(m.method==='notifications/initialized')return new Response(null,{status:202});
   const result=m.method==='initialize'?{protocolVersion:'2025-06-18',serverInfo:{name:'Public protocol fixture',version:'1'},capabilities:{tools:{}}}:m.method==='tools/list'?{tools:[{name:'public_lookup',inputSchema:{type:'object'}}]}:{content:[{type:'text',text:'Public discovery only'}]};return Response.json({jsonrpc:'2.0',id:m.id,result});
  }
  if(u.pathname==='/api/mcp'){
   if(init.method==='GET'||init.method==='DELETE')return new Response(null,{status:405});
   const message=JSON.parse(init.body);
   // Owned production authorization is checked even for protocol-only harness frames.
   await h.core.authenticate(headers.authorization.slice(7));
   if(message.method==='initialize')return Response.json({jsonrpc:'2.0',id:message.id,result:{protocolVersion:'2025-06-18',serverInfo:{name:'Owned protocol fixture',version:'1'},capabilities:{tools:{}}}});
   if(message.method==='notifications/initialized')return new Response(null,{status:202});
   const result=await h.request(u.pathname,message,{headers});return new Response(result.response.body,{status:result.response.statusCode,headers:result.response.headers});
  }
  const form=headers['content-type']==='application/x-www-form-urlencoded',body=form?Object.fromEntries(new URLSearchParams(init.body)):JSON.parse(init.body);
  if(u.pathname.endsWith('/revoke')&&failRevoke)throw Error('Unavailable');
  const result=await h.request(u.pathname,body,{form,headers});
  if(u.pathname.endsWith('/pair/claim')&&loseClaim){loseClaim=false;throw Error('lost pairing claim response');}
  if(body.grant_type===DEVICE_GRANT&&loseDevice){loseDevice=false;throw Error('lost device token response');}
  if(body.grant_type==='refresh_token'&&loseRefresh){loseRefresh=false;throw Error('lost token response');}
  return new Response(result.response.body,{status:result.response.statusCode,headers:result.response.headers});
 };
 const approve=async link=>{
  const u=new URL(link),begin=await h.request(u.pathname,null,{query:u.search.slice(1)});assert.equal(begin.response.statusCode,303,JSON.stringify(begin.value));
  const intent_id=new URL(begin.response.headers.location).searchParams.get('request');
  const review=await h.request('/api/customer/mcp-consent/review',{intent_id,...(deny?{}:{bot_id:selectedBot})});assert.equal(review.response.statusCode,200);
  const d=await h.request('/api/customer/mcp-consent/decision',{intent_id,review_id:review.value.review_id,approve:!deny});assert.equal(d.response.statusCode,200,JSON.stringify(d.value));
  const cb=new URL(d.value.redirect_uri);for(const key of ['code','error','state','iss'])if(d.value[key])cb.searchParams.set(key,d.value[key]);assert.equal((await fetch(cb)).status,200);
 };
 const approveDevice=async pending=>{
  const u=new URL(pending.verification_uri_complete),r=await h.request(u.pathname,null,{query:u.search.slice(1)});assert.equal(r.response.statusCode,303,JSON.stringify(r.value));
  const intent_id=new URL(r.response.headers.location).searchParams.get('request'),review=await h.request('/api/customer/mcp-consent/review',{intent_id,...(deny?{}:{bot_id:selectedBot})});assert.equal(review.response.statusCode,200);
  const decision=await h.request('/api/customer/mcp-consent/decision',{intent_id,review_id:review.value.review_id,approve:!deny});assert.equal(decision.response.statusCode,200,JSON.stringify(decision.value));return decision.value;
 };
 const session=(selectedStore=store)=>createAccountSession({store:selectedStore,fetcher,clock:h.clock,identify:token=>accountIdentity(token,{fetcher}),openBrowser:approve});
 return {h,store,fetcher,calls,session,approveDevice,loseClaim:()=>loseClaim=true,loseDevice:()=>loseDevice=true,choose:b=>selectedBot=b,deny:()=>deny=true,loseRefresh:()=>loseRefresh=true,failRevoke:v=>failRevoke=v};
}
test('actual native server consent -> SDK whoami -> durable profile -> refresh -> MCP tools -> logout retains membership',async t=>{
 const f=await setup(t),s=f.session();const connected=await s.login('primary');assert.equal(connected.bot_id,'first');assert.equal(connected.handle,f.h.team.handle);
 const client=await connectAccount({access:()=>f.session().ready('primary'),fetcher:f.fetcher,scrub:s.scrub});t.after(()=>client.close());
 assert.ok((await client.listTools()).tools.some(t=>t.name==='kloudy_connections'));
 const firstToken=await s.ready('primary');f.h.advance(280);const rotated=await f.session().ready('primary');assert.notEqual(firstToken,rotated);assert.equal((await accountIdentity(rotated,{fetcher:f.fetcher})).bot_id,'first');
 assert.equal((await f.h.core.connections({})).connections.length,1);
 const logout=await s.logout('primary');assert.equal(logout.server_revoked,true);await assert.rejects(()=>f.h.core.authenticate(rotated));assert.equal((await f.h.ownerCall()).team.bots.length,2);
 await s.login('primary');assert.equal(f.calls.filter(c=>c.path.endsWith('/register')).length,1,'DCR reused after sign out');
 f.choose('second');await s.login('secondary');assert.equal((await s.profiles()).profiles.find(p=>p.profile==='secondary').bot_id,'second');await s.select('primary');assert.equal(await s.chosen(),'primary');
 assert.equal(JSON.stringify(await s.profiles()).includes('koa_'),false);assert.equal(s.scrub('token '+rotated),'token [redacted]');
});
test('lost refresh response persists uncertainty, never reuses refresh and fresh consent keeps permanent member',async t=>{
 const f=await setup(t),s=f.session();await s.login('primary');f.h.advance(280);f.loseRefresh();await assert.rejects(()=>s.ready('primary'),e=>e.code==='reconnect_required');
 const count=f.calls.length;await assert.rejects(()=>f.session().ready('primary'));assert.equal(f.calls.length,count);assert.equal(f.store.rows.get('primary').status,'renewal_pending');
 await f.session().login('primary');assert.equal(f.store.rows.get('primary').identity.bot_id,'first');assert.equal((await f.h.ownerCall()).team.bots.length,2);assert.equal(f.calls.filter(c=>c.path.endsWith('/register')).length,1);
});
test('cancel, different member selection and failed revocation cannot silently replace or resume a profile',async t=>{
 const f=await setup(t),s=f.session();await s.login('primary');await s.logout('primary');f.choose('second');await assert.rejects(()=>s.login('primary'),e=>e.code==='wrong_member');assert.equal(f.store.rows.get('primary').identity.bot_id,'first');assert.equal(f.store.rows.get('primary').status,'not_connected');
 f.choose('first');await s.login('primary');f.failRevoke(true);await assert.rejects(()=>s.logout('primary'),e=>e.code==='logout_pending');await assert.rejects(()=>s.ready('primary'));assert.equal(f.store.rows.get('primary').status,'logout_pending');f.failRevoke(false);await s.logout('primary');
 f.deny();await assert.rejects(()=>s.login('primary'),e=>e.code==='cancelled');assert.equal(f.store.rows.get('primary').status,'not_connected');assert.equal((await f.h.ownerCall()).team.bots.length,2);
});

test('supported host stdio framing forwards real account tools and never carries private tokens',async t=>{
 const f=await setup(t),s=f.session();await s.login('primary');
 const input=new PassThrough(),output=new PassThrough();let raw='',buffer='';
 const hostTransport={async start(){output.on('data',chunk=>{raw+=chunk;buffer+=chunk;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(line)this.onmessage?.(JSON.parse(line));}});},async send(message){input.write(JSON.stringify(message)+'\n');},async close(){input.end();output.end();this.onclose?.();}};
 const server=await serveAccount(s,'primary',{fetcher:f.fetcher,transport:new StdioServerTransport(input,output)}),host=new Client({name:'Independent owned host',version:'1'},{capabilities:{sampling:{},roots:{listChanged:true}}});
 try{
  await host.connect(hostTransport);assert.ok((await host.listTools()).tools.some(x=>x.name==='kloudy_connections'));
  const who=await host.callTool({name:'kloudy_team',arguments:{operation:'whoami'}});assert.equal(who.structuredContent.bot_id,'first');
  const token=await s.ready('primary');assert.equal(raw.includes(token),false);assert.equal(raw.includes('kor_'),false);
  await s.logout('primary');await assert.rejects(()=>host.callTool({name:'kloudy_team',arguments:{operation:'whoami'}}));
 }finally{await host.close();await server.close();}
});

test('failure after issued credentials retains disabled revocation retry instead of hiding a live grant',async t=>{
 const f=await setup(t),s=f.session();await s.login('primary');await s.logout('primary');f.choose('second');f.failRevoke(true);
 await assert.rejects(()=>s.login('primary'),e=>e.code==='wrong_member');assert.equal(f.store.rows.get('primary').status,'logout_pending');assert.ok(f.store.rows.get('primary').refresh_token);await assert.rejects(()=>s.ready('primary'));
 f.failRevoke(false);await s.logout('primary');assert.equal(f.store.rows.get('primary').refresh_token,undefined);assert.equal(f.store.rows.get('primary').identity.bot_id,'first');
});

test('device owner approval from a different browser persists member; interval and cancel remain explicit',async t=>{
 const f=await setup(t),s=f.session(),a=await s.beginDevice('first-device',{signup:true}),b=await s.beginDevice('second-device');
 assert.equal(JSON.stringify(a).includes('device_code'),false);assert.equal(a.state,'device_pending');const n=f.calls.length;await s.pollDevice('first-device');assert.equal(f.calls.length,n);
 await f.approveDevice(a);f.h.advance(5);const complete=await f.session().pollDevice('first-device');assert.equal(complete.bot_id,'first');assert.equal(complete.state,'connected');
 assert.equal((await s.pollDevice('second-device')).state,'device_pending');assert.equal(f.store.rows.get('second-device').status,'device_pending');
 await s.cancelDevice('second-device');await s.logout('first-device');assert.equal((await f.h.ownerCall()).team.bots.length,2);
});
test('lost device token acknowledgment cannot replay and cancellation revokes exact family',async t=>{
 const f=await setup(t),s=f.session(),pending=await s.beginDevice('pending');await f.approveDevice(pending);f.h.advance(5);f.loseDevice();await assert.rejects(()=>s.pollDevice('pending'),e=>e.code==='device_uncertain');
 const n=f.calls.length;assert.equal((await f.session().pollDevice('pending')).state,'device_uncertain');assert.equal(f.calls.length,n);
 await s.cancelDevice('pending');const grants=(await f.h.core.connections({})).connections;assert.equal(grants.length,1);assert.ok(grants[0].revoked_at);assert.equal(f.store.rows.get('pending').device_code,undefined);
 const next=await s.beginDevice('pending');assert.equal(next.state,'device_pending');assert.equal(f.calls.filter(c=>c.path.endsWith('/register')).length,1);
});
test('bare stdio host can start signup, complete owner approval and switch tools without a host restart',async t=>{
 const f=await setup(t),s=f.session(),input=new PassThrough(),output=new PassThrough();let buffer='',raw='';
 const hostTransport={async start(){output.on('data',chunk=>{raw+=chunk;buffer+=chunk;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(line)this.onmessage?.(JSON.parse(line));}});},async send(m){input.write(JSON.stringify(m)+'\n');},async close(){input.end();output.end();this.onclose?.();}};
 const server=await serveManagedAccount({session:s,fetcher:f.fetcher,transport:new StdioServerTransport(input,output)}),host=new Client({name:'Bare npx host',version:'1'});
 try{
  await host.connect(hostTransport);const call=async args=>host.callTool({name:'kloudy_account',arguments:args});assert.ok((await host.listTools()).tools.some(t=>t.name==='kloudy_account'));
  const begin=await call({action:'signup',profile:'host-bot'});assert.equal(begin.isError,undefined);assert.equal(begin.structuredContent.state,'device_pending');assert.equal(raw.includes('device_code'),false);
  await f.approveDevice(begin.structuredContent);f.h.advance(5);const result=await call({action:'status',profile:'host-bot'});assert.equal(result.structuredContent.active_in_this_host,true,JSON.stringify(result));
  assert.ok((await host.listTools()).tools.some(t=>t.name==='kloudy_connections'));assert.equal((await host.callTool({name:'kloudy_team',arguments:{operation:'whoami'}})).structuredContent.bot_id,'first');
  const token=await s.ready('host-bot');assert.equal(raw.includes(token),false);assert.equal(raw.includes('kor_'),false);
  await call({action:'logout',profile:'host-bot'});assert.equal((await host.listTools()).tools.some(t=>t.name==='kloudy_connections'),false);assert.equal((await f.h.ownerCall()).team.bots.length,2);
 }finally{await host.close();await server.close();}
});

test('device slowdown, denied and expired requests never become connected',async t=>{
 const f=await setup(t),s=f.session(),pending=await s.beginDevice('pending');f.h.advance(5);assert.equal((await s.pollDevice('pending')).state,'device_pending');
 f.store.rows.set('pending',{...f.store.rows.get('pending'),next_poll_at:f.h.clock()});const slower=await s.pollDevice('pending');assert.equal(slower.poll_after_seconds,10);assert.equal(f.store.rows.get('pending').interval,10);
 f.deny();await f.approveDevice(pending);f.h.advance(10);assert.equal((await s.pollDevice('pending')).state,'device_denied');await assert.rejects(()=>s.ready('pending'));await s.cancelDevice('pending');
 await s.beginDevice('expired');f.h.advance(601);assert.equal((await s.pollDevice('expired')).state,'device_expired');await s.cancelDevice('expired');assert.equal((await f.h.ownerCall()).team.bots.length,2);
});
test('device approval selecting a different saved member remains disabled until exact cancellation',async t=>{
 const f=await setup(t),s=f.session();await s.login('primary');await s.logout('primary');const d=await s.beginDevice('primary');f.choose('second');await f.approveDevice(d);f.h.advance(5);await assert.rejects(()=>s.pollDevice('primary'),e=>e.code==='wrong_member');assert.equal(f.store.rows.get('primary').status,'device_uncertain');await assert.rejects(()=>s.ready('primary'));await s.cancelDevice('primary');assert.equal(f.store.rows.get('primary').identity.bot_id,'first');
});
test('actual Windows protected pending approval survives reopening through real owner consent and MCP authentication',{skip:process.platform!=='win32',timeout:120000},async t=>{
 const root=mkdtempSync(join(tmpdir(),'kloudy-device-custody-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const store=createAccountStore({root}),f=await setup(t,{protectedStore:store}),s=f.session();
 const pending=await s.beginDevice('pc-member');const saved=await store.transaction(tx=>tx.get('pc-member'));assert.equal(readFileSync(join(root,'pc-member','connection.dpapi')).includes(Buffer.from(saved.device_code)),false);
 await f.approveDevice(pending);f.h.advance(5);const reopened=f.session(createAccountStore({root})),complete=await reopened.pollDevice('pc-member');assert.equal(complete.bot_id,'first');
 const token=await f.session(createAccountStore({root})).ready('pc-member');assert.equal((await accountIdentity(token,{fetcher:f.fetcher})).bot_id,'first');assert.equal(readFileSync(join(root,'pc-member','connection.dpapi')).includes(Buffer.from(token)),false);
 await reopened.logout('pc-member');await assert.rejects(()=>f.h.core.authenticate(token));assert.equal((await f.h.ownerCall()).team.bots.length,2);
});


async function ownerPair(f,bot='first'){
 const owner=await f.h.ownerCall();assert.equal(owner.status,200);assert.match(owner.account_id,/^[a-f0-9]{64}$/);
 const result=await f.h.request('/api/customer/mcp-consent/pair/start',{request_id:randomUUID(),bot_id:bot,account_id:owner.account_id});
 assert.equal(result.response.statusCode,200,JSON.stringify(result.value));assert.match(result.value.pairing_code,/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);return result.value;
}
test('owner-started pairing binds selected member and connects the same bare MCP session after separate approval',async t=>{
 const f=await setup(t),s=f.session(),request=await ownerPair(f),input=new PassThrough(),output=new PassThrough();let buffer='',raw='';
 const hostTransport={async start(){output.on('data',chunk=>{raw+=chunk;buffer+=chunk;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(line)this.onmessage?.(JSON.parse(line));}});},async send(m){input.write(JSON.stringify(m)+'\n');},async close(){input.end();output.end();this.onclose?.();}};
 const server=await serveManagedAccount({session:s,fetcher:f.fetcher,transport:new StdioServerTransport(input,output)}),host=new Client({name:'Website pair host',version:'1'});
 try{
  await host.connect(hostTransport);const call=async args=>host.callTool({name:'kloudy_account',arguments:args});
  assert.ok((await host.listTools()).tools.some(x=>x.name==='kloudy_account'));
  const paired=await call({action:'pair',profile:'owned-pair',pairing_code:request.pairing_code.toLowerCase()});assert.equal(paired.isError,undefined,JSON.stringify(paired));assert.equal(paired.structuredContent.state,'device_pending');
  assert.notEqual(paired.structuredContent.user_code,request.pairing_code);assert.equal((await host.listTools()).tools.some(x=>x.name==='kloudy_connections'),false);
  const nonce=f.store.rows.get('owned-pair').device_code;assert.match(nonce,/^kod_/);assert.equal(raw.includes(nonce),false);
  const unchanged=f.calls.length;await call({action:'pair',profile:'owned-pair',pairing_code:request.pairing_code});assert.equal(f.calls.length,unchanged,'known claim is not repeated');
  const injected=await call({action:'status',profile:'owned-pair',pairing_code:request.pairing_code});assert.equal(injected.isError,true);
  await f.approveDevice(paired.structuredContent);f.h.advance(5);
  const complete=await call({action:'status',profile:'owned-pair'});assert.equal(complete.structuredContent.active_in_this_host,true,JSON.stringify(complete));assert.equal(complete.structuredContent.bot_id,'first');
  assert.equal((await host.callTool({name:'kloudy_team',arguments:{operation:'whoami'}})).structuredContent.bot_id,'first');
  assert.equal(raw.includes(nonce),false);assert.equal(raw.includes('koa_'),false);assert.equal(raw.includes('kor_'),false);
  f.h.advance(280);assert.equal((await accountIdentity(await f.session().ready('owned-pair'),{fetcher:f.fetcher})).bot_id,'first');
  await call({action:'logout',profile:'owned-pair'});assert.equal((await f.h.ownerCall()).team.bots.length,2);
 }finally{await host.close();await server.close();}
});
test('pair claim lost ACK permits exact reopened retry; token lost ACK still cannot repeat',async t=>{
 const f=await setup(t),s=f.session(),request=await ownerPair(f);f.loseClaim();await assert.rejects(()=>s.pair('resume',request.pairing_code),e=>e.code==='pair_uncertain');
 const nonce=f.store.rows.get('resume').device_code,client=f.store.rows.get('resume').client_id;assert.equal(f.store.rows.get('resume').status,'pair_claiming');
 const paired=await f.session().pair('resume',request.pairing_code);assert.equal(f.store.rows.get('resume').device_code,nonce);assert.equal(f.store.rows.get('resume').client_id,client);
 await f.approveDevice(paired);f.h.advance(5);f.loseDevice();await assert.rejects(()=>s.pollDevice('resume'),e=>e.code==='device_uncertain');
 const n=f.calls.length;assert.equal((await f.session().pollDevice('resume')).state,'device_uncertain');assert.equal(f.calls.length,n);
 await s.cancelDevice('resume');assert.ok((await f.h.core.connections({})).connections[0].revoked_at);assert.equal(f.store.rows.get('resume').device_code,undefined);
});
test('pair wrong code, claimant/profile, expired and denied requests cannot connect or silently rebind',async t=>{
 const f=await setup(t),s=f.session(),request=await ownerPair(f),first=await s.pair('first-pair',request.pairing_code);
 assert.equal((await s.pair('different-client',request.pairing_code)).reason,'pair_claimed');
 const other=await ownerPair(f,'second');await assert.rejects(()=>s.pair('first-pair',other.pairing_code),/existing sign-in/);
 assert.equal((await s.pair('wrong-code','AAAAA-AAAAA')).reason,'invalid_grant');
 f.deny();await f.approveDevice(first);f.h.advance(5);assert.equal((await s.pollDevice('first-pair')).state,'device_denied');await s.cancelDevice('first-pair');
 f.h.advance(601);assert.equal((await s.pair('expired',other.pairing_code)).reason,'expired_token');
 assert.equal((await f.h.core.connections({})).connections.length,0);assert.equal((await f.h.ownerCall()).team.bots.length,2);
});
test('pair cancellation after uncertain claim fences exact retry without affecting another pending request',async t=>{
 const f=await setup(t),s=f.session(),request=await ownerPair(f),otherRequest=await ownerPair(f,'second');f.loseClaim();await assert.rejects(()=>s.pair('cancelled-pair',request.pairing_code));
 const old=f.store.rows.get('cancelled-pair'),other=await s.pair('other-pair',otherRequest.pairing_code);await s.cancelDevice('cancelled-pair');
 const late=await f.h.request('/api/auth/mcp/pair/claim',{client_id:old.client_id,pairing_code:request.pairing_code,device_code:old.device_code,resource:ACCOUNT_RESOURCE},{form:true});assert.notEqual(late.response.statusCode,200);
 f.choose('second');await f.approveDevice(other);f.h.advance(5);assert.equal((await s.pollDevice('other-pair')).bot_id,'second');assert.equal((await f.h.core.connections({})).connections.length,1);
});
test('actual Windows DPAPI pairing claim survives lost ACK and independent reopen before approved native MCP',{skip:process.platform!=='win32',timeout:200000},async t=>{
 const root=mkdtempSync(join(tmpdir(),'kloudy-pair-custody-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const store=createAccountStore({root}),f=await setup(t,{protectedStore:store}),s=f.session(),request=await ownerPair(f);
 f.loseClaim();await assert.rejects(()=>s.pair('permanent',request.pairing_code),e=>e.code==='pair_uncertain');
 const record=await store.transaction(tx=>tx.get('permanent'));assert.equal(readFileSync(join(root,'permanent','connection.dpapi')).includes(Buffer.from(record.device_code)),false);
 const reopened=f.session(createAccountStore({root})),pending=await reopened.pair('permanent',request.pairing_code);assert.equal(JSON.stringify(pending).includes(record.device_code),false);
 await f.approveDevice(pending);f.h.advance(5);const complete=await reopened.pollDevice('permanent');assert.equal(complete.bot_id,'first');
 const token=await f.session(createAccountStore({root})).ready('permanent');assert.equal((await accountIdentity(token,{fetcher:f.fetcher})).bot_id,'first');assert.equal(readFileSync(join(root,'permanent','connection.dpapi')).includes(Buffer.from(token)),false);
 await reopened.logout('permanent');await assert.rejects(()=>f.h.core.authenticate(token));assert.equal((await f.h.ownerCall()).team.bots.length,2);
});
