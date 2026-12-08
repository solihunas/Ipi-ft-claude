import {createAssistantHandler} from './handler.mjs';
import catalog from './catalog.json' with {type:'json'};
const base=Deno.env.get('SUPABASE_URL')!,secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const rpc=async(name:string,args:unknown)=>{const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Unavailable');return r.json();};
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret+':ipi-ai:'+value)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const complete=async(key:string,body:unknown)=>{const r=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(22000)});if(!r.ok)throw Error('Provider unavailable');return r.json();};
Deno.serve(createAssistantHandler({rpc,hash,complete,catalog,publicKey:'sb_publishable_KAH1Zh4VQx-XwmMQ3Ev_SA_HUW8ZWgA'}));
