import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {ToolListChangedNotificationSchema} from '@modelcontextprotocol/sdk/types.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {serveRemote} from '../src/remote.mjs';
import {accountCommand,parseAccountArgs} from '../src/account-cli.mjs';

test('terminal signup and device login return only owner verification; completion is explicit status',async()=>{
 const lines=[],calls=[],session={beginDevice:async(p,opts)=>{calls.push([p,opts]);return {state:'device_pending',verification_uri_complete:'https://kloudy.ai/api/auth/mcp/device/verify?user_code=ABCDE-FGHJK',user_code:'ABCDE-FGHJK',poll_after_seconds:5};}};
 await accountCommand(['signup','--profile','my-bot'],{session,output:s=>lines.push(s)});await accountCommand(['login','--device','--profile','my-bot'],{session,output:s=>lines.push(s)});
 assert.deepEqual(calls,[['my-bot',{signup:true}],['my-bot',{signup:false}]]);assert.ok(lines.every(l=>l.includes('status --profile my-bot')));assert.equal(JSON.stringify(lines).includes('device_code'),false);assert.equal(parseAccountArgs(['login','--device','--profile','my-bot']).device,true);
});

test('explicit local account switch drains the original action and never replays it under another identity',async()=>{
 let enter,release,replaceEntered;const entered=new Promise(r=>enter=r),held=new Promise(r=>release=r),replacing=new Promise(r=>replaceEntered=r);let effects=0,attachmentClosed=0;
 const make=name=>({getServerCapabilities:()=>({tools:{}}),setNotificationHandler(){},async close(){},async listTools(){return {tools:[{name:'identity',description:name,inputSchema:{type:'object'}}]};},async callTool(p){if(p.arguments?.slow){effects++;enter();await held;}return {content:[{type:'text',text:name}],structuredContent:{identity:name}};}});
 const first=make('first'),second=make('second'),pair=InMemoryTransport.createLinkedPair();
 const server=await serveRemote({connect:async()=>first,transport:pair[1],websiteReturn:{close(){attachmentClosed++;}},localAccount:{tool:{name:'account_switch',inputSchema:{type:'object'}},async call(_,{replaceConnection}){replaceEntered();await replaceConnection(second);return {content:[{type:'text',text:'Switched'}]};}}});
 const client=new Client({name:'Host race check',version:'1'});let notified;const notification=new Promise(r=>notified=r);client.setNotificationHandler(ToolListChangedNotificationSchema,async()=>notified(await client.listTools()));try{
  await client.connect(pair[0]);const original=client.callTool({name:'identity',arguments:{slow:true}});await entered;
  const change=client.callTool({name:'account_switch',arguments:{}});await replacing;await assert.rejects(()=>client.callTool({name:'identity',arguments:{}}),/Connection is changing/);
  release();assert.equal((await original).structuredContent.identity,'first');await change;assert.equal((await notification).tools.find(t=>t.name==='identity').description,'second');assert.equal((await client.callTool({name:'identity',arguments:{}})).structuredContent.identity,'second');assert.equal(effects,1);assert.equal(attachmentClosed,1);
 }finally{release();await client.close();await server.close();}
});

test('account recovery tool stays discoverable when initialized upstream tools/list later fails',async()=>{
 const pair=InMemoryTransport.createLinkedPair(),remote={getServerCapabilities:()=>({tools:{}}),setNotificationHandler(){},async close(){},async listTools(){throw Error('upstream unavailable');}};
 const server=await serveRemote({connect:async()=>remote,transport:pair[1],localAccount:{tool:{name:'kloudy_account',inputSchema:{type:'object'}},async call(){return {content:[{type:'text',text:'Local recovery remains available'}]};}}}),client=new Client({name:'Offline recovery host',version:'1'});
 try{await client.connect(pair[0]);assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['kloudy_account']);assert.equal((await client.callTool({name:'kloudy_account',arguments:{}})).content[0].text,'Local recovery remains available');}finally{await client.close();await server.close();}
});


test('terminal pair accepts only a public website code and returns an unapproved match',async()=>{
 const lines=[],calls=[],session={pair:async(profile,code)=>{calls.push({profile,code});return {profile,state:'device_pending',user_code:'FGHJK-23456'};}};
 const result=await accountCommand(['pair','--profile','my-bot','--code','ABCDE-23456'],{session,output:s=>lines.push(s)});
 assert.deepEqual(calls,[{profile:'my-bot',code:'ABCDE-23456'}]);assert.equal(result.state,'device_pending');assert.equal(lines.length,1);
 for(const args of [['pair','--profile','my-bot'],['login','--profile','my-bot','--code','ABCDE-23456'],['pair','--profile','my-bot','--code','ABCDE-23456','--token','secret']])assert.throws(()=>parseAccountArgs(args));
});
