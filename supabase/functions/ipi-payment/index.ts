import catalog from './catalog.json' with { type: 'json' };
import { createHandler } from './handler.mjs';
const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const rpc=async (name:string,args:unknown)=>{
 const response=await fetch(base+'/rest/v1/rpc/'+name,{
  method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify(args),signal:AbortSignal.timeout(8000)
 });
 if(!response.ok)throw new Error('Database unavailable');
 const text=await response.text();return text?JSON.parse(text):null;
};
const telegram=async(token:string,body:FormData)=>{
 const response=await fetch('https://api.telegram.org/bot'+token+'/sendDocument',{
  method:'POST',body,signal:AbortSignal.timeout(35000)
 });
 const result=await response.json();
 return {ok:response.ok&&result.ok===true};
};
const storeReceipt=async(path:string,bytes:Uint8Array,type:string)=>{
 const response=await fetch(base+'/storage/v1/object/ipi-shop-receipts/'+path,{
 method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':type,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(20000)
 });
 if(!response.ok){
  const data=await response.json().catch(()=>({}));
  if(String(data.statusCode)!=='409'&&data.error!=='Duplicate')throw new Error('Receipt storage unavailable');
 }
};
Deno.serve(createHandler({catalog,rpc,telegram,storeReceipt}));
