import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parse as toml} from 'smol-toml';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {editorPaths,editorEntry,installEditors,REMOTE} from '../src/editor-install.mjs';
import {serveManagedAccount} from '../src/account-host.mjs';
import {accountSetup} from '../src/account-setup.mjs';
async function fixture(t,platform='win32'){
 const home=await mkdtemp(join(tmpdir(),'kloudy-ide-setup-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const hosts=editorPaths({home,platform,appData:join(home,'Roaming'),xdg:join(home,'.config'),codexHome:join(home,'.codex')});return {home,hosts};
}

test('six Windows editor entries install the real managed MCP command with explicit per-editor consent',async t=>{
 const {hosts}=await fixture(t),asked=[];
 for(const h of hosts){await mkdir(dirname(h.file),{recursive:true});await writeFile(h.file,h.toml?'# keep\nmodel="existing"\n[mcp_servers.other]\nurl="https://example.invalid/mcp"\n':JSON.stringify({[h.key]:{other:{command:'keep'}},setting:42}));}
 const result=await installEditors({hosts,platform:'win32',confirm:async info=>{asked.push(info);return true;}});assert.ok(result.every(x=>x.state==='configured'));assert.equal(asked.length,6);assert.ok(asked.every(x=>x.accountSetup&&!x.authenticated&&!x.migrating));
 for(const h of hosts){const raw=await readFile(h.file,'utf8'),value=h.toml?toml(raw):JSON.parse(raw),entry=value[h.key].kloudy;assert.equal(entry.command,'npx');assert.deepEqual(entry.args,['-y','kloudy@latest','mcp']);assert.ok(value[h.key].other);assert.equal(entry.env,undefined);assert.equal(entry.url,undefined);if(h.id==='vscode')assert.equal(entry.type,'stdio');}
 assert.ok((await installEditors({hosts,platform:'win32',confirm:()=>{throw Error('No repeated consent');}})).every(x=>x.state==='existing_kloudy_preserved'));
});

test('public-to-account migration is explicit and refuses custom endpoint, headers and saved profile shapes',async t=>{
 const {hosts}=await fixture(t),migrate=hosts.filter(x=>!x.stdio);
 for(const h of migrate){await mkdir(dirname(h.file),{recursive:true});const entry=editorEntry(h,undefined,{platform:'linux'});await writeFile(h.file,h.toml?'# retain\n[mcp_servers.kloudy]\nurl='+JSON.stringify(REMOTE)+'\n':JSON.stringify({[h.key]:{kloudy:entry}}));}
 const before=await Promise.all(migrate.map(h=>readFile(h.file,'utf8')));
 await installEditors({hosts:migrate,platform:'win32',confirm:()=>{throw Error('Default must preserve existing HTTP');}});assert.deepEqual(await Promise.all(migrate.map(h=>readFile(h.file,'utf8'))),before);
 await installEditors({hosts:migrate,platform:'win32',account:true,confirm:()=>false});assert.deepEqual(await Promise.all(migrate.map(h=>readFile(h.file,'utf8'))),before);
 const asks=[],updated=await installEditors({hosts:migrate,platform:'win32',account:true,confirm:info=>{asks.push(info);return true;}});assert.ok(updated.every(x=>x.state==='healed'));assert.ok(asks.every(x=>x.migrating));
 const h=hosts[0],shapes=[{url:REMOTE,headers:{Authorization:'synthetic-key'}},{url:'https://other.example.invalid/mcp'},{command:'npx',args:['-y','kloudy@1.0.7','mcp','--profile','saved']},{url:REMOTE,timeout:100}];
 for(const entry of shapes){const raw=JSON.stringify({[h.key]:{kloudy:entry}});await writeFile(h.file,raw);const r=await installEditors({hosts:[h],platform:'win32',account:true,confirm:()=>{throw Error('Must preserve custom connection');}});assert.equal(r[0].state,'existing_kloudy_preserved');assert.equal(await readFile(h.file,'utf8'),raw);}
 await assert.rejects(()=>installEditors({hosts,platform:'linux',account:true}));await assert.rejects(()=>installEditors({hosts,platform:'win32',account:true,key:'synthetic-existing-key-12345'}));
 await assert.rejects(()=>installEditors({hosts,platform:'win32',account:true,legacyConnection:true}));
});

test('CLI setup is offline guidance with no app launch or saved-profile writes',async t=>{
 const {home}=await fixture(t),script=fileURLToPath(new URL('../bin/entry.mjs',import.meta.url));
 const env={...process.env,LOCALAPPDATA:home,USERPROFILE:home,HOME:home};delete env.KLOUDY_MCP_TOKEN;delete env.KLOUDY_CONNECTION;
 const result=spawnSync(process.execPath,[script,'setup','--json'],{env,encoding:'utf8',windowsHide:true,timeout:5000});assert.equal(result.status,0,result.stderr);const value=JSON.parse(result.stdout);
 assert.equal(value.account.url,'https://kloudy.ai/account');assert.equal(value.apps.url,'https://kloudy.ai/botbar#downloads');assert.equal(value.profile,null);assert.equal(value.state,'setup_available');assert.deepEqual(await readdir(home),[]);
 const invalid=spawnSync(process.execPath,[script,'setup','--open'],{env,encoding:'utf8',windowsHide:true,timeout:5000});assert.equal(invalid.status,1);assert.deepEqual(await readdir(home),[]);
 assert.equal(accountSetup({platform:'linux'}).native_account.available,false);assert.match(accountSetup({platform:'darwin'}).native_account.reason,/Windows protected storage/);
});

async function native(t,{saved=false,platform='win32'}={}){
 const calls=[],effects=[],identity={team_id:'a'.repeat(32),bot_id:'bot',handle:'saved-team'},token='koa_'+'x'.repeat(43);
 const fetcher=async(url,o={})=>{const u=String(url),request=JSON.parse(o.body||'{}');calls.push({url:u,method:request.method});if(o.method==='DELETE')return new Response(null,{status:200});if(!Object.hasOwn(request,'id'))return new Response(null,{status:202});assert.ok(u==='https://kloudy.ai/mcp'||saved&&u==='https://kloudy.ai/api/mcp');let result;if(request.method==='initialize')result={protocolVersion:request.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'synthetic-upstream',version:'1'}};else if(request.method==='tools/list')result={tools:[{name:'existing_tool',inputSchema:{type:'object'}}]};else if(request.method==='tools/call')result={content:[{type:'text',text:'existing result'}]};else throw Error('Unexpected OAuth/network request');return Response.json({jsonrpc:'2.0',id:request.id,result});};
 const session={chosen:async()=>saved?'saved':null,profiles:async()=>({profiles:saved?[{profile:'saved',kind:'bot',state:'connected',...identity}]:[]}),ready:async p=>{assert.equal(p,'saved');return token;},scrub:x=>x,beginDevice:async(p,opts)=>{effects.push({profile:p,...opts});return {state:'device_pending',user_code:'ABCDE-FGHJK',verification_uri_complete:'https://kloudy.ai/api/auth/mcp/device/verify?user_code=ABCDE-FGHJK',poll_after_seconds:60};}};
 const pair=InMemoryTransport.createLinkedPair(),server=await serveManagedAccount({session,fetcher,platform,transport:pair[1]}),client=new Client({name:'IDE setup proof',version:'1'});await client.connect(pair[0]);t.after(async()=>{await client.close();await server.close();});return {client,calls,effects};
}

test('actual MCP initialize/setup does not authorize, open or repeat; explicit signup retains existing approval contract',async t=>{
 const {client,calls,effects}=await native(t);assert.match(client.getInstructions(),/action setup/);assert.match(client.getInstructions(),/Browser approval belongs to the user/);
 const listed=await client.listTools();assert.ok(listed.tools.find(x=>x.name==='kloudy_account').inputSchema.properties.action.enum.includes('setup'));
 const count=calls.length;
 for(let i=0;i<2;i++){const r=await client.callTool({name:'kloudy_account',arguments:{action:'setup'}});assert.equal(r.isError,undefined);assert.equal(r.structuredContent.state,'setup_available');assert.equal(r.structuredContent.native_account.available,true);}
 assert.equal(calls.length,count);assert.deepEqual(effects,[]);
 for(const input of [{action:'setup',profile:'saved'},{action:'setup',pairing_code:'ABCDE-FGHJK'},{action:'setup',url:'https://other.example.invalid'}])assert.equal((await client.callTool({name:'kloudy_account',arguments:input})).isError,true);
 assert.deepEqual(effects,[]);
 const r=await client.callTool({name:'kloudy_account',arguments:{action:'signup',profile:'new-bot'}});assert.equal(r.structuredContent.state,'device_pending');assert.equal(r.structuredContent.automatic_completion,true);assert.deepEqual(effects,[{profile:'new-bot',signup:true}]);
});

test('a restarted saved bot remains selected and normal tool responses contain no onboarding promotion',async t=>{
 const {client,effects}=await native(t,{saved:true});assert.match(client.getInstructions(),/Keep the existing selected saved bot connection/);
 const result=await client.callTool({name:'kloudy_account',arguments:{action:'setup'}});assert.equal(result.structuredContent.state,'saved_profile_selected');assert.equal(result.structuredContent.profile,'saved');assert.match(result.structuredContent.next,/no new account or pairing code/);
 const normal=await client.callTool({name:'existing_tool',arguments:{}});assert.deepEqual(normal.content,[{type:'text',text:'existing result'}]);assert.equal(normal.structuredContent,undefined);assert.deepEqual(effects,[]);
});
