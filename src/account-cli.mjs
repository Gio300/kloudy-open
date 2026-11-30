import {createAccountStore,openAccountBrowser,validProfile} from './account-store.mjs';
import {createAccountSession} from './account-session.mjs';
import {accountIdentity,serveAccount} from './account-mcp.mjs';
import {readFileSync} from 'node:fs';
import {waitForAccountApproval} from './account-wait.mjs';
export const ACCOUNT_HELP=`Connect once; your approved device and bot membership stay saved.
npx kloudy@latest device login --profile my-pc --name "My PC"  Sign in and trust this device
npx kloudy@latest device renew --profile my-pc     Confirm your sign-in again; keep this device
npx kloudy@latest connect --profile my-bot --code ABCDE-23456  Connect a bot using its five-minute team code
npx kloudy@latest mcp                            Reopen the selected saved bot connection
npx kloudy@latest mcp --profile my-bot             Use one saved bot in an MCP host
npx kloudy@latest team list --profile my-pc        View your team from a trusted device
npx kloudy@latest team remove BOT --profile my-pc  Remove exactly that bot from your team
npx kloudy@latest team join --profile my-bot --code KX-CODE  Claim another team's scoped invitation
npx kloudy@latest device list --profile my-pc      View trusted devices
npx kloudy@latest device remove DEVICE-ID --profile my-pc  Revoke one device
npx kloudy@latest device status --profile my-pc    Check an unfinished device approval
npx kloudy@latest device logout --profile my-pc    Sign out this device; keep the team
npx kloudy@latest profiles                        List saved bot profiles
npx kloudy@latest device profiles                 List saved trusted-device profiles
npx kloudy@latest use my-bot                      Select a saved bot
npx kloudy@latest status --profile my-bot          Verify or finish a bot connection
npx kloudy@latest logout --profile my-bot          Sign out this bot connection; keep membership
npx kloudy@latest cancel --profile my-bot          Cancel an unfinished bot approval
npx kloudy@latest config --profile my-bot          Print MCP host configuration
npx kloudy@latest signup --profile my-bot          Open account creation and member approval
npx kloudy@latest login --profile my-bot           Browser sign-in for a saved bot
npx kloudy@latest pair --profile my-bot --code CODE  Non-waiting bot pairing for automation
Trusted-device management and bot messaging use separate protected authority.
Windows uses native per-user protected storage. Never pass passwords or bearer tokens as arguments.`;
export function parseAccountArgs(args){
 const [command,...rest]=args;let profile,noBrowser=false,account=false,device=false,code;
 if(command==='use'){if(rest.length!==1||!validProfile(rest[0]))throw Error('Use one saved profile name.');return {command,profile:rest[0]};}
 for(let i=0;i<rest.length;i++){
  if(rest[i]==='--profile'&&profile===undefined&&validProfile(rest[i+1]))profile=rest[++i];
  else if(rest[i]==='--code'&&['pair','connect'].includes(command)&&code===undefined&&typeof rest[i+1]==='string')code=rest[++i];
  else if(rest[i]==='--device'&&command==='login'&&!device)device=true;
  else if(rest[i]==='--no-browser'&&command==='login'&&!noBrowser)noBrowser=true;
  else if(rest[i]==='--account'&&command==='mcp'&&!account)account=true;
  else throw Error('Unsupported account option. Run kloudy --help.');
 }
 if(account&&profile)throw Error('Choose --account or --profile, not both.');
 if(['login','signup','pair','connect'].includes(command)&&!profile)throw Error('Choose a profile: npx kloudy@latest connect --profile my-bot --code YOUR-CODE');
 if(command==='profiles'&&rest.length)throw Error('profiles does not accept options.');
 if(command==='pair'&&!code)throw Error('Use pair --profile my-bot --code the-public-website-code.');
 return {command,profile,noBrowser,account,device,code};
}
export async function accountCommand(args,{store,fetcher,output=console.log,session,serve=serveAccount,signal,waitOptions={}}={}){
 const opts=parseAccountArgs(args);
 if(process.env.KLOUDY_MCP_TOKEN||process.env.KLOUDY_CONNECTION)throw Error('Account profiles cannot be combined with legacy credential environment settings.');
 const s=session??createAccountSession({store:store??createAccountStore(),fetcher,identify:token=>accountIdentity(token,{fetcher}),openBrowser:opts.noBrowser?null:openAccountBrowser,onLink:url=>output('Sign in and choose your saved bot:\n'+url)});
 if(opts.command==='pair'){const r=await s.pair(opts.profile,opts.code);output(JSON.stringify(r));return r;}
 if(opts.command==='connect'){
  let r;
  if(opts.code)r=await s.pair(opts.profile,opts.code);
  else{const saved=(await s.profiles()).profiles.find(p=>p.profile===opts.profile);if(saved?.kind==='owner_device')throw Error('Use device commands for this trusted device.');if(saved?.state==='connected'){const identity=await accountIdentity(await s.ready(opts.profile),{fetcher});output('Connected @'+identity.handle+'/'+identity.bot_id+'. Your saved membership is unchanged.');return {profile:opts.profile,state:'connected',...identity};}r=await s.pollDevice(opts.profile);}
  if(r.state==='device_pending')output('Matching code: '+r.user_code+'\nApprove this matching code in your Kloudy account. Waiting for approval.');
  else{output(JSON.stringify(r));return r;}
  const controller=new AbortController(),stop=()=>controller.abort();if(!signal)process.once('SIGINT',stop);
  try{r=await waitForAccountApproval(s,opts.profile,r,{...waitOptions,signal:signal??controller.signal});}
  finally{if(!signal)process.removeListener('SIGINT',stop);}
  output(r.state==='connected'?'Connected @'+r.handle+'/'+r.bot_id+'. Saved on this device; no new code is needed next time.':r.waiting_stopped?'Stopped waiting. Your request stays saved. Run npx kloudy@latest connect --profile '+opts.profile+' to resume.':JSON.stringify(r));return r;
 }
 if(opts.command==='signup'||opts.command==='login'&&opts.device){const r=await s.beginDevice(opts.profile,{signup:opts.command==='signup'});output('Open '+r.verification_uri_complete+'\nCode: '+r.user_code+'\nThen run kloudy status --profile '+opts.profile+' after '+r.poll_after_seconds+' seconds.');return r;}
 if(opts.command==='login'){const r=await s.login(opts.profile);output('Connected @'+r.handle+'/'+r.bot_id+' as '+r.profile+'.');return r;}
 if(opts.command==='profiles'){const r=await s.profiles();for(const p of r.profiles)output((p.selected?'* ':'  ')+p.profile+' - '+(p.kind==='owner_device'?'trusted device'+(p.label?' '+p.label:'')+' - ':p.handle?'@'+p.handle+'/'+p.bot_id+' - ':'')+(p.state==='connected'?'saved':p.state));if(!r.profiles.length)output('No saved profiles. Run npx kloudy@latest device login --profile my-pc, or connect a bot with a team code.');return r;}
 if(opts.command==='use'){const r=await s.select(opts.profile);output('Selected '+r.profile+'.');return r;}
 const profile=await s.chosen(opts.profile);
 if(opts.command==='mcp')return serve(s,profile,{fetcher});
 if(opts.command==='cancel'){const r=await s.cancelDevice(profile);output('Sign-in cancelled. Your account and member remain.');return r;}
 if(opts.command==='logout'){const r=await s.logout(profile);output(r.server_revoked?'Signed out. Your account and member remain saved.':'Already signed out.');return r;}
 if(opts.command==='status'){const before=(await s.profiles()).profiles.find(p=>p.profile===profile);if(before?.state.startsWith('device_')){const r=await s.pollDevice(profile);if(r.state!=='connected'){output(JSON.stringify(r));return r;}}const token=await s.ready(profile),r=await accountIdentity(token,{fetcher});output('Verified @'+r.handle+'/'+r.bot_id+' ('+profile+').');return r;}
 if(opts.command==='config'){const saved=(await s.profiles()).profiles.find(p=>p.profile===profile);if(saved?.state!=='connected')throw Error('Sign in to this profile before adding it to a host.');const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;const r={mcpServers:{kloudy:{command:'npx',args:['-y','kloudy@'+version,'mcp','--profile',profile]}}};output(JSON.stringify(r,null,2));return r;}
 throw Error('Unknown account command.');
}
