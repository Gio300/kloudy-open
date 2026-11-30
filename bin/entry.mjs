#!/usr/bin/env node
import {readFileSync} from 'node:fs';
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
import {createInterface} from 'node:readline/promises';
import {installEditors} from '../src/editor-install.mjs';
import {askRemote,serveRemote} from '../src/remote.mjs';
import {accountSetup,setupText} from '../src/account-setup.mjs';
const args=process.argv.slice(2);
function remoteArgs(values){
 const words=[...values],indexes=words.flatMap((value,index)=>value==='--connection'?[index]:[]);let options={};
 if(indexes.length){const i=indexes[0],file=words[i+1];if(indexes.length!==1||typeof file!=='string'||!file.trim()||file.startsWith('--'))throw Error('Private connection path required');options={connection:file};words.splice(i,2);}
 if(words.some(value=>value.startsWith('--')))throw Error('Unknown option');
 return {words,options};
}
try{
 if(['signup','login','pair','connect','profiles','use','status','logout','cancel','config'].includes(args[0])||(args[0]==='mcp'&&(args.includes('--profile')||args.includes('--account')))){const {accountCommand}=await import('../src/account-cli.mjs');try{await accountCommand(args);}catch(e){process.stderr.write((e?.message||'Saved connection could not be confirmed.')+'\n');process.exitCode=1;}}
 else if(['device','team'].includes(args[0])){const {teamCommand}=await import('../src/team-cli.mjs');const controller=new AbortController(),stop=()=>controller.abort();process.once('SIGINT',stop);try{await teamCommand(args,{signal:controller.signal});}catch(e){process.stderr.write((e?.message||'Device or team action could not be confirmed.')+'\n');process.exitCode=1;}finally{process.removeListener('SIGINT',stop);}}
 else if(args[0]==='setup'){
  if(args.length>2||args.length===2&&args[1]!=='--json')throw Error('Use kloudy setup or kloudy setup --json.');
  console.log(args[1]==='--json'?JSON.stringify(accountSetup()):setupText());
 }
 else if(!args.length||args[0]==='install'&&(args.length===1||args.length===2&&args[1]==='--account')){
  console.log(setupText()+'\n\nAdd Kloudy to your editor (asks before each change).');
  let rl;
  const confirm=async({client,path,authenticated,migrating})=>{if(!process.stdin.isTTY){console.log(`${client}: skipped - run in an interactive terminal to approve ${path}`);return false;}rl??=createInterface({input:process.stdin,output:process.stdout});return /^(y|yes)$/i.test((await rl.question(`${migrating?'Switch public discovery to native account setup in':'Add Kloudy to'} ${client}? ${path}${authenticated?' (stores your key)':''} [y/N] `)).trim());};
  let results;try{results=await installEditors({confirm,account:args[1]==='--account',legacyConnection:process.env.KLOUDY_CONNECTION!==undefined,key:process.env.KLOUDY_MCP_TOKEN,onResult:r=>console.log(`${r.client}: ${r.state}`)});}finally{rl?.close();}
  if(!results.length)console.log('No supported editor configuration found. Open https://kloudy.ai/install for setup help.');
  else console.log('Other servers and custom connections were preserved. Restart changed clients to connect. On Windows, ask your assistant to set up Kloudy; an existing saved bot reconnects without another login.');
  if(results.some(r=>r.state==='unchanged_error'))process.exitCode=1;
 }else if(args[0]==='mcp'){const {words,options}=remoteArgs(args.slice(1));if(words.length)throw Error('Unexpected MCP arguments');if(!options.connection&&!process.env.KLOUDY_CONNECTION&&!process.env.KLOUDY_MCP_TOKEN){const {serveManagedAccount}=await import('../src/account-host.mjs');await serveManagedAccount();}else await serveRemote(options);}
 else if(args[0]==='--version'){console.log(version);}
 else if(['--help','help'].includes(args[0])){const {ACCOUNT_HELP}=await import('../src/account-cli.mjs');console.log(ACCOUNT_HELP+'\n\n');console.log('npx kloudy setup [--json]   Account and optional app links; opens nothing\nnpx kloudy install --account  Windows: review switching public discovery to native account setup\nnpx kloudy                 Add to detected editors (asks before each write)\nnpx kloudy <question>      Ask the public Kloudy MCP endpoint\nnpx kloudy mcp [--connection PRIVATE_FILE]  Remote MCP over local stdio\nnpx kloudy <question> --connection PRIVATE_FILE  Use an existing scoped connection\nnpx kloudy recommend "<goal>" [--json] [--limit N] [--offline]\nnpx kloudy stack "<goal>" [--json] [--limit N] [--offline]\nnpx kloudy feedback --stack ID --bot ID --result worked|failed|partial [--reason TEXT] [--client NAME] [--flush]\nnpx kloudy agents\nnpx kloudy bots list|search|get|sync|works|broken|modalities [--offline]\nnpx kloudy legacy <args>   Existing SDK/engine CLI commands\n\nFree discovery needs no key. Remote MCP accepts KLOUDY_CONNECTION or --connection for a private scoped connection file, or the existing KLOUDY_MCP_TOKEN. Choose one credential source; no file is read implicitly. This does not issue grants. Never put a key in command arguments. Node 20.19+ required.');}
 else if(args[0]==='bots'){const {botsCommand}=await import('../src/bots.mjs');try{await botsCommand(args.slice(1));}catch(error){process.stderr.write((error?.message||'bots failed')+'\n');process.exitCode=1;}}
 else if(args[0]==='recommend'||args[0]==='stack'){const {recommendCommand}=await import('../src/recommend.mjs');try{await recommendCommand(args.slice(1));}catch(error){process.stderr.write((error?.message||'recommend failed')+'\n');process.exitCode=1;}}
 else if(args[0]==='feedback'){const {feedbackCommand}=await import('../src/feedback.mjs');try{await feedbackCommand(args.slice(1));}catch(error){process.stderr.write((error?.message||'feedback failed')+'\n');process.exitCode=1;}}
 else if(args[0]==='agents'||args[0]==='agent'){const {agentsCommand}=await import('../src/recommend.mjs');try{agentsCommand();}catch(error){process.stderr.write((error?.message||'agents failed')+'\n');process.exitCode=1;}}
 else if(args[0]==='legacy'){process.argv.splice(2,1);await import('./kloudy.mjs');}
 else{if(args[0]==='install')throw Error('Remote connection options do not install editors');const {words,options}=remoteArgs(args);if(!words.length)throw Error('Question required');const result=await askRemote(words.join(' '),options);for(const c of result.content||[])if(c.type==='text')process.stdout.write((process.env.KLOUDY_MCP_TOKEN?c.text.replaceAll(process.env.KLOUDY_MCP_TOKEN,'[redacted]'):c.text)+'\n');if(result.isError)process.exitCode=1;}
}catch{process.stderr.write('Kloudy could not complete the request. Check your connection or authorized key. No action was retried. Run npx kloudy --help.\n');process.exitCode=1;}
