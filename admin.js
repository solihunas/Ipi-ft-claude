(() => {
'use strict';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={pending:'◷ Menunggu pemeriksaan',paid:'✓ Pembayaran disetujui',rejected:'✕ Bukti ditolak',refunded:'↩ Sudah direfund'};
const actions={data_class:'Ubah klasifikasi Asli/Uji',telegram_confirm:'Konfirmasi lewat Telegram',email_accepted:'Email diterima Resend',email_failed:'Email gagal',email_unknown:'Hasil email belum pasti',approve:'Konfirmasi saja',reject:'Tolak bukti',reopen:'Periksa ulang',deliver:'Produk sudah dikirim',undo_delivery:'Batalkan tanda pengiriman',refund:'Catat refund penuh',classify:'Ubah klasifikasi data'};
const money=(n,c='IDR')=>c==='IDR'?'Rp '+Number(n).toLocaleString('id-ID',{maximumFractionDigits:0}):Number(n).toLocaleString('id-ID',{maximumFractionDigits:2})+' USDT';
const date=s=>s?new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB':'—';
const savedSession=window.IPIAdminSession.create();
let token=savedSession.read(),challenge=savedSession.getChallenge(),period='30',page=1,data=null,current=null,receiptUrl=null,loadId=0;
const endpoint=window.IPI_PAYMENT.endpoint.replace(/\/ipi-payment$/,'/ipi-shop-admin');
const opsAdmin=window.IPIAdminOps?window.IPIAdminOps.init({api,confirm:confirmChange,onChange:()=>load().catch(e=>message('notice',e.message))}):null;
const mailAdmin=window.IPIAdminMail?window.IPIAdminMail.init({api}):null;
const assistantAdmin=window.IPIAdminAI?window.IPIAdminAI.init({api,confirm:confirmChange,onDataChange:()=>opsAdmin?.load()}):null;
function message(id,text){$(id).textContent=text;$(id).hidden=!text;}
function sessionScreen(inside){$('login').hidden=inside;$('workspace').hidden=!inside;}
async function api(action,fields={},binary=false){
 const headers={Authorization:'Bearer '+window.IPI_PAYMENT.anonKey,'Content-Type':'application/json'};
 if(token)headers['x-admin-session']=token;
 let response;
 try{response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(45000)});}
 catch{throw new Error('Tidak dapat terhubung ke layanan. Periksa koneksi atau gunakan jaringan lain. Jangan ulangi transfer.');}
 if(binary&&response.ok)return response.blob();
 const result=await response.json().catch(()=>({message:'Respons layanan tidak dapat dibaca.'}));
 if(!response.ok||!result.ok){
  if(response.status===401&&token){token='';savedSession.clear();data=null;current=null;loadId++;sessionScreen(false);if($('detail').open)$('detail').close();}
  throw new Error(result.message||'Permintaan belum berhasil.');
 }
 return result;
}
function range(){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 const start=new Date(p.year+'-'+p.month+'-'+p.day+'T00:00:00+07:00');
 const until=new Date(+start+86400000);
 const from=period==='all'?new Date('2020-01-01T00:00:00+07:00'):new Date(+start-(period==='today'?0:Number(period)-1)*86400000);
 return {from:from.toISOString(),until:until.toISOString()};
}
async function runButton(button,task,errorId='notice'){
 const text=button.textContent;button.disabled=true;button.textContent='Memproses…';
 try{message(errorId,'');await task();}catch(error){message(errorId,error.message);}finally{button.disabled=false;button.textContent=text;}
}

