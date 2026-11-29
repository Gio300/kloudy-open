import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountSession,DEVICE_RESOURCE,DEVICE_GRANT} from '../src/account-session.mjs';
import {createDeviceSession,ownerDeviceCall,deviceAccountRoot} from '../src/device-account.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {waitForAccountApproval} from '../src/account-wait.mjs';
import {teamCommand,parseTeamArgs} from '../src/team-cli.mjs';
import {accountCommand} from '../src/account-cli.mjs';

function memory(){const values=new Map();let selected='existing-bot';return {values,selected:()=>selected,transaction:async fn=>fn({get:p=>values.get(p),set:(p,s)=>values.set(p,structuredClone(s)),selected:()=>selected,select:p=>{selected=p;},names:()=>[...values.keys()]})};}
const identity={ok:true,kind:'owner_device',account_id:'a'.repeat(64),team_id:'a'.repeat(32),handle:'tensorverse',device_id:'12345678-1234-1234-1234-123456789abc',label:'My PC',trusted:true};
const tokens=n=>({token_type:'Bearer',scope:'kloudy:device',expires_in:300,access_token:'koa_'+String(n).repeat(43),refresh_token:'kor_'+String(n).repeat(43)});

test('owner profiles have a distinct protected namespace inaccessible to legacy bot defaults',async()=>{
 const base=join(tmpdir(),'kloudy-owner-root');assert.equal(deviceAccountRoot(base),join(base,'Kloudy','DeviceAccounts'));assert.notEqual(deviceAccountRoot(base),join(base,'Kloudy','McpAccounts'));assert.throws(()=>deviceAccountRoot('relative'));assert.throws(()=>deviceAccountRoot(''));
 const profiles={profiles:[{profile:'my-pc',kind:'owner_device',state:'connected'}]};const output=[];
 const value=await teamCommand(['device','profiles'],{session:{profiles:async()=>profiles,scrub:x=>x,chosen:()=>{throw Error('No implicit selection needed');}},output:x=>output.push(x)});assert.deepEqual(value,profiles);assert.equal(output.length,1);
});

test('owner approval and renewal use isolated resource, persist identity, keep selected bot, and fence stale native actions',async()=>{
 let now=1000;const store=memory(),requests=[];
 const fetcher=async(url,o)=>{
  const u=new URL(url),body=o.headers['content-type']==='application/json'?JSON.parse(o.body):Object.fromEntries(new URLSearchParams(o.body));requests.push({path:u.pathname,body});
  if(u.pathname.endsWith('/register'))return Response.json({client_id:'abcdefab-1234-1234-1234-123456789abc'});
  if(u.pathname==='/api/auth/mcp/device')return Response.json({device_code:'kod_'+'a'.repeat(43),user_code:'ABCDE-FGHJK',verification_uri:'https://kloudy.ai/api/auth/mcp/device/verify',verification_uri_complete:'https://kloudy.ai/api/auth/mcp/device/verify?user_code=ABCDE-FGHJK',interval:5,expires_in:300});
  if(u.pathname.endsWith('/token')){assert.equal(body.resource,DEVICE_RESOURCE);return Response.json(tokens(body.grant_type===DEVICE_GRANT?1:2));}
  if(u.pathname==='/api/account/device'){assert.equal(body.operation,'whoami');return Response.json(identity);}
  if(u.pathname.endsWith('/revoke'))return Response.json({});
  throw Error('Unexpected resource '+u.pathname);
 };
 const s=createDeviceSession({store,fetcher,clock:()=>now,deviceLabel:'My PC'});
 const pending=await s.beginDevice('my-pc');assert.equal(pending.state,'device_pending');assert.equal(pending.expires_at,1300);
 assert.deepEqual(requests[0].body,{client_name:'BotBar device',application_type:'native',scope:'kloudy:device',redirect_uris:[],token_endpoint_auth_method:'none',grant_types:[DEVICE_GRANT,'refresh_token'],response_types:[]});
 assert.equal(requests[1].body.device_label,'My PC');assert.equal(requests[1].body.resource,DEVICE_RESOURCE);
 now+=5;assert.equal((await s.pollDevice('my-pc')).state,'connected');assert.equal(store.selected(),'existing-bot');assert.equal(store.values.get('my-pc').identity.device_id,identity.device_id);
 const before=requests.length;await assert.rejects(()=>s.ready('my-pc',{expectedDeviceId:'ffffffff-1234-1234-1234-123456789abc'}),/changed/);await assert.rejects(()=>s.logout('my-pc',{expectedDeviceId:'ffffffff-1234-1234-1234-123456789abc'}),/changed/);assert.equal(requests.length,before);
 now+=300;await s.ready('my-pc',{expectedDeviceId:identity.device_id});assert.equal(store.values.get('my-pc').identity.device_id,identity.device_id);assert.equal(store.selected(),'existing-bot');
 const bot=createAccountSession({store,fetcher});await assert.rejects(()=>bot.ready('my-pc'),/trusted device/);await assert.rejects(()=>s.pair('new','ABCDE-23456'),/cannot approve/);
 await s.logout('my-pc',{expectedDeviceId:identity.device_id});assert.equal(requests.at(-1).body.resource,DEVICE_RESOURCE);assert.equal(store.values.get('my-pc').status,'signed_out');assert.equal(store.selected(),'existing-bot');
});

