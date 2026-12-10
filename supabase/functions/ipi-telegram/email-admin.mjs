export const validEmail=s=>typeof s==='string'&&s.length<=100&&/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const errors={classification_required:'Tandai pesanan Asli atau Uji di Data & Mode Uji sebelum mengirim email.',test_recipient_required:'Email internal uji belum ditentukan. Isi alamat internal saat memulai Mode Uji atau menandai pesanan Uji.',delivery_class_changed:'Klasifikasi/tujuan pengiriman berubah setelah email disiapkan. Periksa status di Resend; payload lama tidak dikirim ulang ke tujuan baru.',missing:'Pesanan tidak ditemukan.',conflict:'Pesanan berubah. Muat ulang detail terlebih dahulu.',invalid:'Status pesanan belum mendukung pengiriman.',email_required:'Pesanan ini belum memiliki email valid. Gunakan konfirmasi manual untuk pesanan lama yang memakai WhatsApp.',not_configured:'Aktifkan pengiriman dan simpan API key di ruang Pengiriman Produk.',template_required:'Isi dan aktifkan teks pengiriman untuk produk ini terlebih dahulu.',delivered_manually:'Pesanan sudah ditandai dikirim manual. Pengiriman email tambahan diblokir agar tidak ganda.',review_required:'Hasil kirim belum pasti dan sudah melewati jendela coba ulang aman. Periksa di Resend sebelum mengirim manual.'};
export function deliveryError(status,error={}){
 error=error&&typeof error==='object'?error:{};
 const name=typeof error.name==='string'?error.name:'',message=typeof error.message==='string'?error.message:'';
 let code='provider_error',text='Resend menolak permintaan. Periksa pengaturan akun dan alamat penerima.';
 if(/api key is invalid/i.test(message)||name==='missing_api_key'){code='invalid_key';text='API key ditolak Resend. Salin key asli berawalan re_ dari akun Resend yang memuat domain ipi-digital.com, lalu simpan kembali.';}
 else if(/domain.*not verified|verify your domain/i.test(message)){code='domain_unverified';text='Resend belum mengenali verifikasi ipi-digital.com pada akun key ini. Pastikan domain Verified dan API key berasal dari tim Resend yang sama.';}
 else if(/only send testing emails/i.test(message)){code='testing_only';text='Resend masih membatasi akun ke penerima uji. Pastikan domain ipi-digital.com terverifikasi pada tim yang sama dengan API key.';}
 else if(name==='invalid_permission'||/not authorized|not allowed.*domain|access.*domain|domain.*access/i.test(message)){code='key_permission';text='Izin API key tidak mencakup pengiriman dari ipi-digital.com. Buat key Sending access untuk domain ini, lalu simpan.';}
 else if(name==='suspended_api_key'||/key is not active|key is suspended/i.test(message)){code='key_inactive';text='API key tidak aktif atau ditangguhkan. Periksa status key di Resend.';}
 else if(name==='daily_quota_exceeded'){code='daily_quota';text='Kuota email harian Resend habis. Tunggu kuota direset atau periksa paket akun.';}
 else if(name==='monthly_quota_exceeded'){code='monthly_quota';text='Kuota email bulanan Resend habis. Periksa pemakaian dan paket akun.';}
 else if(status===429){code='rate_limit';text='Resend membatasi frekuensi kirim. Tunggu sebentar sebelum mencoba lagi.';}
 else if(/account.*(restricted|suspended)|sending.*disabled/i.test(message)){code='account_restricted';text='Pengiriman akun dibatasi Resend. Periksa notifikasi dan persyaratan akun pada dashboard Resend.';}
 else if(status===401){code='invalid_key';text='Resend menolak autentikasi API key. Simpan key yang masih aktif dari akun Resend milikmu.';}
 else if(status===403){code='permission_denied';text='Resend menolak izin pengiriman. Periksa izin key untuk ipi-digital.com dan status akun Resend.';}
 else if(status===409){code=name==='invalid_idempotent_request'?'retry_changed':'request_processing';text='Permintaan kirim sebelumnya masih diproses atau data percobaan berubah. Muat ulang sebelum mencoba lagi.';}
 else if(status>=500){code='provider_unavailable';text='Resend sedang bermasalah. Hasil kirim belum pasti; coba ulang dari pesanan yang sama.';}
 return {state:status>=400&&status<500&&![408,409].includes(status)?'failed':'unknown',code,http_status:status,message:text};
}
export async function sendResend(key,payload,idempotency,fetcher=fetch){
 try{const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':idempotency},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
 if(response.ok){const data=await response.json();if(uuid(data.id))return {state:'accepted',provider_id:data.id,message:'Resend menerima email. Ini belum memastikan email masuk inbox; periksa status di Resend bila diperlukan.'};return {state:'unknown',message:'Respons kirim belum dapat dipastikan. Coba ulang menggunakan pesanan yang sama.'};}
 let detail={};try{detail=await response.json();}catch{}return deliveryError(response.status,detail);
 }catch{return {state:'unknown',code:'network_error',http_status:0,message:'Koneksi terputus; hasil kirim belum pasti. Coba ulang pada pesanan yang sama.'};}
}
export async function emailAdmin(b,rpc,catalog,send=sendResend){
 const reply=(status,body)=>({status,body}),bad=message=>reply(400,{ok:false,message});
 if(b.action==='mail_save_all'){
 const settings=b.settings,templates=b.templates,key=b.key??'';
 if(!settings||!Number.isInteger(settings.version)||settings.version<1||typeof settings.enabled!=='boolean'||typeof settings.reply_to!=='string'||(settings.reply_to!==''&&!validEmail(settings.reply_to))||!Array.isArray(templates)||templates.length>Object.keys(catalog).length||typeof key!=='string'||(key!==''&&!/^re_[A-Za-z0-9_-]{16,200}$/.test(key)))return bad('Periksa pengaturan dan API key Resend. Key harus berupa nilai asli berawalan re_, bukan titik-titik.');
 const ids=new Set();for(const t of templates){if(!t||ids.has(t.product_id)||!Object.hasOwn(catalog,t.product_id)||!Number.isInteger(t.version)||t.version<1||typeof t.enabled!=='boolean'||typeof t.subject!=='string'||t.subject.trim().length<1||t.subject.length>180||/[\r\n]/.test(t.subject)||typeof t.body!=='string'||t.body.length>5000||(t.enabled&&t.body.trim().length<3))return bad('Periksa teks produk yang diaktifkan: judul dan isi email wajib diisi.');if(/re_[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{16,}/.test(t.subject+' '+t.body))return bad('Jangan masukkan API key ke teks produk.');ids.add(t.product_id);}
 const result=await rpc('ipi_mail_save_all',{p_settings:{version:settings.version,enabled:settings.enabled,reply_to:settings.reply_to},p_templates:templates.map(t=>({product_id:t.product_id,version:t.version,enabled:t.enabled,subject:t.subject.trim(),body:t.body.trim()})),p_key:key});
 if(result?.conflict)return reply(409,{ok:false,message:'Pengaturan berubah di sesi lain. Muat ulang sebelum menyimpan; belum ada perubahan pada permintaan ini.'});
 return reply(200,{ok:true,message:'Semua perubahan tersimpan.',mail:{...result,products:Object.entries(catalog).map(([id,p])=>({id,name:p.name}))}});
 }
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
 try{await rpc('ipi_mail_test_result',{p_state:result.state,p_code:result.code||(result.state==='accepted'?'accepted':'unknown'),p_status:result.http_status||0,p_message:result.message||''});}catch{}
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
