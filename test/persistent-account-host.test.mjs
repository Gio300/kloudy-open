import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {ToolListChangedNotificationSchema} from '@modelcontextprotocol/sdk/types.js';
import {serveManagedAccount} from '../src/account-host.mjs';

const token='koa_'+'x'.repeat(43),identity={team_id:'a'.repeat(32),bot_id:'bot',handle:'saved-team'};
function upstream(){const calls=[];return {calls,fetcher:async(url,o={})=>{
 const privateRoute=String(url)==='https://kloudy.ai/api/mcp';assert.ok(privateRoute||String(url)==='https://kloudy.ai/mcp');
 const headers=new Headers(o.headers);if(privateRoute)assert.equal(headers.get('authorization'),'Bearer '+token);else assert.equal(headers.get('authorization'),null);
 if(o.method==='DELETE')return new Response(null,{status:200});
 const request=JSON.parse(o.body);calls.push({privateRoute,method:request.method});if(!Object.hasOwn(request,'id'))return new Response(null,{status:202});
 let result;
 if(request.method==='initialize')result={protocolVersion:request.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'protocol-fixture',version:'1'}};
 else if(request.method==='tools/list')result={tools:[{name:privateRoute?'saved_bot':'public_discovery',inputSchema:{type:'object'}}]};
 else if(request.method==='tools/call'){assert.equal(request.params.name,'kloudy_team');assert.equal(request.params.arguments.operation,'whoami');result={content:[{type:'text',text:'verified'}],structuredContent:{ok:true,...identity}};}
 else throw Error('Unexpected protocol method '+request.method);
 return Response.json({jsonrpc:'2.0',id:request.id,result});
 }};}
async function host(session,fetcher){const pair=InMemoryTransport.createLinkedPair(),server=await serveManagedAccount({session,fetcher,transport:pair[1]}),client=new Client({name:'owned-local-host-check',version:'1'});await client.connect(pair[0]);return {client,close:async()=>{await client.close();await server.close();}};}

test('restarted bare MCP restores the exact selected saved bot; an owner profile is never sent as a bot bearer',async()=>{
 let readyCalls=0;const remote=upstream(),session={chosen:async()=> 'saved',profiles:async()=>({profiles:[{profile:'saved',kind:'bot',state:'connected',...identity}]}),ready:async p=>{assert.equal(p,'saved');readyCalls++;return token;},scrub:x=>x};
 for(let i=0;i<2;i++){const h=await host(session,remote.fetcher);try{assert.ok((await h.client.listTools()).tools.some(t=>t.name==='saved_bot'));}finally{await h.close();}}
 assert.ok(readyCalls>=2);assert.ok(remote.calls.every(c=>c.privateRoute));
 const publicRemote=upstream(),owner={...session,profiles:async()=>({profiles:[{profile:'saved',kind:'owner_device',state:'connected'}]}),ready:async()=>{throw Error('Owner credential must not reach MCP');}};
 const h=await host(owner,publicRemote.fetcher);try{assert.ok((await h.client.listTools()).tools.some(t=>t.name==='public_discovery'));assert.ok(publicRemote.calls.every(c=>!c.privateRoute));}finally{await h.close();}
});

test('pending owner approval completes in native host without repeated model tool calls and updates tools only after verification',{timeout:5000},async()=>{
 let approved=false,polls=0,selected=null;const remote=upstream();
 const session={chosen:async()=>{throw Error('None selected');},pair:async()=>({state:'device_pending',user_code:'ABCDE-FGHJK',poll_after_seconds:1}),pollDevice:async()=>{polls++;approved=true;return {state:'connected',...identity};},profiles:async()=>({profiles:approved?[{profile:'bot',kind:'bot',state:'connected',...identity}]:[]}),ready:async()=>{assert.equal(approved,true);return token;},select:async p=>{selected=p;},scrub:x=>x};
 const keepAlive=setInterval(()=>{},1000);const h=await host(session,remote.fetcher);let notify;const changed=new Promise(resolve=>{notify=resolve;});h.client.setNotificationHandler(ToolListChangedNotificationSchema,()=>notify());
 try{const r=await h.client.callTool({name:'kloudy_account',arguments:{action:'pair',profile:'bot',pairing_code:'FGHJK-23456'}});assert.equal(r.structuredContent.automatic_completion,true);assert.equal(r.structuredContent.state,'device_pending');assert.equal(approved,false);await changed;assert.ok((await h.client.listTools()).tools.some(t=>t.name==='saved_bot'));assert.equal(polls,1);assert.equal(selected,'bot');}
 finally{await h.close();clearInterval(keepAlive);}
});
