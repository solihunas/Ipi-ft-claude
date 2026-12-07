import {createAnalyticsHandler} from './handler.mjs';
const base=Deno.env.get('SUPABASE_URL')!,secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,apiKey='sb_publishable_KAH1Zh4VQx-XwmMQ3Ev_SA_HUW8ZWgA';
const salt=Deno.env.get('IPI_ANALYTICS_SALT')||secret;
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt+':'+value)))).map(n=>n.toString(16).padStart(2,'0')).join('');
const record=async(events:unknown[],ipHash:string)=>{
 const r=await fetch(base+'/rest/v1/rpc/ipi_site_record',{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({p_events:events,p_ip_hash:ipHash}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error('Analytics unavailable');return r.json();
};
Deno.serve(createAnalyticsHandler({apiKey,hash,record}));
