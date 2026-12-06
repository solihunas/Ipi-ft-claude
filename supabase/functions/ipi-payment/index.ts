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
Deno.serve(createHandler({catalog,rpc,telegram}));
