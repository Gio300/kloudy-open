import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createDeviceSession,ownerDeviceCall} from '../src/device-account.mjs';
import {teamCommand} from '../src/team-cli.mjs';

// Explicit owned-source composition, never a network or genuine account test.
const source=process.env.KLOUDY_OWNER_SOURCE;
test('packaged client joins actual owner HTTP/core/store: approve, restart, standing renewal, manage and revoke', {skip:!source},async t=>{
 const {ownerDeviceHarness}=await import(pathToFileURL(resolve(source,'test/owner-device-harness.mjs')).href);
 const f=ownerDeviceHarness(t),records=new Map();let selected='saved-bot';
 const store={transaction:async fn=>fn({get:p=>records.get(p),set:(p,s)=>records.set(p,structuredClone(s)),names:()=>[...records.keys()],selected:()=>selected,select:p=>{selected=p;}})};
 const requests=[];let loseRefresh=false,lostAccess;
 const fetcher=async(url,o)=>{
  const u=new URL(url);assert.equal(u.origin,'https://kloudy.ai');
  const form=o.headers['content-type']==='application/x-www-form-urlencoded',body=form?Object.fromEntries(new URLSearchParams(o.body)):JSON.parse(o.body);
  requests.push({path:u.pathname,operation:body.operation});
  const r=await f.request(u.pathname,body,{headers:o.headers,form});
  if(loseRefresh&&u.pathname.endsWith('/token')&&body.grant_type==='refresh_token'){loseRefresh=false;lostAccess=r.value.access_token;throw Error('Lost response after committed refresh');}
  return new Response(r.response.body,{status:r.response.statusCode,headers:r.response.headers});
 };
 const session=()=>createDeviceSession({store,fetcher,clock:f.clock,deviceLabel:'Owned test PC'});
 const s=session(),pending=await s.beginDevice('my-pc');
 assert.equal(pending.state,'device_pending');assert.equal(pending.expires_at-f.clock(),300);
 const verified=await f.request('/api/auth/mcp/device/verify',undefined,{method:'GET',query:new URL(pending.verification_uri_complete).search.slice(1)});
 assert.equal(verified.response.statusCode,303);
 const intent_id=new URL(verified.response.headers.location).searchParams.get('request');
 const review=await f.request('/api/customer/mcp-consent/review',{intent_id},{owner:'alice',headers:{origin:'https://kloudy.ai'}});
 assert.equal(review.response.statusCode,200);
 const decision=await f.request('/api/customer/mcp-consent/decision',{intent_id,review_id:review.value.review_id,approve:true,trust_device:true},{owner:'alice',headers:{origin:'https://kloudy.ai'}});
 assert.equal(decision.response.statusCode,200);
 f.advance(5);const connected=await s.pollDevice('my-pc');assert.equal(connected.state,'connected');assert.equal(connected.kind,'owner_device');assert.equal(selected,'saved-bot');
 const first=records.get('my-pc').identity;
 assert.equal(first.account_id,f.account('alice'));assert.equal(first.label,'Owned test PC');
 const reopened=session();f.advance(90*86400);
 const who=await ownerDeviceCall(()=>reopened.ready('my-pc',{expectedDeviceId:first.device_id}),'whoami',undefined,{fetcher});
 assert.equal(who.device_id,first.device_id);assert.equal(who.account_id,first.account_id);assert.equal(selected,'saved-bot');
 const devices=await teamCommand(['device','list','--profile','my-pc'],{session:reopened,fetcher,output:()=>{}});
 assert.deepEqual(devices.devices.map(d=>d.device_id),[first.device_id]);assert.equal(devices.devices[0].current,true);
 const listed=await teamCommand(['team','list','--profile','my-pc'],{session:reopened,fetcher,output:()=>{}});
 assert.equal(listed.team.bots.filter(b=>b.active).length,2);
 const removed=await teamCommand(['team','remove','alpha','--profile','my-pc'],{session:reopened,fetcher,output:()=>{}});
 assert.equal(removed.removed,true);assert.equal(removed.team.bots.find(b=>b.bot_id==='alpha').active,false);assert.equal(removed.team.bots.find(b=>b.bot_id==='beta').active,true);
 const calls=requests.length;await assert.rejects(()=>teamCommand(['team','remove','alpha','--profile','my-pc'],{session:reopened,fetcher,output:()=>{}}),/not an active/);assert.equal(requests.length,calls+1);
 const access=await reopened.ready('my-pc'),mcp=await f.request('/api/mcp',{}, {headers:{authorization:'Bearer '+access}});
 assert.equal(mcp.response.statusCode,401);assert.equal(mcp.next,false);
 f.advance(300);loseRefresh=true;await assert.rejects(()=>reopened.ready('my-pc',{expectedDeviceId:first.device_id}));assert.equal(records.get('my-pc').status,'renewal_pending');assert.ok(lostAccess);
 await reopened.logout('my-pc',{expectedDeviceId:first.device_id});
 const denied=await f.request('/api/account/device',{operation:'whoami'},{headers:{authorization:'Bearer '+lostAccess}});
 assert.equal(denied.response.statusCode,401);assert.equal(records.get('my-pc').status,'signed_out');assert.equal(selected,'saved-bot');
});
