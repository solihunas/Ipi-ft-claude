(()=>{'use strict';
window.IPIAdminMail={init({api}){
 const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let data=null,current='',initialized=false,loading=false;const drafts=new Map();
 const status=(id,text,state='info')=>{const el=$(id);el.hidden=!text;el.textContent=text;el.className='ai-feedback '+state;};
 function stash(){if(current&&data)drafts.set(current,{subject:$('mailSubject').value,body:$('mailBody').value,enabled:$('mailTemplateEnabled').checked});}
 function template(){const t=drafts.get(current)||data.templates.find(t=>t.product_id===current);$('mailSubject').value=t?.subject||'';$('mailBody').value=t?.body||'';$('mailTemplateEnabled').checked=t?.enabled||false;status('mailTemplateStatus','');preview();}
 function preview(){const values={customer_name:'Alex',product_name:data?.products.find(p=>p.id===current)?.name||'Product',order_id:'EXAMPLE-ORDER'};const fill=s=>s.replace(/\{(customer_name|product_name|order_id)\}/g,(_,k)=>values[k]);$('mailPreviewSubject').textContent=fill($('mailSubject').value);$('mailPreviewBody').textContent=fill($('mailBody').value);}
 async function load(){if(loading)return;loading=true;status('mailNotice','Memuat pengiriman…');
 try{data=(await api('mail_get')).mail;initialized=true;$('mailEnabled').checked=data.settings.enabled;$('mailReplyTo').value=data.settings.reply_to;$('mailState').textContent=(data.key_configured?'API key tersimpan':'API key belum diisi')+' · '+(data.settings.enabled?'pengiriman aktif':'pengiriman dijeda');$('mailProduct').innerHTML=data.products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.id+' · '+p.name)+'</option>').join('');if(!current)current=data.products[0]?.id||'';$('mailProduct').value=current;template();status('mailNotice','');
 }catch(e){status('mailNotice',e.message,'error');}finally{loading=false;}}
 async function save(button,id,task){const label=button.textContent;button.disabled=true;button.textContent='Memproses…';status(id,'Memproses…');try{const r=await task();status(id,r.message||'✓ Tersimpan.',r.feedbackState||'success');}catch(e){status(id,e.message,'error');}finally{button.disabled=false;button.textContent=label;}}
 $('mailSettingsForm').addEventListener('submit',e=>{e.preventDefault();if(!data)return;save(e.submitter,'mailSettingsStatus',async()=>{const r=await api('mail_settings',{version:data.settings.version,enabled:$('mailEnabled').checked,reply_to:$('mailReplyTo').value.trim()});data.settings.version++;data.settings.enabled=$('mailEnabled').checked;data.settings.reply_to=$('mailReplyTo').value.trim();$('mailState').textContent=(data.key_configured?'API key tersimpan':'API key belum diisi')+' · '+(data.settings.enabled?'pengiriman aktif':'pengiriman dijeda');return r;});});
 $('mailKeyForm').addEventListener('submit',e=>{e.preventDefault();save(e.submitter,'mailKeyStatus',async()=>{try{const r=await api('mail_key',{key:$('mailKey').value.trim()});if(data){data.key_configured=true;$('mailState').textContent='API key tersimpan · '+(data.settings.enabled?'pengiriman aktif':'pengiriman dijeda');}return r;}finally{$('mailKey').value='';}});});
 $('mailTemplateForm').addEventListener('submit',e=>{e.preventDefault();if(!data)return;const product=current;stash();const t=data.templates.find(t=>t.product_id===product),draft={...drafts.get(product)};save(e.submitter,'mailTemplateStatus',async()=>{const r=await api('mail_template',{product_id:product,version:t.version,...draft});Object.assign(t,draft,{version:t.version+1});drafts.delete(product);return r;});});
 $('mailProduct').addEventListener('change',()=>{stash();current=$('mailProduct').value;template();});
 ['mailSubject','mailBody'].forEach(id=>$(id).addEventListener('input',preview));
 $('mailReload').addEventListener('click',()=>{stash();load();});
 let testId=null;
 $('mailTestForm').addEventListener('submit',e=>{e.preventDefault();if(!testId)testId=crypto.randomUUID();const id=testId;save(e.submitter,'mailTestStatus',async()=>{const r=await api('mail_test',{id,to:$('mailTestTo').value.trim()});status('mailTestStatus',r.delivery.message,r.delivery.state==='accepted'?'success':'warning');if(r.delivery.state==='accepted')testId=null;return {message:r.delivery.message,feedbackState:r.delivery.state==='accepted'?'success':'warning'};});});
 $('mailTestTo').addEventListener('input',()=>{testId=null;});
 return {load,ensure(){if(!initialized)load();}};
}};
})();
