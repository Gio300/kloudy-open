import {setTimeout as delay} from 'node:timers/promises';

// Protocol polling happens here, not in an LLM loop. An ambiguous exchange is
// never retried; the existing protected session journal retains its exact state.
export async function waitForAccountApproval(session,profile,initial,{signal,clock=()=>Math.floor(Date.now()/1000),wait=(ms,signal)=>delay(ms,undefined,{signal}),maxSeconds=300}={}){
 let state=initial;
 const deadline=Math.min(clock()+maxSeconds,Number.isSafeInteger(initial?.expires_at)?initial.expires_at:clock()+maxSeconds);
 while(state?.state==='device_pending'){
  if(signal?.aborted)return {...state,waiting_stopped:true};
  const seconds=Math.max(1,Math.min(60,Number.isSafeInteger(state.poll_after_seconds)?state.poll_after_seconds:5));
  if(clock()+seconds>deadline)return {...state,waiting_stopped:true};
  try{await wait(seconds*1000,signal);}catch(error){if(signal?.aborted)return {...state,waiting_stopped:true};throw error;}
  if(signal?.aborted)return {...state,waiting_stopped:true};
  state=await session.pollDevice(profile);
 }
 return state;
}
