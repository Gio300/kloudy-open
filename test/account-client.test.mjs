import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createAccountStore} from '../src/account-store.mjs';
import {loopbackReturn,ACCOUNT_ORIGIN,accountJson,pairingCode} from '../src/account-session.mjs';
import {parseAccountArgs,accountCommand} from '../src/account-cli.mjs';

test('native callback binds exact listener, issuer, state and one valid return',async()=>{
 const r=await loopbackReturn('valid-state',{timeoutMs:3000});
 try{
  const query={state:'valid-state',iss:ACCOUNT_ORIGIN,code:'koc_'+'x'.repeat(43)};
  for(const overrides of [{state:'wrong'},{iss:'https://other.invalid'},{code:'not-code'}])assert.equal((await fetch(r.redirect+'?'+new URLSearchParams({...query,...overrides}))).status,400);
  assert.equal((await fetch(r.redirect+'?'+new URLSearchParams(query),{headers:{origin:'https://other.invalid'}})).status,400);
  const response=await fetch(r.redirect+'?'+new URLSearchParams(query));assert.equal(response.status,200);assert.equal(await r.result,query.code);assert.equal((await response.text()).includes(query.code),false);
 }finally{r.close();}
});
test('native deny and timeout have no accepted code',async()=>{
 const r=await loopbackReturn('state',{timeoutMs:1000});await fetch(r.redirect+'?'+new URLSearchParams({state:'state',iss:ACCOUNT_ORIGIN,error:'access_denied'}));await assert.rejects(r.result,e=>e.code==='cancelled');r.close();
 const timeout=await loopbackReturn('state',{timeoutMs:20});await assert.rejects(timeout.result,e=>e.code==='timeout');timeout.close();
});
test('explicit profile arguments never accept credential or alternate origin',()=>{
 assert.equal(parseAccountArgs(['login','--profile','my-bot','--no-browser']).noBrowser,true);
 assert.equal(parseAccountArgs(['mcp','--account']).account,true);
 for(const args of [['login','--profile','../bad'],['mcp','--token','secret'],['mcp','--profile','a','--account'],['login','--profile','a','--origin','https://other.invalid'],['profiles','--profile','a']])assert.throws(()=>parseAccountArgs(args));
});
test('host config contains a pinned profile, no credentials, and never edits a host',async()=>{
 const lines=[],session={chosen:async p=>p,profiles:async()=>({profiles:[{profile:'my-bot',state:'connected'}]})};
 const r=await accountCommand(['config','--profile','my-bot'],{session,output:x=>lines.push(x)});assert.deepEqual(r.mcpServers.kloudy.args,['-y','kloudy@1.0.6','mcp','--profile','my-bot']);assert.equal(lines.length,1);
 await assert.rejects(()=>accountCommand(['config','--profile','missing'],{session,output:()=>{}}),/Sign in/);
});
test('Windows native custody survives independent instances, hides plaintext and serializes changes',{skip:process.platform!=='win32',timeout:120000},async()=>{
 const root=mkdtempSync(join(tmpdir(),'kloudy-native-account-')),store=createAccountStore({root});
 try{
  const secret='koa_'+'X'.repeat(43);await store.transaction(async tx=>{tx.set('first',{version:1,access_token:secret,diagnostic:'retained'});tx.select('first');});
  assert.equal(readFileSync(join(root,'first','connection.dpapi')).includes(Buffer.from(secret)),false);
  const next=createAccountStore({root});await next.transaction(async tx=>{assert.equal(tx.selected(),'first');assert.equal(tx.get('first').access_token,secret);assert.deepEqual(tx.names(),['first']);await assert.rejects(()=>store.transaction(async()=>{}),/lock/);tx.set('first',{version:1,status:'signed_out'});});
  await store.transaction(async tx=>{assert.equal(tx.get('first').status,'signed_out');tx.remove('first');tx.select(null);assert.deepEqual(tx.names(),[]);});
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('only a definitive OAuth400 pending response permits another device poll',async()=>{
 const pending=status=>async()=>Response.json({error:'authorization_pending'},{status});
 assert.deepEqual(await accountJson(pending(400),'token',{}, {allowErrors:['authorization_pending']}),{error:'authorization_pending'});
 await assert.rejects(()=>accountJson(pending(503),'token',{}, {allowErrors:['authorization_pending']}));
});


test('Windows uppercase inherited PSMODULEPATH cannot override protected native helper modules',{skip:process.platform!=='win32',timeout:120000},()=>{
 const root=mkdtempSync(join(tmpdir(),'kloudy-uppercase-modules-'));
 try{
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
  env.PSMODULEPATH=join(root,'intentionally-missing-modules');
  const script=`import {createAccountStore} from ${JSON.stringify(new URL('../src/account-store.mjs',import.meta.url).href)};
   import assert from 'node:assert/strict';
   const store=createAccountStore({root:process.argv[1]});
   await store.transaction(tx=>{tx.set('native',{status:'checked',sentinel:'protected'});tx.select('native');});
   await createAccountStore({root:process.argv[1]}).transaction(tx=>{assert.equal(tx.selected(),'native');assert.equal(tx.get('native').sentinel,'protected');});
   console.log('WINDOWS_CUSTODY_REOPENED');`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',script,root],{env,encoding:'utf8',windowsHide:true,timeout:100000,maxBuffer:4096});
  assert.equal(child.status,0,child.stderr);assert.equal(child.stdout.trim(),'WINDOWS_CUSTODY_REOPENED');
 }finally{rmSync(root,{recursive:true,force:true});}
});


test('pair code normalization rejects credentials, alternate origins and whitespace',()=>{
 assert.equal(pairingCode('abcde23456'),'ABCDE-23456');assert.equal(pairingCode('abcde-23456'),'ABCDE-23456');
 for(const value of ['ABCDE-23456\n','ABCDE23456\n',' ABCDE-23456','koa_'+'x'.repeat(43),'https://kloudy.ai','ABCDE-12345',null])assert.throws(()=>pairingCode(value));
});
