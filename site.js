// Retired test mode: clear its browser flag; normal admin login is unchanged.
try { localStorage.removeItem('ipi_test_mode_v1'); } catch {}
/* IPI Lite: one floating link + small first-party analytics, no external tracker. */
(()=>{'use strict';
const groups={challenge:{url:'https://t.me/+HR5R4Z1QCDc5Mzc1',name:'Challenge & Prompt Gratis'},signaler:{url:'https://t.me/aitradesignaler',name:'Free AI Signaler'}};
const button=document.createElement('a');button.id='ipiJoinTelegram';button.className='ipi-telegram-float';button.href=groups.challenge.url;button.target='_blank';button.rel='noopener noreferrer';button.dataset.placement='floating';
button.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.4 3.2 18 20.1c-.3 1.2-1 1.5-2 .9l-5.2-3.9-2.5 2.4c-.3.3-.5.5-1 .5l.4-5.3 9.6-8.7c.4-.4-.1-.6-.6-.3L4.8 13.2-.3 11.6c-1.1-.3-1.1-1.1.2-1.6L20 2.3c.9-.3 1.7.2 1.4.9Z" transform="translate(1 0) scale(.95)"/></svg><span>Join Grup Gratis</span>';
function language(){const en=window.ipiLang&&window.ipiLang.get()==='en';button.querySelector('span').textContent=en?'Join Free Group':'Join Grup Gratis';button.setAttribute('aria-label',en?'Join IPI Digital free Telegram group':'Gabung grup Telegram gratis IPI Digital');}
document.body.appendChild(button);language();document.addEventListener('ipi-lang-change',language);
let visitor,session,source='direct';
const random=()=>crypto.randomUUID();
try{
 if(sessionStorage.getItem('ipi_shop_admin_token')||localStorage.getItem('ipi_shop_admin_remembered_v1')||new URLSearchParams(location.search).get('analytics')==='off'||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1')return;
 const now=Date.now();let saved;try{saved=JSON.parse(localStorage.getItem('ipi_visitor_v1')||'null');}catch{}
 if(!saved||!saved.id||now-saved.at>30*86400000){saved={id:random(),at:now};localStorage.setItem('ipi_visitor_v1',JSON.stringify(saved));}
 visitor=saved.id;session=sessionStorage.getItem('ipi_visit_session');if(!session){session=random();sessionStorage.setItem('ipi_visit_session',session);try{const host=new URL(document.referrer).hostname;if(!['ipi-digital.com','www.ipi-digital.com'].includes(host))source=host;}catch{}sessionStorage.setItem('ipi_visit_source',source);}else source=sessionStorage.getItem('ipi_visit_source')||'direct';
}catch{return;}
const id=new URLSearchParams(location.search).get('id')||'1';
const page=document.body.dataset.page==='home'?'home':document.body.dataset.page==='product'?'product-'+id:document.body.dataset.page==='checkout'?'checkout-'+id:'success';
if(!/^(home|success|product-[1-6]|checkout-([1-6]|4a|4b))$/.test(page))return;
const endpoint='https://tcvxskpcyrxwqsadorgo.supabase.co/functions/v1/ipi-site-events',key='sb_publishable_KAH1Zh4VQx-XwmMQ3Ev_SA_HUW8ZWgA';
let pending=[],sending=false,timer=null;const clickTimes=new Map(),viewed=new Set();
function queue(kind,group='',placement=''){
 pending.push({id:random(),kind,page,group,placement});if(pending.length>30)pending.shift();
 if(!timer)timer=setTimeout(()=>{timer=null;flush();},700);
}
async function flush(){
 if(sending||!pending.length)return;sending=true;const batch=pending.splice(0,10);
 try{await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({key,visitor,session,source,events:batch}),keepalive:true,signal:AbortSignal.timeout(12000)});}catch{/* Analytics never blocks a link or checkout. */}
 finally{sending=false;if(pending.length&&!timer)timer=setTimeout(()=>{timer=null;flush();},700);}
}
function groupFor(a){try{const u=new URL(a.href,location.href);return Object.keys(groups).find(g=>u.origin+u.pathname===groups[g].url);}catch{return null;}}
function placement(a){if(a.dataset.placement==='floating')return 'floating';if(a.closest('.navbar,.mobile-menu'))return 'navigation';if(a.closest('.hero'))return 'hero';if(a.closest('#challenge'))return 'community';if(a.closest('footer'))return 'footer';return 'other';}
function groupView(a){const group=groupFor(a);if(!group||viewed.has(group))return;const storageKey='ipi_group_seen:'+page+':'+group;try{if(sessionStorage.getItem(storageKey)){viewed.add(group);return;}sessionStorage.setItem(storageKey,'1');}catch{}viewed.add(group);queue('group_view',group,placement(a));}
queue('page_view');
const links=[...document.querySelectorAll('a[href]')].filter(groupFor);
if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting&&entry.intersectionRatio>=.5){groupView(entry.target);observer.unobserve(entry.target);}}},{threshold:.5});links.forEach(a=>observer.observe(a));}
else groupView(button);
document.addEventListener('click',event=>{const a=event.target.closest&&event.target.closest('a[href]');if(!a)return;const group=groupFor(a);if(!group)return;const pos=placement(a),identity=group+':'+pos,now=Date.now();if(now-(clickTimes.get(identity)||0)<2000)return;clickTimes.set(identity,now);groupView(a);queue('group_click',group,pos);flush();},true);
addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
})();