function renderTraffic(a){
 const total=a.totals;
 $('trafficVisitors').textContent=total.visitors;$('trafficViews').textContent=total.views;$('trafficSessions').textContent=total.sessions;$('trafficClicks').textContent=total.group_clicks;
 const groups={challenge:'Challenge & Prompt Gratis',signaler:'Free AI Signaler'};
 const places={floating:'Tombol mengambang',navigation:'Navigasi',hero:'Bagian pembuka',community:'Kartu komunitas',footer:'Footer',other:'Tautan lainnya'};
 const names={'1':'Prompt AI Neurobro','2':'Data & Doktrin AI','3':'Claude Sniper Entry','4':'EA MT5','4a':'EA Martingale','4b':'EA Breakout','5':'Indikator TradingView XAU','6':'Autotrade N8N'};
 function pageName(key){if(key==='home')return 'Beranda';if(key==='success')return 'Bukti tersimpan';const [type,id]=key.split('-');return (type==='product'?'Produk · ':'Pembayaran · ')+(names[id]||id);}
 const empty='<p class="empty">Belum ada data pada periode ini.</p>';
 const row=(title,detail,value)=>'<div class="product-row"><div><strong>'+esc(title)+'</strong><span>'+esc(detail)+'</span></div><strong class="amount">'+esc(value)+'</strong></div>';
 $('trafficGroups').innerHTML=Object.keys(groups).map(key=>{const g=a.groups.find(x=>x.group_id===key)||{views:0,clicks:0,unique_clickers:0};return row(groups[key],g.views+' tampilan · '+g.unique_clickers+' browser mengklik',g.clicks+' klik');}).join('');
 $('trafficPages').innerHTML=a.pages.length?a.pages.map(x=>row(pageName(x.page),x.visitors+' browser',x.views+' view')).join(''):empty;
 $('trafficSources').innerHTML=a.sources.length?a.sources.map(x=>row(x.source==='direct'?'Langsung / tidak diketahui':x.source,x.visitors+' browser',x.views+' view')).join(''):empty;
 $('trafficPlacements').innerHTML=a.placements.length?a.placements.map(x=>row(places[x.placement]||'Lainnya',groups[x.group_id]||x.group_id,x.clicks+' klik')).join(''):empty;
}

