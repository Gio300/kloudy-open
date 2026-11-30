import {createAccountStore} from './account-store.mjs';
import {createAccountSession,DEVICE_RESOURCE,AccountError} from './account-session.mjs';
import {join,isAbsolute} from 'node:path';

const operations=new Set(['whoami','devices','team','revoke_device','remove_bot']);
export async function ownerDeviceCall(access,operation,input,{fetcher=fetch}={}){
 if(!operations.has(operation))throw Error('Unsupported trusted-device action.');
 const shape=input&&Object.getPrototypeOf(input)===Object.prototype;
 const keys=shape?Object.keys(input).sort().join(','):null;
 if(['whoami','devices','team'].includes(operation)?input!==undefined&&(!shape||keys!==''):operation==='revoke_device'?!shape||keys!=='device_id'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.device_id??''):!shape||keys!=='bot_id,revision'||!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(input.bot_id??'')||typeof input.revision!=='string'||!input.revision)throw Error('Use the exact reviewed device or team member.');
 const token=await access();
 if(typeof token!=='string'||!/^koa_[A-Za-z0-9_-]{43}$/.test(token))throw Error('A saved trusted-device connection is required.');
 let response;
 try{response=await fetcher(DEVICE_RESOURCE,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({operation,...(input===undefined?{}:{input})})});}catch{throw Error('Device action was not confirmed. Read current state before retrying.');}
 if(!response.body||!response.headers.get('content-type')?.includes('application/json'))throw Error('Invalid device response.');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)throw Error('Device response too large.');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('Invalid device response.');}
 if(response.status===401&&value?.error==='reauthentication_required')throw new AccountError('reauthentication_required');
 if(!response.ok||value?.ok!==true)throw Error(response.status===401||response.status===403?'This device is not trusted or its connection was revoked. Sign in on the device again.':response.status===409?'The team changed. Read it again before repeating that action.':'Device action was not confirmed. Read current state before retrying.');
 return value;
}
export const deviceIdentity=(token,options)=>ownerDeviceCall(async()=>token,'whoami',undefined,options);
export function deviceAccountRoot(localAppData=process.env.LOCALAPPDATA){
 if(typeof localAppData!=='string'||!isAbsolute(localAppData))throw Error('Windows protected device storage is unavailable. No plaintext fallback was used.');
 return join(localAppData,'Kloudy','DeviceAccounts');
}
export function createDeviceSession({store,fetcher,deviceLabel,...options}={}){
 const session=createAccountSession({...options,kind:'owner_device',deviceLabel,store:store??createAccountStore({root:deviceAccountRoot()}),fetcher,identify:token=>deviceIdentity(token,{fetcher})});
 return {...session,async call(profile,operation,input,readyOptions){
  let token;
  try{return await ownerDeviceCall(async()=>token=await session.ready(profile,readyOptions),operation,input,{fetcher});}
  catch(e){if(e?.code==='reauthentication_required'&&token)await session.markReauthentication(profile,token);throw e;}
 }};
}
