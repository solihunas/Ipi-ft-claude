import{testContext}from'./ops-mode.mjs';
const ORIGINS = new Set(['https://www.ipi-digital.com','https://ipi-digital.com','https://solihunas.github.io']);
export const METHODS = {
  "dana": {
    "name": "DANA",
    "number": "083876123080",
    "holder": "Ardikuntoro",
    "type": "bank"
  },
  "seabank": {
    "name": "SeaBank",
    "number": "901170990455",
    "holder": "Solihun Adi Saputra",
    "type": "bank"
  },
  "qris": {
    "name": "QRIS",
    "number": "",
    "holder": "JASA IPI DIGITAL",
    "type": "qris"
  },
  "usdt-trc20": {
    "name": "TRON (TRC20)",
    "number": "TNtBj4CQnnCFxzjcR2rcT4QjHwZTkXU86L",
    "holder": "USDT",
    "type": "crypto"
  },
  "usdt-erc20": {
    "name": "Ethereum (ERC20)",
    "number": "0xa564779c5893d953813e0bd42bf6e599056931d8",
    "holder": "USDT",
    "type": "crypto"
  },
  "usdt-arb": {
    "name": "Arbitrum One (USDT0)",
    "number": "0xa564779c5893d953813e0bd42bf6e599056931d8",
    "holder": "USDT",
    "type": "crypto"
  },
  "usdt-poly": {
    "name": "Polygon (USDT0)",
    "number": "0xa564779c5893d953813e0bd42bf6e599056931d8",
    "holder": "USDT",
    "type": "crypto"
  }
};
const MAX_FILE = 5 * 1024 * 1024;
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof value==='string'?new TextEncoder().encode(value):value))).map(x=>x.toString(16).padStart(2,'0')).join('');
const rp = n => 'Rp '+n.toLocaleString('id-ID');
export function imageType(b) {
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if([137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return 'image/png';
 if(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')return 'image/webp';
 return null;
}
// Dependency injection allows tests to exercise the exact production handler.
export function createHandler({catalog,rpc,telegram,storeReceipt}) {
 return async req => {
  const origin=req.headers.get('origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
   'Access-Control-Allow-Origin':ORIGINS.has(origin)?origin:'https://www.ipi-digital.com',
   'Access-Control-Allow-Headers':'authorization,apikey,content-type',
   'Access-Control-Allow-Methods':'POST,OPTIONS'};
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
  if(!ORIGINS.has(origin))return reply(403,{ok:false,message:'Asal permintaan tidak diizinkan.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{ok:false,message:'Gunakan POST.'});
  let orderId,reserved=false,attempted=false,orderSaved=false;
  try {
   if(Number(req.headers.get('content-length')||0)>MAX_FILE+16000)return reply(413,{ok:false,message:'File terlalu besar.'});
   // Enforce the limit while streaming, including requests without Content-Length.
   const reader=req.body?.getReader(); if(!reader)return reply(400,{ok:false,message:'Form kosong.'});
   const chunks=[];let size=0;
   while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;
    if(size>MAX_FILE+16000){await reader.cancel();return reply(413,{ok:false,message:'File terlalu besar.'});}chunks.push(value);}
   const form=await new Response(new Blob(chunks),{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData();
   const raw=form.get('order');if(typeof raw!=='string'||raw.length>2400)throw new Error('invalid');
   const o=JSON.parse(raw);
   const product=Object.hasOwn(catalog,o.pid)?catalog[o.pid]:null;
   const method=Object.hasOwn(METHODS,o.method)?METHODS[o.method]:null;
   const validText=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
   if(!product||!method||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(o.orderId)||
     !Number.isInteger(o.uniqueCode)||o.uniqueCode<100||o.uniqueCode>999||
     !validText(o.nama,2,80)||!validText(o.contact,5,100)||!validText(o.pesan,0,180))throw new Error('invalid');
   const email=o.contact.trim(),whatsapp=o.whatsapp===undefined?'':o.whatsapp;
   if(!/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email))return reply(400,{ok:false,message:'Email pembeli wajib diisi dengan alamat email yang valid. Nomor WhatsApp hanya boleh di kolom WhatsApp opsional.'});
   if(!validText(whatsapp,0,25)||(whatsapp.trim()!==''&&(!/^\+?[0-9 ()-]{8,25}$/.test(whatsapp.trim())||whatsapp.replace(/\D/g,'').length<8||whatsapp.replace(/\D/g,'').length>15)))return reply(400,{ok:false,message:'Nomor WhatsApp tidak valid. Isi 8–15 digit atau kosongkan kolom opsional ini.'});
   let test;try{test=await testContext(o.test_token,rpc);}catch{return reply(403,{ok:false,message:'Mode Uji tidak valid atau sudah berakhir. Perbarui dari admin, atau keluar Mode Uji sebelum melanjutkan.'});}
   const file=form.get('receipt');if(!(file instanceof Blob)||file.size===0||file.size>MAX_FILE)throw new Error('invalid');
   const bytes=new Uint8Array(await file.arrayBuffer());const type=imageType(bytes);
   if(!type||file.type!==type)throw new Error('invalid');
   // Prices, product names, destination and chat ID never come from the caller.
   const normalized={orderId:o.orderId,pid:String(o.pid),uniqueCode:o.uniqueCode,nama:o.nama.trim(),contact:o.contact.trim(),pesan:o.pesan.trim(),method:o.method};
   if(whatsapp.trim())normalized.whatsapp=whatsapp.trim();
   if(test)normalized.test_session=test.id;
   const fingerprint=await hash(JSON.stringify(normalized)+await hash(bytes));
   const config=await rpc('ipi_shop_config',{});
   const token=config?.ipi_shop_telegram_token,chat=config?.ipi_shop_telegram_chat;
   if(!token||!chat)return reply(503,{ok:false,message:'Layanan pembayaran belum siap. Hubungi admin.'});
   const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
   const state=await rpc('ipi_shop_reserve',{p_order_id:o.orderId,p_payload_hash:fingerprint,p_ip_hash:await hash(token+'|'+ip)});
   orderId=o.orderId;
   if(state==='sent')return reply(200,{ok:true,orderId});
   if(state==='limited')return reply(429,{ok:false,message:'Terlalu banyak kiriman. Tunggu 15 menit atau hubungi admin.'});
   if(state!=='reserved')return reply(409,{ok:false,message:state==='conflict'?'Rincian pesanan berubah. Hubungi admin untuk memastikan bukti sebelumnya.':'Bukti sedang diproses atau statusnya belum pasti. Hubungi admin sebelum mengirim ulang.'});
   reserved=true;
   const caption=[
    test?'🧪 [UJI INTERNAL] PESANAN — IPI Digital':'🛒 PESANAN BARU — IPI Digital','🧾 ID: '+orderId,
    '📦 Produk: '+product.name,'👤 Nama: '+normalized.nama,'📧 Email: '+normalized.contact,
    normalized.whatsapp?'📱 WhatsApp (opsional): '+normalized.whatsapp:'',
    '💳 Metode: '+method.name+' — '+method.number+' (a.n. '+method.holder+')',
    '💰 Total: '+(method.type==='crypto'?Math.round(product.price/12000)+' USDT':rp(product.price+o.uniqueCode)+' (kode #'+o.uniqueCode+')'),
    normalized.pesan?'📝 Catatan: '+normalized.pesan:'',
    '🕐 '+new Date().toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}),
    'Status: MENUNGGU VERIFIKASI ADMIN'
   ].filter(Boolean).join('\n');
   if(caption.length>1024)throw new Error('invalid');
   const out=new FormData();out.append('chat_id',chat);out.append('caption',caption);
   out.append('reply_markup',JSON.stringify({inline_keyboard:[[{text:'✅ Konfirmasi saja',callback_data:'ip1:a:'+orderId}],[{text:'📧 Konfirmasi & kirim email',callback_data:'ip1:e:'+orderId},{text:'❌ Tolak bukti',callback_data:'ip1:r:'+orderId}],[{text:'Buka admin website',url:'https://ipi-digital.com/admin.html#orders'}]]}));
   out.append('document',new Blob([bytes],{type}),'bukti-'+orderId+'.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type]));
   const extension=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type]);
   const receiptPath=orderId+'.'+extension;
   await storeReceipt(receiptPath,bytes,type);
   await rpc('ipi_shop_record_order',{p_order:{
    order_id:orderId,product_id:String(o.pid),product_name:product.name,
    customer_name:normalized.nama,contact:normalized.contact,whatsapp:normalized.whatsapp||'',note:normalized.pesan,
    method:{...method,id:o.method},currency:method.type==='crypto'?'USDT':'IDR',
    expected_amount:method.type==='crypto'?Math.round(product.price/12000):product.price+o.uniqueCode,
    receipt_path:receiptPath,is_test:Boolean(test),data_class:test?'test':'real',test_recipient:test?.recipient||''
   }});
   orderSaved=true;
   attempted=true;
   const result=await telegram(token,out);
   if(!result.ok){
    await rpc('ipi_shop_notification',{p_order_id:orderId,p_state:'failed'});
    await rpc('ipi_shop_finish',{p_order_id:orderId,p_state:'sent'});
    reserved=false;
    return reply(200,{ok:true,orderId,notificationDelivered:false});
   }
   await rpc('ipi_shop_notification',{p_order_id:orderId,p_state:'sent'});
   await rpc('ipi_shop_finish',{p_order_id:orderId,p_state:'sent'});
   return reply(200,{ok:true,orderId,notificationDelivered:true});
  } catch(e) {
   if(orderSaved){
    try{await rpc('ipi_shop_notification',{p_order_id:orderId,p_state:'unknown'});await rpc('ipi_shop_finish',{p_order_id:orderId,p_state:'sent'});}catch{}
    return reply(200,{ok:true,orderId,notificationDelivered:false});
   }
   if(reserved){try{await rpc('ipi_shop_finish',{p_order_id:orderId,p_state:attempted?'unknown':'failed'});}catch{}}
   // Never return upstream errors: Telegram URLs contain the bot token.
   return reply(e?.message==='invalid'?400:503,{ok:false,message:e?.message==='invalid'?'Periksa nama, kontak, catatan (maks. 180 karakter), dan gambar bukti (JPG/PNG/WebP, maks. 5 MB).':'Pengiriman belum terkonfirmasi. Hubungi admin sebelum mengirim ulang. Pembayaran tidak perlu diulang.'});
  }
 };
}