function renderChart(){
 const currency=$('chartCurrency').value,rows=data.daily.filter(x=>x.currency===currency).slice(-30);
 if(!rows.length){$('chart').innerHTML='<p class="empty">Belum ada pembayaran disetujui pada periode ini.</p>';return;}
 const max=Math.max(...rows.map(x=>Number(x.amount)),1);
 $('chart').innerHTML=rows.map(x=>'<div class="bar-group"><div class="bar" style="height:'+Math.max(2,Math.round(Number(x.amount)/max*155))+'px" role="img" aria-label="'+esc(x.day+': '+money(x.amount,currency))+'" title="'+esc(x.day+' · '+money(x.amount,currency))+'"></div><span class="bar-label">'+esc(x.day.slice(5))+'</span></div>').join('');
}
function render(){
 const s=data.summary;
 for(const c of s.currencies){
 const id=c.currency==='IDR'?'idr':'usdt';$(id).textContent=money(c.gross,c.currency);
 $(id+'Refund').textContent='Refund '+money(c.refunds,c.currency)+' · Setelah refund '+money(Number(c.gross)-Number(c.refunds),c.currency);
 }
 $('submitted').textContent=s.submitted;$('approved').textContent=s.approved+' pembayaran disetujui';
 $('pending').textContent=s.pending;$('undelivered').textContent=s.undelivered+' belum dikirim · semua waktu';
 message('reviewNotice',s.review_orders?s.review_orders+' pesanan perlu ditinjau. Statistik utama hanya menghitung data Asli. Buka Data & Mode Uji untuk menandai.':'');
 $('testNotice').hidden=!$('includeTests').checked;
 $('updated').textContent='Diperbarui '+date(new Date().toISOString())+' · '+s.test_orders+' pesanan uji dalam periode ini';
 $('products').innerHTML=data.products.length?data.products.map(p=>'<div class="product-row"><div><strong>'+esc(p.product_name)+'</strong><span>'+Number(p.count)+' penjualan</span></div><strong class="amount">'+esc(money(p.amount,p.currency))+'</strong></div>').join(''):'<p class="empty">Belum ada penjualan terverifikasi.</p>';
 renderChart();
 $('orderList').innerHTML=data.orders.length?data.orders.map(o=>'<article class="order-row"><div><strong>'+esc(o.customer_name)+(o.is_test?' <span class="test-tag">[DATA UJI]</span>':o.data_class==='unreviewed'?' <span class="test-tag">[PERLU DITINJAU]</span>':'')+'</strong><small>'+esc(o.product_name)+'</small><small>'+esc(date(o.submitted_at))+' · #'+esc(o.order_id.slice(0,8))+'</small></div><div class="contact-cell"><strong>'+esc(o.contact)+'</strong><small>'+esc(o.method.name)+'</small></div><div class="status-cell"><strong>'+esc(money(o.expected_amount,o.currency))+'</strong><span class="badge '+esc(o.payment_status)+'">'+esc(labels[o.payment_status])+'</span>'+(o.payment_status==='paid'?'<small>'+(o.delivered_at?'✓ Produk sudah dikirim':'◷ Produk belum dikirim')+'</small>':'')+(o.notification_status!=='sent'?'<small>Telegram: '+esc(o.notification_status)+'</small>':'')+'</div><button class="order-button" data-order="'+esc(o.order_id)+'">Detail →</button></article>').join(''):'<p class="empty">Tidak ada pesanan sesuai filter. Pesanan baru akan tampil setelah bukti tersimpan.</p>';
 $('pageInfo').textContent='Halaman '+page+' · '+data.total+' pesanan';
 $('prev').disabled=page<=1;$('next').disabled=page*data.page_size>=data.total;
}
async function load(){
 const id=++loadId;message('notice','');
 const result=await api('dashboard',{...range(),status:$('status').value,search:$('search').value.trim(),tests:$('includeTests').checked,page});
 if(id!==loadId||!token)return;data=result;sessionScreen(true);render();
 if(assistantAdmin)assistantAdmin.ensure();if(mailAdmin)mailAdmin.ensure();if(opsAdmin)opsAdmin.ensure();
 try{const traffic=await api('analytics',range());if(id===loadId&&token){renderTraffic(traffic.analytics);message('trafficError','');}}catch(error){if(id===loadId&&token)message('trafficError',error.message);}
}
async function openOrder(id){
 message('detailError','');message('detailMailStatus','');const result=await api('order',{id});current=result.order;
 if(receiptUrl){URL.revokeObjectURL(receiptUrl);receiptUrl=null;}
 const o=current;const mail=result.email;const emailLabels={prepared:'Sedia dikirim',sending:'Sedang diproses',accepted:'Diterima Resend',failed:'Gagal',unknown:'Belum pasti'}; $('detailTitle').textContent=o.product_name;
 $('detailBody').innerHTML='<span class="badge '+esc(o.payment_status)+'">'+esc(labels[o.payment_status])+'</span>'+(o.is_test?' <span class="badge">DATA UJI</span>':o.data_class==='unreviewed'?' <span class="badge">PERLU DITINJAU</span>':'')+
 '<dl class="detail-grid"><dt>ID pesanan</dt><dd>'+esc(o.order_id)+'</dd><dt>Pelanggan</dt><dd>'+esc(o.customer_name)+'</dd><dt>Kontak</dt><dd>'+esc(o.contact)+'</dd>'+(o.whatsapp?'<dt>WhatsApp (opsional)</dt><dd>'+esc(o.whatsapp)+'</dd>':'')+'<dt>Nominal tagihan</dt><dd>'+esc(money(o.expected_amount,o.currency))+'</dd><dt>Diterima</dt><dd>'+(o.received_amount?esc(money(o.received_amount,o.currency)):'Belum diverifikasi')+'</dd><dt>Metode</dt><dd>'+esc(o.method.name+' '+o.method.number+' · '+o.method.holder)+'</dd><dt>Bukti masuk</dt><dd>'+esc(date(o.submitted_at))+'</dd><dt>Disetujui</dt><dd>'+esc(date(o.verified_at))+'</dd><dt>Produk dikirim</dt><dd>'+esc(date(o.delivered_at))+'</dd><dt>Refund dicatat</dt><dd>'+esc(date(o.refunded_at))+'</dd><dt>Notifikasi Telegram</dt><dd>'+esc(o.notification_status)+'</dd></dl>'+
 (o.note?'<p class="detail-note">'+esc(o.note)+'</p>':'')+
 '<div class="mail-order-status"><strong>Pengiriman email: '+esc(mail?emailLabels[mail.state]||mail.state:'Belum dikirim')+'</strong>'+(mail?'<p class="muted">'+esc(mail.recipient)+' · '+esc(mail.message||'')+'</p>':'<p class="muted">Konfirmasi saja tetap tersedia untuk pengiriman manual.</p>')+'</div>'+
 '<button id="viewReceipt">Lihat bukti pembayaran</button><div id="receiptContainer"></div>'+
 (o.payment_status==='pending'?'<div class="amount-input"><label for="receivedAmount">Nominal yang benar-benar sudah diterima ('+esc(o.currency)+')</label><input type="number" id="receivedAmount" min="0.01" max="999999999999" step="'+(o.currency==='IDR'?'1':'0.01')+'" value="'+Number(o.expected_amount)+'"></div>':'')+
 '<div class="admin-actions">'+(o.payment_status==='pending'?'<button class="primary" data-change="approve">✓ Konfirmasi saja</button><button class="primary" data-mail-send="approve">✉ Konfirmasi &amp; kirim email</button><button data-change="reject">✕ Tolak bukti</button>':'')+
 (o.payment_status==='rejected'?'<button data-change="reopen">Periksa ulang</button>':'')+
 (o.payment_status==='paid'?'<button class="primary" data-change="'+(o.delivered_at?'undo_delivery':'deliver')+'">'+(o.delivered_at?'Batalkan tanda pengiriman':'✓ Produk sudah dikirim')+'</button><button data-change="refund">Catat refund penuh</button>':'')+
 (o.payment_status==='paid'&&mail?.state!=='accepted'&&(!o.delivered_at||mail)?'<button data-mail-send="send">✉ '+(mail?'Coba ulang email':'Kirim email produk')+'</button>':'')+
 '<a href="#ops-data" id="reviewDataLink">Tinjau Asli / Uji / Belum diketahui →</a></div>'+
 '<p class="fine">Persetujuan dilakukan setelah memeriksa dana masuk. Konfirmasi saja dan tanda pengiriman manual tidak mengirim email. Konfirmasi & kirim email memakai teks produk yang disimpan. Refund hanya dicatat, tidak mentransfer uang.</p>'+
 '<div class="audit"><h2>Riwayat perubahan</h2>'+(result.audit.length?result.audit.map(a=>'<p>'+esc(date(a.at))+' · '+esc(actions[a.action]||a.action)+'</p>').join(''):'<p>Belum ada perubahan oleh admin.</p>')+'</div>';
 if(!$('detail').open)$('detail').showModal();
}
function confirmChange(title,text){
 $('confirmTitle').textContent=title;$('confirmText').textContent=text;
 return new Promise(resolve=>{$('confirmation').addEventListener('close',()=>resolve($('confirmation').returnValue==='confirm'),{once:true});$('confirmation').showModal();});
}
$('requestCode').addEventListener('click',e=>runButton(e.currentTarget,async()=>{
 const result=await api('login_request');challenge=result.challenge;savedSession.setChallenge(challenge);
 $('codeForm').hidden=false;$('code').focus();message('loginError','');
},'loginError'));
$('codeForm').addEventListener('submit',e=>{e.preventDefault();runButton(e.submitter,async()=>{
 const remember=$('rememberDevice').checked;
 const result=await api('login_verify',{challenge,code:$('code').value.trim(),remember});
 token=result.token;const remembered=savedSession.save(token,result.expires_in,remember);savedSession.clearChallenge();challenge='';$('code').value='';sessionScreen(true);await load();
 if(remember&&!remembered)message('notice','Login berhasil, tetapi aplikasi memblokir penyimpanan permanen. Aktifkan DOM Storage/localStorage dan jangan hapus data WebView saat aplikasi ditutup agar login tetap tersimpan.');
},'loginError');});
$('logout').addEventListener('click',e=>runButton(e.currentTarget,async()=>{await api('logout');token='';savedSession.clear();challenge='';$('codeForm').hidden=true;data=null;current=null;loadId++;sessionScreen(false);}));
$('refresh').addEventListener('click',e=>runButton(e.currentTarget,async()=>{await load();if(location.hash==='#ops-data')await opsAdmin?.load();else if(location.hash==='#mail-delivery')await mailAdmin?.load();else if(location.hash==='#ai-chat-history')await assistantAdmin?.loadHistory();else if(location.hash.startsWith('#ai-'))await assistantAdmin?.load();}));
document.querySelectorAll('[data-period]').forEach(b=>b.addEventListener('click',()=>{period=b.dataset.period;page=1;document.querySelectorAll('[data-period]').forEach(x=>x.classList.toggle('selected',x===b));load().catch(e=>message('notice',e.message));}));
$('filters').addEventListener('submit',e=>{e.preventDefault();page=1;runButton(e.submitter,load);});
$('includeTests').addEventListener('change',()=>{page=1;load().catch(e=>message('notice',e.message));});
$('chartCurrency').addEventListener('change',()=>{if(data)renderChart();});
$('prev').addEventListener('click',()=>{if(page>1){page--;load().catch(e=>message('notice',e.message));}});
$('next').addEventListener('click',()=>{page++;load().catch(e=>message('notice',e.message));});
$('orderList').addEventListener('click',e=>{const b=e.target.closest('[data-order]');if(b)runButton(b,()=>openOrder(b.dataset.order));});
$('closeDetail').addEventListener('click',()=>$('detail').close());
$('detail').addEventListener('close',()=>{if(receiptUrl){URL.revokeObjectURL(receiptUrl);receiptUrl=null;}});
$('detailBody').addEventListener('click',async e=>{
 const b=e.target.closest('button,#reviewDataLink');if(!b)return;
 if(b.id==='reviewDataLink'){$('detail').close();window.IPIAdminRooms.open('ops-data');opsAdmin?.load();return;}
 if(b.dataset.mailSend){
 const o=current,approve=b.dataset.mailSend==='approve',amount=approve?Number($('receivedAmount').value):null;
 if(approve&&(!Number.isFinite(amount)||amount<=0))return message('detailError','Masukkan nominal yang benar-benar diterima.');
 if(!await confirmChange(approve?'Konfirmasi & kirim email':'Kirim / coba ulang email',(approve?'Saya sudah memeriksa dana masuk '+money(amount,o.currency)+'. ':'')+'Kirim teks produk '+o.product_name+' ke '+o.contact+'? Pengiriman menggunakan Resend.'))return;
 return runButton(b,async()=>{const r=await api('mail_send',{id:o.order_id,version:o.version,approve,amount});await openOrder(o.order_id);await load();$('detailMailStatus').className='ai-feedback '+(r.delivery.state==='accepted'?'success':'warning');message('detailMailStatus',r.delivery.message);},'detailError');
 }
 if(b.id==='viewReceipt')return runButton(b,async()=>{
 const blob=await api('receipt',{id:current.order_id},true);
 if(receiptUrl)URL.revokeObjectURL(receiptUrl);receiptUrl=URL.createObjectURL(blob);
 const img=document.createElement('img');img.className='receipt-image';img.src=receiptUrl;img.alt='Bukti pembayaran pesanan '+current.order_id;$('receiptContainer').replaceChildren(img);
 },'detailError');
 if(!b.dataset.change)return;
 const change=b.dataset.change,o=current,amount=change==='approve'?Number($('receivedAmount').value):null;
 if(change==='approve'&&(!Number.isFinite(amount)||amount<=0))return message('detailError','Masukkan nominal yang benar-benar diterima.');
 const wording=change==='approve'?'Saya sudah memeriksa dana masuk sebesar '+money(amount,o.currency)+'. Pesanan ini akan dihitung sebagai penjualan.':change==='refund'?'Catat bahwa seluruh dana '+money(o.received_amount,o.currency)+' sudah kamu kembalikan. Panel hanya mencatat; tidak melakukan transfer.':change==='classify'?'Pesanan akan '+(o.is_test?'dihitung dalam':'dikecualikan dari')+' statistik penjualan nyata.':'Simpan perubahan status: '+actions[change]+'?';
 if(!await confirmChange(actions[change],wording))return;
 runButton(b,async()=>{await api('update',{id:o.order_id,version:o.version,change,amount,test:!o.is_test});await openOrder(o.order_id);await load();},'detailError');
});
$('export').addEventListener('click',()=>{
 if(!data)return;
 const cell=value=>{let v=String(value??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
 const rows=[['Klasifikasi','ID','Waktu masuk WIB','Produk','Nama','Email / kontak lama','WhatsApp opsional','Mata uang','Tagihan','Diterima','Status','Produk dikirim','Data uji'],...data.orders.map(o=>[o.data_class||'unreviewed',o.order_id,date(o.submitted_at),o.product_name,o.customer_name,o.contact,o.whatsapp||'',o.currency,o.expected_amount,o.received_amount,o.payment_status,date(o.delivered_at),o.is_test?'Ya':'Tidak'])];
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='IPI-Pesanan-halaman-'+page+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('codeForm').hidden=!challenge;
addEventListener('storage',event=>{if(event.key===window.IPIAdminSession.deviceKey&&event.newValue===null&&token){token='';savedSession.clear();data=null;current=null;loadId++;if($('detail').open)$('detail').close();sessionScreen(false);}});
if(token){sessionScreen(true);load().catch(e=>message(token?'notice':'loginError',e.message));}else sessionScreen(false);
})();
