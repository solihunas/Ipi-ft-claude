// PostgREST void functions can return an empty body (HTTP 204).
export function createRpcClient(base,secret,fetcher=fetch){
 return async(name,args)=>{
 const response=await fetcher(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Database unavailable');
 const text=await response.text();return text?JSON.parse(text):null;
 };
}
