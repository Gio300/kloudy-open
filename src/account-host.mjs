import {serveRemote,connectRemote} from './remote.mjs';
import {connectAccount,accountIdentity} from './account-mcp.mjs';
import {createAccountStore,validProfile} from './account-store.mjs';
import {createAccountSession} from './account-session.mjs';
import {WebsiteSelectionReturn} from './website-return.mjs';
export const accountTool={name:'kloudy_account',title:'Connect your Kloudy account',description:'Start signup or login in this native MCP host. Pair accepts only a short public pairing_code issued by the signed-in owner website; the owner must then approve the exact client and matching code. Return the verification link and code to the user; they sign in or create their account and explicitly choose an existing member on Kloudy. No credentials in tool arguments. Check status only after the returned interval. Completion selects that exact profile in this host. Use explicitly selects another saved profile. Logout revokes only this connection, retaining account/member. Cancel stops a pending approval. Never claim a pending request is connected.',inputSchema:{type:'object',additionalProperties:false,required:['action'],properties:{action:{enum:['signup','login','pair','status','use','logout','cancel']},profile:{type:'string',pattern:'^[a-z0-9][a-z0-9_-]{0,31}$'},pairing_code:{type:'string',minLength:10,maxLength:11,description:'Short public pairing code from the signed-in Kloudy website; never a token or password.'}}},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}};
const unavailablePublic=()=>({getServerCapabilities:()=>({tools:{},resources:{}}),setNotificationHandler(){},async close(){},async listTools(){return {tools:[]};},async listResources(){return {resources:[]};},async listResourceTemplates(){return {resourceTemplates:[]};},async callTool(){throw Error('Public discovery is unavailable. Account setup remains available.');},async readResource(){throw Error('Public resource unavailable.');}});
export async function serveManagedAccount(options={}){
 let activeProfile=options.initialProfile??null,session=options.session,busy=false,initialConnect=true;
 const getSession=()=>session??=createAccountSession({store:options.store??createAccountStore(),fetcher:options.fetcher,clock:options.clock,identify:token=>accountIdentity(token,{fetcher:options.fetcher})});
 const publicClient=async capabilities=>{try{return await connectRemote({key:undefined,connection:undefined,fetcher:options.fetcher,capabilities});}catch{return unavailablePublic();}};
 const connect=async args=>{const p=activeProfile,first=initialConnect;initialConnect=false;if(!p)return publicClient(args.capabilities);try{return await connectAccount({access:()=>getSession().ready(p),fetcher:options.fetcher,capabilities:args.capabilities,scrub:getSession().scrub});}catch(e){if(!first)throw e;activeProfile=null;return unavailablePublic();}};
 const localAccount={tool:accountTool,async call(args,{replaceConnection,capabilities}){
  if(busy)return {isError:true,content:[{type:'text',text:'Another account action is running. Check status after it finishes.'}]};
  busy=true;try{
   if(!args||Object.getPrototypeOf(args)!==Object.prototype||Object.keys(args).some(k=>!['action','profile','pairing_code'].includes(k))||!accountTool.inputSchema.properties.action.enum.includes(args.action)||(args.profile!==undefined&&!validProfile(args.profile))||(args.action!=='status'&&!args.profile))throw Error('Use an account action and an explicit lowercase profile name.');
   if(args.action==='pair'?typeof args.pairing_code!=='string':args.pairing_code!==undefined)throw Error('Only pair accepts the short website pairing code. Never supply a password or token.');
   const s=getSession(),p=args.profile;
   const activate=async()=>{
    const token=await s.ready(p),identity=await accountIdentity(token,{fetcher:options.fetcher});
    const known=(await s.profiles()).profiles.find(x=>x.profile===p);if(known?.team_id!==identity.team_id||known?.bot_id!==identity.bot_id)throw Error('Saved member changed. Sign out and review the connection.');
    const next=await connectAccount({access:()=>s.ready(p),fetcher:options.fetcher,capabilities,scrub:s.scrub});await replaceConnection(next);activeProfile=p;await s.select(p);return {profile:p,state:'connected',active_in_this_host:true,...identity};
   };
   let result;
   if(args.action==='login'||args.action==='signup')result=await s.beginDevice(p,{signup:args.action==='signup'});
   else if(args.action==='pair')result=await s.pair(p,args.pairing_code);
   else if(args.action==='use')result=await activate();
   else if(args.action==='cancel')result=await s.cancelDevice(p);
   else if(args.action==='logout'){
    try{result=await s.logout(p);}finally{if(activeProfile===p){const next=await publicClient(capabilities);await replaceConnection(next);activeProfile=null;}}
   }else if(!p)result={state:activeProfile?'connected':'public',active_profile:activeProfile,...await s.profiles()};
   else{
    const before=(await s.profiles()).profiles.find(x=>x.profile===p);
    if(before?.state.startsWith('device_')){
     result=await s.pollDevice(p);if(result.state==='connected')result=await activate();
    }else if(before?.state==='connected'){
     const identity=await accountIdentity(await s.ready(p),{fetcher:options.fetcher});result={...before,...identity,active_in_this_host:activeProfile===p,...(activeProfile!==p?{instructions:'Use the explicit use action to select this saved profile in this host.'}:{})};
    }else result=before?{...before,...(before.state==='pair_claiming'?{instructions:'Retry pair with the same profile and website code, or cancel. This host is not connected.'}:{})}:{profile:p,state:'not_connected'};
   }
   const safe=s.scrub(result);return {content:[{type:'text',text:JSON.stringify(safe)}],structuredContent:safe};
  }catch(e){return {isError:true,content:[{type:'text',text:session?.scrub(e?.message??'Account action could not be confirmed.')??'Account setup requires Windows protected storage. Public discovery remains available.'}]};}finally{busy=false;}
 }};
 return serveRemote({...options,connect,localAccount,websiteReturn:new WebsiteSelectionReturn({fetcher:options.fetcher}),websiteReturnFactory:()=>new WebsiteSelectionReturn({fetcher:options.fetcher})});
}
