import{operationsAdmin}from'./ops-admin.mjs';
import {emailAdmin} from './email-admin.mjs';
import {assistantAdmin} from './ai-admin.mjs';

export const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const origins=['https://ipi-digital.com','https://www.ipi-digital.com','https://solihunas.github.io'];
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
function otp(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294000000);return String(n%1000000).padStart(6,'0');}
export function createAdminHandler({rpc,sendCode,receipt,checkAIKey,catalog={},sendEmail}){
 return async req=>{
 const origin=req.headers.get('origin'),h={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':origins.includes(origin)?origin:origins[0],'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-admin-session','Access-Control-Allow-Methods':'POST,OPTIONS','X-Content-Type-Options':'nosniff'};
 const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:h});
 if(!origins.includes(origin))return reply(403,{ok:false,message:'Asal permintaan tidak diizinkan.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 if(req.method!=='POST')return reply(405,{ok:false,message:'Gunakan POST.'});
 try{
 const reader=req.body?.getReader();if(!reader)return reply(400,{ok:false,message:'Form kosong.'});
 let size=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();return reply(413,{ok:false,message:'Permintaan terlalu besar.'});}chunks.push(value);}
 let b;try{b=JSON.parse(await new Blob(chunks).text());}catch{return reply(400,{ok:false,message:'Data tidak valid.'});}
 if(b.action==='login_request'){
 const challenge=crypto.randomUUID(),code=otp();
 if(!await rpc('ipi_shop_admin_challenge',{p_id:challenge,p_hash:await sha(challenge+':'+code)}))return reply(429,{ok:false,message:'Tunggu 45 detik sebelum meminta ulang kode. Maksimal 5 permintaan per jam.'});
 if(!await sendCode(code))return reply(503,{ok:false,message:'Telegram belum menerima kode. Coba lagi nanti.'});
 return reply(200,{ok:true,challenge,expires_in:300});}
 if(b.action==='login_verify'){
 if(!uuid(b.challenge)||!/^\d{6}$/.test(b.code))return reply(400,{ok:false,message:'Masukkan kode 6 digit.'});
 const token=random();
 const remember=b.remember===true;
 if(!await rpc('ipi_shop_admin_verify_device',{p_id:b.challenge,p_hash:await sha(b.challenge+':'+b.code),p_session_hash:await sha(token),p_remember:remember}))return reply(401,{ok:false,message:'Kode salah, kedaluwarsa, atau sudah dipakai.'});
 return reply(200,{ok:true,token,expires_in:remember?2592000:43200});}
 const token=req.headers.get('x-admin-session')||'';
 if(!/^[a-f0-9]{64}$/.test(token)||!await rpc('ipi_shop_admin_session',{p_hash:await sha(token)}))return reply(401,{ok:false,message:'Sesi berakhir. Silakan masuk kembali.'});
 if(b.action==='logout'){await rpc('ipi_shop_admin_logout',{p_hash:await sha(token)});return reply(200,{ok:true});}
 if(typeof b.action==='string'&&b.action.startsWith('ops_')){const r=await operationsAdmin(b,rpc,await sha(token),sha,random);return reply(r.status,r.body);}
 if(typeof b.action==='string'&&b.action.startsWith('ai_')){const result=await assistantAdmin(b,rpc,checkAIKey);return reply(result.status,result.body);}
 if(typeof b.action==='string'&&b.action.startsWith('mail_')){const result=await emailAdmin(b,rpc,catalog,sendEmail);return reply(result.status,result.body);}
 if(b.action==='analytics'){
 const from=new Date(b.from),until=new Date(b.until);
 if(!Number.isFinite(+from)||!Number.isFinite(+until)||until<=from||until-from>100*366*86400000)return reply(400,{ok:false,message:'Periode tidak valid.'});
 const data=await rpc('ipi_site_summary',{p_from:from.toISOString(),p_until:until.toISOString()});
 return reply(200,{ok:true,analytics:data});}
 if(b.action==='dashboard'){
 const from=new Date(b.from),until=new Date(b.until),status=b.status||'';
 if(!Number.isFinite(+from)||!Number.isFinite(+until)||until<=from||until-from>100*366*86400000||!['','pending','paid','rejected','refunded','undelivered'].includes(status))return reply(400,{ok:false,message:'Filter tidak valid.'});
 const data=await rpc('ipi_shop_admin_dashboard',{p_from:from.toISOString(),p_until:until.toISOString(),p_status:status,p_search:String(b.search||'').slice(0,100),p_tests:b.tests===true,p_page:Math.min(100000,Math.max(1,Math.floor(Number(b.page)||1)))});
 return reply(200,{ok:true,...data});}
 if(!['order','receipt','update'].includes(b.action)||!uuid(b.id))return reply(400,{ok:false,message:'Tindakan atau ID tidak valid.'});
 if(b.action==='update'){
 if(!Number.isInteger(b.version)||!['approve','reject','reopen','deliver','undo_delivery','refund','classify'].includes(b.change))return reply(400,{ok:false,message:'Perubahan tidak valid.'});
 if(b.change==='approve'&&(!Number.isFinite(b.amount)||b.amount<=0||b.amount>=1e12))return reply(400,{ok:false,message:'Nominal harus positif.'});
 const result=await rpc('ipi_shop_admin_update',{p_id:b.id,p_version:b.version,p_action:b.change,p_amount:b.change==='approve'?b.amount:null,p_test:b.change==='classify'?b.test===true:null});
 return result==='ok'?reply(200,{ok:true}):reply(result==='conflict'?409:400,{ok:false,message:result==='conflict'?'Pesanan berubah di sesi lain. Muat ulang.':'Perubahan tidak sesuai status pesanan.'});}
 const data=await rpc('ipi_shop_admin_order',{p_id:b.id});if(!data)return reply(404,{ok:false,message:'Pesanan tidak ditemukan.'});
 if(b.action==='order')return reply(200,{ok:true,...data,email:await rpc('ipi_mail_order',{p_id:b.id})});
 const image=await receipt(data.order.receipt_path);if(!image.ok)return reply(404,{ok:false,message:'Bukti tidak tersedia.'});
 return new Response(image.body,{headers:{...h,'Content-Type':image.headers.get('content-type')||'application/octet-stream','Content-Disposition':'inline; filename="bukti-pembayaran"'}});
 }catch{return reply(503,{ok:false,message:'Layanan belum dapat merespons. Muat ulang untuk memeriksa status terakhir.'});}
 };
}
