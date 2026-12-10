import {createTelegramHandler} from './handler.mjs';
import {emailAdmin} from './email-admin.mjs';
import catalog from './catalog.json' with {type:'json'};
const base=Deno.env.get('SUPABASE_URL')!,secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const rpc=async(name:string,args:unknown)=>{const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Database unavailable');const s=await r.text();return s?JSON.parse(s):null;};
const telegram=async(token:string,method:string,body:unknown)=>{const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const d=await r.json();if(!r.ok||d.ok!==true)throw Error('Telegram unavailable');return d.result;};
const sendOrderEmail=(o:{id:string;version:number})=>emailAdmin({action:'mail_send',id:o.id,version:o.version,approve:false},rpc,catalog);
Deno.serve(createTelegramHandler({rpc,telegram,sendOrderEmail}));