test('ambiguous refresh remains stopped and cannot be exchanged again without owner recovery',async()=>{
 const store=memory();store.values.set('device',{kind:'owner_device',version:1,status:'connected',client_id:'abcdefab-1234-1234-1234-123456789abc',...tokens(1),expires_at:1,identity});let calls=0;
 const s=createDeviceSession({store,clock:()=>100,fetcher:async()=>{calls++;throw Error('Lost exchange result');}});
 await assert.rejects(()=>s.ready('device'));assert.equal(store.values.get('device').status,'renewal_pending');await assert.rejects(()=>s.ready('device'));assert.equal(calls,1);
});

test('one-command pairing waits at protocol interval, retains stopped requests and never retries uncertainty',async()=>{
 let now=0,polls=0;const waits=[],session={pollDevice:async()=>{polls++;return polls===1?{state:'device_pending',poll_after_seconds:10}:{state:'connected',handle:'team',bot_id:'bot'};}};
 const result=await waitForAccountApproval(session,'bot',{state:'device_pending',expires_at:300,poll_after_seconds:5},{clock:()=>now,wait:async ms=>{waits.push(ms);now+=ms/1000;}});assert.equal(result.state,'connected');assert.deepEqual(waits,[5000,10000]);
 let attempts=0;await assert.rejects(()=>waitForAccountApproval({pollDevice:async()=>{attempts++;throw Error('uncertain');}},'bot',{state:'device_pending',expires_at:300,poll_after_seconds:5},{clock:()=>0,wait:async()=>{}}),/uncertain/);assert.equal(attempts,1);
 const controller=new AbortController();controller.abort();assert.equal((await waitForAccountApproval(session,'bot',{state:'device_pending'},{signal:controller.signal})).waiting_stopped,true);
 const lines=[];const connected=await accountCommand(['connect','--profile','bot','--code','ABCDE-23456'],{session:{pair:async()=>({state:'device_pending',user_code:'FGHJK-23456',poll_after_seconds:5}),pollDevice:async()=>({state:'connected',handle:'team',bot_id:'bot'})},output:s=>lines.push(s),waitOptions:{wait:async()=>{}}});assert.equal(connected.state,'connected');assert.match(lines[0],/Matching code/);assert.match(lines.at(-1),/no new code/);
});

test('team remove reads current exact target/revision and sends one owner operation; invitations keep bot authority',async()=>{
 const calls=[],s={chosen:async()=> 'pc',ready:async()=> 'test-only-access',scrub:x=>x};
 const ownerCall=async(access,operation,input)=>{calls.push({operation,input});if(operation==='team')return {ok:true,team:{revision:'saved-revision',bots:[{bot_id:'my-bot',active:true}]}};return {ok:true,removed:true,bot_id:input.bot_id};};
 const removed=await teamCommand(['team','remove','my-bot','--profile','pc'],{session:s,ownerCall,output:()=>{}});assert.equal(removed.removed,true);assert.deepEqual(calls,[{operation:'team',input:undefined},{operation:'remove_bot',input:{bot_id:'my-bot',revision:'saved-revision'}}]);
 calls.length=0;await assert.rejects(()=>teamCommand(['team','remove','other','--profile','pc'],{session:s,ownerCall,output:()=>{}}),/not an active/);assert.equal(calls.length,1);
 let claimed,closed=false;await teamCommand(['team','join','--profile','bot','--code','KX-'+'A'.repeat(20)],{session:s,connect:async()=>({callTool:async args=>{claimed=args;return {structuredContent:{ok:true,invitation:{state:'claimed'}}};},close:async()=>{closed=true;}}),output:()=>{}});assert.deepEqual(claimed,{name:'kloudy_connections',arguments:{operation:'invite_claim',input:{code:'KX-'+'A'.repeat(20)}}});assert.equal(closed,true);
 for(const a of [['team','remove'],['team','remove','../other'],['device','login','--profile','pc','--token','secret'],['team','join','--code','koa_'+'x'.repeat(43)]])assert.throws(()=>parseTeamArgs(a));
});

test('owner HTTP adapter never sends credentials to another resource or accepts arbitrary mutation fields',async()=>{
 let request;await ownerDeviceCall(async()=>tokens(1).access_token,'devices',undefined,{fetcher:async(url,o)=>{request={url,o};return Response.json({ok:true,devices:[]});}});assert.equal(request.url,DEVICE_RESOURCE);assert.equal(request.o.redirect,'error');assert.equal(request.o.headers.authorization,'Bearer '+tokens(1).access_token);assert.deepEqual(JSON.parse(request.o.body),{operation:'devices'});
 let called=false;await assert.rejects(()=>ownerDeviceCall(async()=>{called=true;return tokens(1).access_token;},'remove_bot',{bot_id:'bot',revision:'r',account_id:'other'}));assert.equal(called,false);
});
