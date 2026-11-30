import {spawn,spawnSync} from 'node:child_process';
import {join,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const helper=fileURLToPath(new URL('./account-protected-state.ps1',import.meta.url));
export const validProfile=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,31}$/.test(x);
const unavailable=()=>{throw Error('Windows protected storage is unavailable. No plaintext fallback was used.');};
export function nativeShell(){
 if(process.platform!=='win32'||!isAbsolute(process.env.SystemRoot??''))return unavailable();
 return join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
}
// Windows environment names are case-insensitive; Node selects only one casing.
// Remove inherited aliases before setting the known inbox module directory.
const nativeEnv=()=>({...Object.fromEntries(Object.entries(process.env).filter(([name])=>name.toLowerCase()!=='psmodulepath')),PSModulePath:join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','Modules')});
function protect(path,action,value,revision){
 const args=['-NoLogo','-NoProfile','-NonInteractive','-File',helper,'-Action',action,'-Path',path];
 if(revision)args.push('-ExpectedRevision',revision);
 const r=spawnSync(nativeShell(),args,{windowsHide:true,env:nativeEnv(),encoding:'utf8',timeout:15000,maxBuffer:65536,input:value===undefined?'':Buffer.from(JSON.stringify(value)).toString('base64')});
 if(r.status!==0)return unavailable();
 try{if(action==='read')return JSON.parse(Buffer.from(r.stdout,'base64').toString('utf8'));if(['inspect','list'].includes(action))return JSON.parse(r.stdout);
 if(r.stdout!==({prepare:'PREPARED',write:'SAVED',remove:'REMOVED'})[action])return unavailable();}catch{return unavailable();}
}
// Exclusive native handle, released by Windows on exit; no stale directory lock.
async function lock(path){
 const code="$ErrorActionPreference='Stop';$f=$null;try{$p=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine()));$f=[IO.FileStream]::new($p,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None,4096,[IO.FileOptions]::DeleteOnClose);[Console]::Out.WriteLine('LOCKED');[Console]::Out.Flush();[void][Console]::In.ReadToEnd()}catch{exit 1}finally{if($f){$f.Dispose()}}";
 const child=spawn(nativeShell(),['-NoLogo','-NoProfile','-NonInteractive','-Command',code],{windowsHide:true,env:nativeEnv(),stdio:['pipe','pipe','pipe']});child.stderr.resume();child.stdin.on('error',()=>{});
 let exited=false;child.once('exit',()=>{exited=true;});
 try{await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Another Kloudy profile action is running. Retry when it finishes.')),8000);const fail=()=>{clearTimeout(timer);reject(Error('Protected profile lock unavailable.'));};child.once('error',fail);child.once('exit',fail);child.stdout.on('data',b=>{text+=b;if(/^LOCKED\r?\n$/.test(text)){clearTimeout(timer);resolve();}else if(text.includes('\n')||text.length>64)fail();});child.stdin.write(Buffer.from(path).toString('base64')+'\n');});}
 catch(e){child.kill();throw e;}
 return {check(){if(exited)throw Error('Protected profile lock was lost.');},async release(){if(!exited)await new Promise(r=>{child.once('exit',r);child.stdin.end();});}};
}
export function createAccountStore({root}={}){
 nativeShell();if(!root){if(!isAbsolute(process.env.LOCALAPPDATA??''))return unavailable();root=join(process.env.LOCALAPPDATA,'Kloudy','McpAccounts');}
 if(!isAbsolute(root))return unavailable();
 const selection=join(root,'selection.dpapi'),profilePath=p=>{if(!validProfile(p))throw Error('Use a profile name with lowercase letters, numbers, - or _.');return join(root,p,'connection.dpapi');};
 async function transaction(fn){
  protect(selection,'prepare');const held=await lock(selection+'.lock');
  const read=path=>{held.check();return protect(path,'inspect').saved?protect(path,'read'):null;};
  try{return await fn({get:p=>read(profilePath(p)),set(p,v){held.check();protect(profilePath(p),'write',v);},remove(p){const path=profilePath(p),r=protect(path,'inspect');held.check();if(r.saved)protect(path,'remove',undefined,r.revision);},names:()=>protect(root,'list').profiles,selected:()=>read(selection)?.profile??null,select(p){if(p!==null&&!validProfile(p))throw Error('Invalid profile');held.check();protect(selection,'write',{profile:p});}});}finally{await held.release();}
 }
 return {transaction};
}
export async function openAccountBrowser(url){
 if(!url.startsWith('https://kloudy.ai/api/auth/mcp/authorize?'))throw Error('Unexpected sign-in address.');
 const r=spawnSync(nativeShell(),['-NoLogo','-NoProfile','-NonInteractive','-Command',"$u=[Console]::In.ReadToEnd();Start-Process -FilePath $u -ErrorAction Stop"],{input:url,env:nativeEnv(),encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:1024});
 if(r.status!==0)throw Error('Open the displayed sign-in link in your browser.');
}
