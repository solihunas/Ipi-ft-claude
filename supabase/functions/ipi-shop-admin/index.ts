import catalog from './catalog.json' with {type:'json'};

import {checkDeepSeekKey} from './provider-check.mjs';
import {createAdminHandler} from './handler.mjs';
const base=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const auth={apikey:key,Authorization:'Bearer '+key};
const rpc=async(name:string,args:unknown)=>{
 const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error('Database unavailable');const text=await r.text();return text?JSON.parse(text):null;
};
const sendCode=async(code:string)=>{
 const c=await rpc('ipi_shop_config',{});
 const r=await fetch('https://api.telegram.org/bot'+c.ipi_shop_telegram_token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:c.ipi_shop_telegram_chat,text:'🔐 KODE MASUK PANEL ADMIN IPI DIGITAL\n\n'+code+'\n\nBerlaku 5 menit, sekali pakai. Jangan bagikan kode ini. Jika tidak meminta kode, abaikan pesan ini.'}),signal:AbortSignal.timeout(15000)});
 const data=await r.json();return r.ok&&data.ok===true;
};
const receipt=(path:string)=>{
 if(!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(path))throw new Error('Invalid path');
 return fetch(base+'/storage/v1/object/authenticated/ipi-shop-receipts/'+path,{headers:auth,signal:AbortSignal.timeout(20000)});
};
const checkAIKey=async(submitted?:string)=>{const providerKey=submitted||(await rpc('ipi_ai_context',{p_session:'admin-connection-check',p_ip:'admin-connection-check'}))?.key;return checkDeepSeekKey(providerKey);};
Deno.serve(createAdminHandler({rpc,sendCode,receipt,checkAIKey,catalog}));
