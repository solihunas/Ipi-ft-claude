export const validEmail=s=>typeof s==='string'&&s.length<=100&&/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const errors={missing:'Pesanan tidak ditemukan.',conflict:'Pesanan berubah. Muat ulang detail terlebih dahulu.',invalid:'Status pesanan belum mendukung pengiriman.',email_required:'Pesanan ini belum memiliki email valid. Gunakan konfirmasi manual untuk pesanan lama yang memakai WhatsApp.',not_configured:'Aktifkan pengiriman dan simpan API key di ruang Pengiriman Produk.',template_required:'Isi dan aktifkan teks pengiriman untuk produk ini terlebih dahulu.',delivered_manually:'Pesanan sudah ditandai dikirim manual. Pengiriman email tambahan diblokir agar tidak ganda.',review_required:'Hasil kirim belum pasti dan sudah melewati jendela coba ulang aman. Periksa di Resend sebelum mengirim manual.'};
export async function sendResend(key,payload,idempotency,fetcher=fetch){
 try{const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':idempotency},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
 if(response.ok){const data=await response.json();if(uuid(data.id))return {state:'accepted',provider_id:data.id,message:'Resend menerima email. Ini belum memastikan email masuk inbox; periksa status di Resend bila diperlukan.'};return {state:'unknown',message:'Respons kirim belum dapat dipastikan. Coba ulang menggunakan pesanan yang sama.'};}
 if(response.status>=400&&response.status<500&&![408,409].includes(response.status))return {state:'failed',message:response.status===401||response.status===403?'Resend menolak pengiriman. Periksa API key dan verifikasi domain.':response.status===429?'Batas pengiriman Resend tercapai. Coba lagi nanti.':'Resend menolak permintaan. Periksa akun, alamat penerima, dan batas pengiriman.'};
 return {state:'unknown',message:'Hasil kirim belum pasti. Coba ulang pada pesanan yang sama agar tidak ganda.'};
 }catch{return {state:'unknown',message:'Koneksi terputus; hasil kirim belum pasti. Coba ulang pada pesanan yang sama.'};}
}
export async function emailAdmin(b,rpc,catalog,send=sendResend){
 const reply=(status,body)=>({status,body}),bad=message=>reply(400,{ok:false,message});
 if(b.action==='mail_get')return reply(200,{ok:true,mail:{...await rpc('ipi_mail_admin',{p_action:'get',p_data:{}}),products:Object.entries(catalog).map(([id,p])=>({id,name:p.name}))}});
 if(b.action==='mail_key'){
 if(typeof b.key!=='string'||!/^re_[A-Za-z0-9_-]{16,200}$/.test(b.key))return bad('Format API key Resend harus dimulai re_.');
 await rpc('ipi_mail_admin',{p_action:'key',p_data:{key:b.key}});return reply(200,{ok:true,message:'API key tersimpan terenkripsi. Gunakan Uji kirim untuk memeriksa koneksi dan pengirim.'});
 }
 if(b.action==='mail_settings'||b.action==='mail_template'){
 let action,data;if(!Number.isInteger(b.version)||b.version<1||typeof b.enabled!=='boolean')return bad('Periksa pengaturan pengiriman.');
 if(b.action==='mail_settings'){
 if(typeof b.reply_to!=='string'||(b.reply_to!==''&&!validEmail(b.reply_to)))return bad('Email balasan tidak valid.');
 action='settings';data={enabled:b.enabled,reply_to:b.reply_to,version:b.version};
 }else{
 if(!Object.hasOwn(catalog,b.product_id)||typeof b.subject!=='string'||b.subject.trim().length<1||b.subject.length>180||/[\r\n]/.test(b.subject)||typeof b.body!=='string'||b.body.length>5000||(b.enabled&&b.body.trim().length<3))return bad('Isi judul dan teks produk. Maksimal 180 karakter judul, 5.000 karakter isi.');
 if(/re_[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{16,}/.test(b.subject+' '+b.body))return bad('Simpan API key hanya di kolom rahasia, bukan teks untuk pembeli.');
 action='template';data={product_id:b.product_id,subject:b.subject.trim(),body:b.body.trim(),enabled:b.enabled,version:b.version};
 }
 const result=await rpc('ipi_mail_admin',{p_action:action,p_data:data});return result?.conflict?reply(409,{ok:false,message:'Pengaturan berubah di sesi lain. Muat ulang sebelum menyimpan.'}):reply(200,{ok:true,message:'Pengaturan tersimpan.'});
 }
 if(b.action==='mail_test'){
 if(!validEmail(b.to)||!uuid(b.id))return bad('Isi alamat email uji yang valid.');
 const key=await rpc('ipi_mail_secret',{});if(!key)return bad(errors.not_configured);
 const result=await send(key,{from:'IPI Digital <orders@ipi-digital.com>',to:[b.to],subject:'IPI Digital — Email connection test',text:'Your IPI Digital email connection is working. This is a test email, not an order or product delivery.'},'ipi-test/'+b.id);
 return reply(200,{ok:true,delivery:result});
 }
 if(b.action!=='mail_send'||!uuid(b.id)||!Number.isInteger(b.version)||b.version<1||typeof b.approve!=='boolean'||(b.approve&&(!Number.isFinite(b.amount)||b.amount<=0||b.amount>=1e12)))return bad('Periksa pesanan dan nominal pembayaran.');
 const prepared=await rpc('ipi_mail_prepare',{p_id:b.id,p_version:b.version,p_approve:b.approve,p_amount:b.approve?b.amount:null});
 if(prepared.error)return reply(prepared.error==='conflict'?409:400,{ok:false,message:errors[prepared.error]||'Pengiriman belum tersedia.'});
 if(prepared.state==='accepted')return reply(200,{ok:true,delivery:{state:'accepted',message:'Email pesanan ini sudah diterima Resend. Tidak dikirim ulang.'}});
 const job=await rpc('ipi_mail_claim',{p_id:b.id});
 if(job.error)return bad(errors[job.error]||'Pengiriman belum tersedia.');
 if(job.state!=='claimed')return reply(200,{ok:true,delivery:{state:job.state,message:job.state==='accepted'?'Email sudah diterima Resend; tidak dikirim ulang.':'Pengiriman masih diproses. Muat ulang detail dalam beberapa saat.'}});
 let result;try{const key=await rpc('ipi_mail_secret',{});result=key?await send(key,job.payload,'ipi-order/'+job.id):{state:'failed',message:errors.not_configured};}catch{result={state:'unknown',message:'Hasil kirim belum pasti. Muat ulang lalu coba ulang pada pesanan yang sama.'};}
 try{await rpc('ipi_mail_finish',{p_id:b.id,p_lease:job.lease,p_state:result.state,p_provider:result.provider_id||'',p_message:result.message||''});}catch{return reply(200,{ok:true,delivery:{state:'unknown',message:'Pembayaran tersimpan, tetapi status email belum dapat dicatat. Muat ulang detail lalu coba ulang pada pesanan yang sama.'}});}
 return reply(200,{ok:true,delivery:result});
}
