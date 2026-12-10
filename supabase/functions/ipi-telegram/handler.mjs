const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const equal=(a,b)=>{let d=a.length^b.length;for(let i=0;i<b.length;i++)d|=(a.charCodeAt(i)||0)^b.charCodeAt(i);return d===0;};
const adminUrl='https://ipi-digital.com/admin.html#orders';
const amount=o=>o.currency==='USDT'?Number(o.expected_amount).toLocaleString('en-US')+' USDT':'Rp '+Number(o.expected_amount).toLocaleString('id-ID');
const short=o=>(o.is_test?'🧪 DATA UJI\n':o.data_class==='unreviewed'?'🔎 PERLU DITINJAU\n':'')+'#'+o.order_id+'\n'+o.product_name+'\nPembeli: '+o.customer_name+'\nEmail/kontak: '+o.contact+(o.whatsapp?'\nWhatsApp: '+o.whatsapp:'')+'\nNominal: '+amount(o);
export function orderButtons(id,state='pending',delivered=false){const rows=state==='pending'?[[{text:'✅ Konfirmasi saja',callback_data:'ip1:a:'+id}],[{text:'📧 Konfirmasi & kirim email',callback_data:'ip1:e:'+id},{text:'❌ Tolak bukti',callback_data:'ip1:r:'+id}]]:state==='paid'&&!delivered?[[{text:'📧 Kirim / coba ulang email',callback_data:'ip1:t:'+id}]]:[];return {inline_keyboard:[...rows,[{text:'Buka admin website',url:adminUrl}]]};}
const failures={classification_required:'Pesanan lama ini perlu ditinjau. Tandai Asli atau Uji pada ruang Data & Mode Uji di admin.',test_recipient_required:'Isi email internal uji di admin terlebih dahulu; email uji tidak dikirim ke pembeli.',delivery_class_changed:'Klasifikasi pesanan berubah sejak email disiapkan. Periksa pengiriman di Resend/admin sebelum melanjutkan.',expired:'Konfirmasi kedaluwarsa. Buka /pesanan dan pilih kembali.',conflict:'Pesanan berubah di admin atau sesi lain. Buka /pesanan untuk status terbaru.',state:'Status pesanan sudah berubah. Periksa /pesanan atau admin website.',missing:'Pesanan tidak ditemukan.',forbidden:'Tindakan ini hanya untuk akun admin.',limited:'Terlalu banyak konfirmasi aktif. Tunggu beberapa menit.',not_configured:'Pengiriman email belum aktif atau key belum tersimpan. Buka Pengiriman Produk di admin, lalu Simpan semua perubahan.',template_required:'Teks pengiriman produk ini belum siap. Isi dan aktifkan teks produk di admin.',email_required:'Kontak pesanan bukan email valid. Gunakan konfirmasi manual dan kirim produk secara manual.',delivered_manually:'Produk sudah ditandai dikirim manual. Periksa admin sebelum mengirim lagi.',review_required:'Hasil email belum pasti dan melewati batas coba ulang aman. Periksa status di Resend terlebih dahulu.'};
export function createTelegramHandler({rpc,telegram,sendOrderEmail}){
 return async req=>{
 const reply=(status)=>new Response(JSON.stringify({ok:status===200}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(req.method!=='POST')return reply(405);
 const secret=req.headers.get('x-telegram-bot-api-secret-token')||'';if(!/^[a-f0-9]{64}$/.test(secret))return reply(403);
 try{
 const config=await rpc('ipi_tg_config',{});if(!config?.webhook_secret||!equal(secret,config.webhook_secret))return reply(403);
 const token=config.ipi_shop_telegram_token,admin=String(config.ipi_shop_telegram_chat||'');if(!/^[1-9][0-9]*$/.test(admin)||!token)return reply(503);
 const reader=req.body?.getReader();if(!reader)return reply(400);let size=0;const parts=[];while(true){const{value,done}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();return reply(413);}parts.push(value);}
 let update;try{update=JSON.parse(await new Blob(parts).text());}catch{return reply(400);}
 if(!Number.isSafeInteger(update.update_id)||update.update_id<0)return reply(400);
 const q=update.callback_query,m=q?.message||update.message,actor=q?.from||update.message?.from;
 if(String(actor?.id)!==admin||String(m?.chat?.id)!==admin||m?.chat?.type!=='private')return reply(200);
 // A forwarded/foreign bot message is never a payment authority.
 if(q&&(!m.from?.is_bot||String(m.from.id)!==token.split(':')[0]||!Number.isSafeInteger(m.message_id)))return reply(200);
 const reservation=await rpc('ipi_tg_update',{p_update:update.update_id});if(reservation==='done')return reply(200);if(reservation!=='reserved')return reply(503);
 const tg=(method,body)=>telegram(token,method,body);
 const send=(text,markup)=>tg('sendMessage',{chat_id:admin,text,...(markup?{reply_markup:markup}:{})});
 const done=async()=>{await rpc('ipi_tg_update',{p_update:update.update_id,p_done:true});return reply(200);};
 if(!q){const command=String(m.text||'').trim().split(/\s/)[0].split('@')[0];
 if(['/pesanan','/orders'].includes(command)){const orders=await rpc('ipi_tg_orders',{});if(!orders.length)await send('Tidak ada pesanan yang menunggu pemeriksaan atau pengiriman.');for(const o of orders)await send(short(o)+'\nStatus: '+(o.payment_status==='pending'?'Menunggu pemeriksaan':'Disetujui · belum dikirim'),orderButtons(o.order_id,o.payment_status,Boolean(o.delivered_at)));}
 else if(['/start','/help'].includes(command))await send('Admin pesanan IPI Digital aktif.\n\nKetik /pesanan untuk melihat 5 pesanan terbaru yang perlu diperiksa/dikirim. Gunakan tombol pada laporan, lalu konfirmasi terakhir setelah memeriksa dana masuk. Jika nominal berbeda dari tagihan, proses melalui admin website.');
 return await done();}
 if(typeof q.id!=='string'||q.id.length>200)return await done();
 try{await tg('answerCallbackQuery',{callback_query_id:q.id,text:'Memeriksa pesanan…'});}catch{}
 const match=/^ip1:([aertyc]):([a-f0-9-]{36})$/i.exec(q.data||'');if(!match||!uuid(match[2]))return await done();
 const [,code,id]=match;
 if(['a','e','r','t'].includes(code)){
 const action={a:'approve',e:'approve_send',r:'reject',t:'retry_email'}[code];
 const result=await rpc('ipi_tg_intent',{p_id:id,p_action:action,p_admin:admin,p_chat:admin,p_message:m.message_id});
 if(result.error){await send(failures[result.error]||'Pesanan belum dapat diproses. Periksa admin website.');return await done();}
 const label={a:'Konfirmasi pembayaran saja',e:'Konfirmasi pembayaran & kirim email',r:'Tolak bukti pembayaran',t:'Kirim / coba ulang email produk'}[code];
 const wording=code==='r'?'Pastikan bukti pembayaran ini memang perlu ditolak.':code==='t'?'Kirim teks produk ke email pembeli sesuai pesanan?':'Saya sudah memeriksa dana masuk '+amount(result.order)+' dan nominalnya sesuai. Jika nominal diterima berbeda, batalkan dan gunakan admin website.';
 await send(label+'\n\n'+short(result.order)+'\n\n'+wording+'\n\nKonfirmasi berlaku 5 menit.',{inline_keyboard:[[{text:'Ya, '+(code==='r'?'tolak bukti':'lanjutkan'),callback_data:'ip1:y:'+result.id},{text:'Batal',callback_data:'ip1:c:'+result.id}],[{text:'Buka admin website',url:adminUrl}]]});
 return await done();}
 if(!['y','c'].includes(code))return await done();
 const result=await rpc('ipi_tg_confirm',{p_id:id,p_admin:admin,p_chat:admin,p_cancel:code==='c'});
 if(result.error){await send(failures[result.error]||'Perubahan belum tersimpan. Periksa admin website.');return await done();}
 if(result.state==='cancelled'){await tg('editMessageText',{chat_id:admin,message_id:m.message_id,text:'Dibatalkan. Status pembayaran tidak diubah.',reply_markup:{inline_keyboard:[]}});return await done();}
 let o=result.order,text;
 if(result.state==='email'){
 const r=await sendOrderEmail({id:o.order_id,version:o.version});
 text=short(o)+'\n\nPembayaran: DISETUJUI\nEmail: '+(r.body?.delivery?.state==='accepted'?'DITERIMA RESEND':r.body?.delivery?.state==='busy'?'SEDANG DIPROSES':'BELUM TERKONFIRMASI')+'\n'+(r.body?.delivery?.message||r.body?.message||'Periksa status terakhir di admin.');
 const latest=await rpc('ipi_shop_admin_order',{p_id:o.order_id});o=latest?.order||o;
 }else text=short(o)+'\n\nStatus: '+(o.payment_status==='paid'?'PEMBAYARAN DISETUJUI · pengiriman manual':o.payment_status==='rejected'?'BUKTI DITOLAK':o.payment_status.toUpperCase())+(result.state==='already'?'\nTindakan ini sudah diproses sebelumnya.':'');
 await tg('editMessageText',{chat_id:admin,message_id:m.message_id,text,reply_markup:orderButtons(o.order_id,o.payment_status,Boolean(o.delivered_at))});
 if(result.source_message_id&&result.source_message_id!==m.message_id)try{await tg('editMessageReplyMarkup',{chat_id:admin,message_id:result.source_message_id,reply_markup:orderButtons(o.order_id,o.payment_status,Boolean(o.delivered_at))});}catch{}
 return await done();
 }catch{return reply(503);}
 };
}
