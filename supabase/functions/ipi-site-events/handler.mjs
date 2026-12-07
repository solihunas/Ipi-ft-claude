const origins=new Set(['https://ipi-digital.com','https://www.ipi-digital.com','https://solihunas.github.io']);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s);
export function createAnalyticsHandler({apiKey,hash,record}){
 return async req=>{
 const origin=req.headers.get('origin');const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origins.has(origin)?origin:'https://ipi-digital.com','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Max-Age':'600'};
 const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
 if(!origins.has(origin))return reply(403,{ok:false});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{ok:false});
 try{
 const reader=req.body?.getReader();if(!reader)return reply(400,{ok:false});const parts=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();return reply(413,{ok:false});}parts.push(value);}
 let body;try{body=JSON.parse(await new Blob(parts).text());}catch{return reply(400,{ok:false});}
 // Public project key is an API identifier, not an admin credential. No browser JWT header is needed.
 if(!apiKey||body.key!==apiKey)return reply(401,{ok:false});
 if(!uuid(body.visitor)||!uuid(body.session)||!Array.isArray(body.events)||body.events.length<1||body.events.length>10)return reply(400,{ok:false});
 if(/bot|crawler|spider|headless|preview|facebookexternalhit/i.test(req.headers.get('user-agent')||''))return reply(202,{ok:true,accepted:0});
 const events=[];
 for(const e of body.events){
 if(!uuid(e.id)||!['page_view','group_view','group_click'].includes(e.kind)||! /^(home|success|product-[1-6]|checkout-([1-6]|4a|4b))$/.test(e.page))return reply(400,{ok:false});
 if(e.kind!=='page_view'&&!['challenge','signaler'].includes(e.group))return reply(400,{ok:false});
 if(!['','floating','navigation','hero','community','footer','other'].includes(e.placement||''))return reply(400,{ok:false});
 events.push({id:e.id,kind:e.kind,page:e.page,group:e.kind==='page_view'?'':e.group,placement:e.placement||'',source:/^[a-z0-9.-]{1,100}$/.test(body.source||'')?body.source:'direct'});
 }
 const visitor=await hash('visitor:'+body.visitor),session=await hash('session:'+body.session);
 // Gateway-provided connecting address is hashed immediately and never returned or logged.
 const ip=req.headers.get('cf-connecting-ip')||(req.headers.get('x-forwarded-for')||'unknown').split(',').at(-1).trim();
 const accepted=await record(events.map(e=>({...e,visitor,session})),await hash('ip:'+ip));
 return reply(200,{ok:true,accepted});
 }catch{return reply(503,{ok:false});}
 };
}
