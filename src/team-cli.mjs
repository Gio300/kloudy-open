import {validProfile,createAccountStore} from './account-store.mjs';
import {createAccountSession} from './account-session.mjs';
import {connectAccount,accountIdentity} from './account-mcp.mjs';
import {createDeviceSession,ownerDeviceCall,deviceIdentity} from './device-account.mjs';
import {waitForAccountApproval} from './account-wait.mjs';

const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,47}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
export function parseTeamArgs(args){
 const [group,action,...rest]=args;
 if(group==='device'?!['login','renew','status','list','profiles','logout','cancel','remove'].includes(action):group==='team'?!['list','remove','join'].includes(action):true)throw Error('Use device login|renew|status|list|profiles|logout|cancel|remove, or team list|remove|join.');
 if(action==='profiles'&&rest.length)throw Error('device profiles does not accept options.');
 let profile,name,code,target;
 for(let i=0;i<rest.length;i++){
  const word=rest[i];
  if(word==='--profile'&&profile===undefined&&validProfile(rest[i+1]))profile=rest[++i];
  else if(word==='--name'&&group==='device'&&action==='login'&&name===undefined&&typeof rest[i+1]==='string')name=rest[++i];
  else if(word==='--code'&&group==='team'&&action==='join'&&code===undefined&&typeof rest[i+1]==='string'&&/^KX-[A-F0-9]{20}$/.test(rest[i+1]))code=rest[++i];
  else if(action==='remove'&&target===undefined&&(group==='device'?uuid(word):id(word)))target=word;
  else throw Error('Unknown option. Use an exact saved profile and member/device ID.');
 }
 if(group==='device'&&action==='login'&&!profile)throw Error('Choose a device profile: npx kloudy@latest device login --profile my-pc');
 if(action==='remove'&&!target)throw Error('Name the exact bot or device to remove.');
 if(action==='join'&&!code)throw Error('Use the KX invitation code from the other team.');
 return {group,action,profile,name,code,target};
}
export async function teamCommand(args,{store,fetcher,output=console.log,session,connect=connectAccount,ownerCall=ownerDeviceCall,signal,waitOptions={}}={}){
 const o=parseTeamArgs(args);
 if(process.env.KLOUDY_MCP_TOKEN||process.env.KLOUDY_CONNECTION)throw Error('Saved profiles cannot be combined with legacy credential environment settings.');
 const bot=o.action==='join';
 const s=session??(bot?createAccountSession({store:store??createAccountStore(),fetcher,identify:token=>accountIdentity(token,{fetcher})}):createDeviceSession({store,fetcher,deviceLabel:o.name}));
 if(o.action==='profiles'){const saved=await s.profiles();output(JSON.stringify(s.scrub(saved)));return saved;}
 const profile=o.profile??await s.chosen();
 const call=(operation,input)=>s.call&&ownerCall===ownerDeviceCall?s.call(profile,operation,input):ownerCall(()=>s.ready(profile),operation,input,{fetcher});
 let result;
 if(o.group==='device'&&['login','renew'].includes(o.action)){
  const saved=(await s.profiles()).profiles.find(p=>p.profile===profile);
  let renew=o.action==='renew'||saved?.state==='reauthentication_required';
  if(!renew&&saved?.kind==='owner_device'&&saved.state==='connected'){try{result=await call('whoami');output('Signed in on this trusted device.');return result;}catch(e){if(e?.code!=='reauthentication_required')throw e;renew=true;}}
  const pending=renew?await s.beginReauthentication(profile,{expectedDeviceId:saved?.device_id}):await s.beginDevice(profile);
  output('Open '+pending.verification_uri_complete+'\n'+(renew?'Confirm your sign-in to renew this same device.':'Choose Trust this device.')+' Waiting for your approval.\nCode: '+pending.user_code);
  result=await waitForAccountApproval(s,profile,pending,{...waitOptions,signal});
  output(result.state==='connected'?'Device trusted and saved. Confirm your sign-in again every 30 days; your device identity stays the same.':result.waiting_stopped?'Stopped waiting. Your request stays saved. Run device status to resume.':JSON.stringify(result));return result;
 }
 if(o.group==='device'&&o.action==='cancel'){result=await s.cancelDevice(profile);output('Pending device sign-in cancelled.');return result;}
 if(o.group==='device'&&o.action==='logout'){result=await s.logout(profile);output(result.server_revoked?'Signed out on this device. Your team and bots remain.':'Already signed out.');return result;}
 if(o.group==='device'&&o.action==='status'){
  const saved=(await s.profiles()).profiles.find(p=>p.profile===profile);
  if(saved?.kind!=='owner_device')throw Error('Use a saved trusted-device profile.');
  if(saved.state.startsWith('device_')){result=await s.pollDevice(profile);if(result.state!=='connected'){output(JSON.stringify(result));return result;}}
 }
 if(bot){
  const client=await connect({access:()=>s.ready(profile),fetcher,scrub:s.scrub});
  try{const r=await client.callTool({name:'kloudy_connections',arguments:{operation:'invite_claim',input:{code:o.code}}});if(r.isError||r.structuredContent?.ok!==true)throw Error('Invitation was not confirmed. Check the code and saved bot connection.');result=r.structuredContent;output(JSON.stringify(s.scrub(result)));return result;}finally{await client.close().catch(()=>{});}
 }
 if(o.group==='device')result=await call(o.action==='status'?'whoami':o.action==='list'?'devices':'revoke_device',o.action==='remove'?{device_id:o.target}:undefined);
 else if(o.action==='list')result=await call('team');
 else{
  const current=await call('team'),team=current.team;
  if(!team||typeof team.revision!=='string'||!Array.isArray(team.bots))throw Error('Read your saved team before removing a bot.');
  const member=team.bots.find(b=>b.bot_id===o.target);
  if(!member?.active)throw Error('That exact bot is not an active member of this team.');
  result=await call('remove_bot',{bot_id:o.target,revision:team.revision});
 }
 const safe=s.scrub(result);output(JSON.stringify(safe));return safe;
}
