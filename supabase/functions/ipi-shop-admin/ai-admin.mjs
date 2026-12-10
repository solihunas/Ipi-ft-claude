const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/i.test(s);
const text=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max;
export async function assistantAdmin(b,rpc,checkKey=async()=>({state:'unavailable',message:'Key tersimpan; pemeriksaan koneksi belum tersedia.'})){
 const bad={status:400,body:{ok:false,message:'Periksa isi dan panjang pengaturan AI.'}};
 let action,data={};
 if(b.action==='ai_history'){
 if((b.class&&!['real','test','unreviewed'].includes(b.class))||(b.search!==undefined&&!text(b.search,0,100))||(b.source&&!['ai','faq','guide','catalog','scope','unanswered','fallback','pending'].includes(b.source))||(b.page!==undefined&&(!Number.isInteger(b.page)||b.page<1||b.page>100000)))return bad;
 const history=await rpc('ipi_ops_ai_history',{p_search:b.search||'',p_source:b.source||'',p_page:b.page||1,p_class:b.class||''});return {status:200,body:{ok:true,history}};
 }
 if(b.action==='ai_test'){const connection=await checkKey();return {status:200,body:{ok:true,connection}};}
 if(b.action==='ai_get')action='get';
 else if(b.action==='ai_settings'){
 if(typeof b.enabled!=='boolean'||!text(b.doctrine,0,3000)||!Number.isInteger(b.version)||!Number.isInteger(b.daily_limit)||b.daily_limit<1||b.daily_limit>1000||!Number.isInteger(b.monthly_limit)||b.monthly_limit<1||b.monthly_limit>10000)return bad;
 if(/sk-[A-Za-z0-9_-]{16,}/.test(b.doctrine))return {status:400,body:{ok:false,message:'Simpan API key hanya pada kolom koneksi, bukan doktrin jawaban.'}};
 action='settings';data={enabled:b.enabled,doctrine:b.doctrine.trim(),version:b.version,daily_limit:b.daily_limit,monthly_limit:b.monthly_limit};
 }else if(b.action==='ai_save'){
 if(!text(b.question,3,180)||!text(b.keywords,0,500)||!text(b.answer,3,2500)||!['faq','guide'].includes(b.kind)||typeof b.published!=='boolean'||(b.id&&(!uuid(b.id)||!Number.isInteger(b.version))))return bad;
 if(/sk-[A-Za-z0-9_-]{16,}/.test(b.answer+' '+b.question+' '+b.keywords))return {status:400,body:{ok:false,message:'Jangan simpan API key atau rahasia dalam pengetahuan publik.'}};
 action='save';data={id:b.id||null,version:b.version||0,question:b.question.trim(),keywords:b.keywords.trim(),answer:b.answer.trim(),kind:b.kind,published:b.published};
 }else if(b.action==='ai_archive'){
 if(!uuid(b.id)||!Number.isInteger(b.version)||typeof b.archived!=='boolean')return bad;
 action='archive';data={id:b.id,version:b.version,archived:b.archived};
 }else if(b.action==='ai_key'){
 if(typeof b.key!=='string'||!/^sk-[A-Za-z0-9_-]{16,200}$/.test(b.key))return {status:400,body:{ok:false,message:'Format API key DeepSeek tidak valid.'}};
 action='key';data={key:b.key};
 }else return bad;
 const result=await rpc('ipi_ai_admin',{p_action:action,p_data:data});
 if(result?.conflict)return {status:409,body:{ok:false,message:'Data telah diubah di sesi lain. Muat ulang bagian AI sebelum menyimpan.'}};
 if(action==='key'){let connection;try{connection=await checkKey(b.key);}catch{connection={state:'unavailable',message:'API key tersimpan, tetapi pemeriksaan koneksi belum berhasil. Coba Cek koneksi.'};}return {status:200,body:{ok:true,saved:true,connection}};}
 return {status:200,body:action==='get'?{ok:true,assistant:result}:{ok:true}};
}
