import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {serveRemote,forwardedCapabilities} from './remote.mjs';
import {ACCOUNT_RESOURCE} from './account-session.mjs';
import {WebsiteSelectionReturn} from './website-return.mjs';
import {readFileSync} from 'node:fs';
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
export async function connectAccount({access,fetcher=fetch,capabilities={},scrub=x=>x}){
 const client=new Client({name:'kloudy',version},{capabilities:forwardedCapabilities(capabilities)});
 const transport=new StreamableHTTPClientTransport(new URL(ACCOUNT_RESOURCE),{reconnectionOptions:{maxRetries:0},fetch:async(url,options)=>{
  if(String(url)!==ACCOUNT_RESOURCE)throw Error('Unexpected account transport address.');
  const token=await access(),headers=new Headers(options?.headers);headers.set('authorization','Bearer '+token);
  return fetcher(url,{...options,headers,redirect:'error',cache:'no-store'});
 }});
 try{await client.connect(transport,{timeout:25000});}catch{await client.close().catch(()=>{});throw Error('Saved connection could not be verified. Run kloudy status or login.');}
 for(const name of ['callTool','listTools','listResources','readResource','listResourceTemplates']){
  const original=client[name].bind(client);client[name]=async(...args)=>{try{return scrub(await original(...args));}catch{throw Error('Account request not confirmed. Check saved status; do not repeat a changed action.');}};
 }
 return client;
}
export async function accountIdentity(token,{fetcher=fetch}={}){
 const client=await connectAccount({access:async()=>token,fetcher});
 try{const r=await client.callTool({name:'kloudy_team',arguments:{operation:'whoami'}});const s=r.structuredContent;if(r.isError||!s?.ok)throw Error('Saved member could not be verified.');return {team_id:s.team_id,bot_id:s.bot_id,handle:s.handle};}finally{await client.close().catch(()=>{});}
}
export async function serveAccount(session,profile,options={}){
 return serveRemote({...options,websiteReturn:options.websiteReturn??new WebsiteSelectionReturn({fetcher:options.fetcher}),connect:args=>connectAccount({access:()=>session.ready(profile),fetcher:options.fetcher,capabilities:args.capabilities,scrub:session.scrub})});
}
