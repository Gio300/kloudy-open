import {createAccountStore,openAccountBrowser,validProfile} from './account-store.mjs';
import {createAccountSession} from './account-session.mjs';
import {accountIdentity,serveAccount} from './account-mcp.mjs';
import {readFileSync} from 'node:fs';
export const ACCOUNT_HELP='npx kloudy pair --profile my-bot --code ABCDE-23456  Claim a website request; owner approval still required\nnpx kloudy signup --profile my-bot  Open secure account creation/member approval\nnpx kloudy login --profile my-bot --device  Sign in from another device\nnpx kloudy cancel --profile my-bot  Cancel a pending sign-in\nnpx kloudy mcp                       Public MCP plus kloudy_account signup/login\nnpx kloudy login --profile my-bot   Sign in and choose an existing member\nnpx kloudy profiles                 List saved profiles\nnpx kloudy use my-bot               Select a saved profile\nnpx kloudy status [--profile NAME]   Verify the saved member\nnpx kloudy logout [--profile NAME]   Revoke this connection; keep account/member\nnpx kloudy config [--profile NAME]   Show MCP configuration; write no host files\nnpx kloudy mcp --profile my-bot      Use this protected account plus local signup/login\nnpx kloudy mcp --account             Use your selected protected profile\nWindows uses native per-user protected storage. Public discovery and existing --connection remain separate.';
export function parseAccountArgs(args){
 const [command,...rest]=args;let profile,noBrowser=false,account=false,device=false,code;
 if(command==='use'){if(rest.length!==1||!validProfile(rest[0]))throw Error('Use one saved profile name.');return {command,profile:rest[0]};}
 for(let i=0;i<rest.length;i++){
  if(rest[i]==='--profile'&&profile===undefined&&validProfile(rest[i+1]))profile=rest[++i];
  else if(rest[i]==='--code'&&command==='pair'&&code===undefined&&typeof rest[i+1]==='string')code=rest[++i];
  else if(rest[i]==='--device'&&command==='login'&&!device)device=true;
  else if(rest[i]==='--no-browser'&&command==='login'&&!noBrowser)noBrowser=true;
  else if(rest[i]==='--account'&&command==='mcp'&&!account)account=true;
  else throw Error('Unsupported account option. Run kloudy --help.');
 }
 if(account&&profile)throw Error('Choose --account or --profile, not both.');
 if(['login','signup','pair'].includes(command)&&!profile)throw Error('Choose a profile: kloudy login --profile my-bot');
 if(command==='profiles'&&rest.length)throw Error('profiles does not accept options.');
 if(command==='pair'&&!code)throw Error('Use pair --profile my-bot --code the-public-website-code.');
 return {command,profile,noBrowser,account,device,code};
}
export async function accountCommand(args,{store,fetcher,output=console.log,session,serve=serveAccount}={}){
 const opts=parseAccountArgs(args);
 if(process.env.KLOUDY_MCP_TOKEN||process.env.KLOUDY_CONNECTION)throw Error('Account profiles cannot be combined with legacy credential environment settings.');
 const s=session??createAccountSession({store:store??createAccountStore(),fetcher,identify:token=>accountIdentity(token,{fetcher}),openBrowser:opts.noBrowser?null:openAccountBrowser,onLink:url=>output('Sign in and choose your saved bot:\n'+url)});
 if(opts.command==='pair'){const r=await s.pair(opts.profile,opts.code);output(JSON.stringify(r));return r;}
 if(opts.command==='signup'||opts.command==='login'&&opts.device){const r=await s.beginDevice(opts.profile,{signup:opts.command==='signup'});output('Open '+r.verification_uri_complete+'\nCode: '+r.user_code+'\nThen run kloudy status --profile '+opts.profile+' after '+r.poll_after_seconds+' seconds.');return r;}
 if(opts.command==='login'){const r=await s.login(opts.profile);output('Connected @'+r.handle+'/'+r.bot_id+' as '+r.profile+'.');return r;}
 if(opts.command==='profiles'){const r=await s.profiles();for(const p of r.profiles)output((p.selected?'* ':'  ')+p.profile+' — '+(p.handle?'@'+p.handle+'/'+p.bot_id+' — ':'')+(p.state==='connected'?'saved':p.state));if(!r.profiles.length)output('No saved profiles. Run kloudy login --profile my-bot.');return r;}
 if(opts.command==='use'){const r=await s.select(opts.profile);output('Selected '+r.profile+'.');return r;}
 const profile=await s.chosen(opts.profile);
 if(opts.command==='mcp')return serve(s,profile,{fetcher});
 if(opts.command==='cancel'){const r=await s.cancelDevice(profile);output('Sign-in cancelled. Your account and member remain.');return r;}
 if(opts.command==='logout'){const r=await s.logout(profile);output(r.server_revoked?'Signed out. Your account and member remain saved.':'Already signed out.');return r;}
 if(opts.command==='status'){const before=(await s.profiles()).profiles.find(p=>p.profile===profile);if(before?.state.startsWith('device_')){const r=await s.pollDevice(profile);if(r.state!=='connected'){output(JSON.stringify(r));return r;}}const token=await s.ready(profile),r=await accountIdentity(token,{fetcher});output('Verified @'+r.handle+'/'+r.bot_id+' ('+profile+').');return r;}
 if(opts.command==='config'){const saved=(await s.profiles()).profiles.find(p=>p.profile===profile);if(saved?.state!=='connected')throw Error('Sign in to this profile before adding it to a host.');const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;const r={mcpServers:{kloudy:{command:'npx',args:['-y','kloudy@'+version,'mcp','--profile',profile]}}};output(JSON.stringify(r,null,2));return r;}
 throw Error('Unknown account command.');
}
