/* Navigation only: permissions continue to be checked on every server action. */
(()=>{'use strict';
const rooms=[...document.querySelectorAll('[data-admin-room]')],links=[...document.querySelectorAll('[data-room-link]')],select=document.getElementById('adminRoomSelect'),title=document.getElementById('adminRoomTitle'),period=document.getElementById('adminPeriodBar');
const names={overview:'Ringkasan bisnis','ops-data':'Data & Mode Uji','mail-delivery':'Pengiriman Produk',orders:'Pesanan pelanggan',traffic:'Pengunjung & Grup','ai-support':'Pengetahuan produk','ai-doctrine':'Doktrin & batas AI','ai-connection':'Koneksi DeepSeek','ai-chat-history':'Riwayat chat AI'};
function show(focus=false){const requested=location.hash.slice(1),id=Object.hasOwn(names,requested)?requested:'overview';
 rooms.forEach(room=>{room.hidden=room.id!==id;});links.forEach(link=>{if(link.getAttribute('href')==='#'+id)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
 select.value=id;title.textContent=names[id];period.hidden=!['overview','traffic'].includes(id);document.title=names[id]+' — Admin IPI';document.getElementById('updated').hidden=id.startsWith('ai-')||id==='mail-delivery'||id==='ops-data';
 if(focus){title.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
}
function open(id){if(!Object.hasOwn(names,id))return;if(location.hash==='#'+id)show(true);else {location.hash='#'+id;show(true);}}
window.IPIAdminRooms={open};select.addEventListener('change',()=>open(select.value));window.addEventListener('hashchange',()=>show(true));show();
})();
