(()=>{'use strict';
window.IPIAdminAI={init({api}){
 const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let data=null,editing=null,loading=false,initialized=false;
 const notice=text=>{$('aiNotice').textContent=text;$('aiNotice').hidden=!text;};
 function clear(){editing=null;$('aiKnowledgeForm').reset();$('aiEntryTitle').textContent='Tambah pengetahuan';$('aiQuestion').focus();}
 function edit(row){editing=row;$('aiQuestion').value=row.question;$('aiKeywords').value=row.keywords;$('aiAnswer').value=row.answer;$('aiKind').value=row.kind;$('aiPublished').checked=row.published;$('aiEntryTitle').textContent='Edit pengetahuan';$('aiKnowledgeForm').scrollIntoView({block:'center'});$('aiQuestion').focus();}
 async function load(){if(loading)return;loading=true;
 try{const result=await api('ai_get');data=result.assistant;initialized=true;const s=data.settings;
 $('aiEnabled').checked=s.enabled;$('aiDoctrine').value=s.doctrine;$('aiDaily').value=s.daily_limit;$('aiMonthly').value=s.monthly_limit;
 $('aiState').textContent=data.key_configured?(s.enabled?'DeepSeek aktif':'DeepSeek dijeda · FAQ tetap tersedia'):'API key belum diisi · FAQ/panduan resmi tetap tersedia';
 $('aiUsage').textContent='Permintaan DeepSeek: '+data.usage.today+'/'+s.daily_limit+' hari ini · '+data.usage.month+'/'+s.monthly_limit+' bulan ini (WIB). Batas ini menghitung panggilan, termasuk percobaan gagal; bukan nominal tagihan.';
 $('aiEntryList').innerHTML=data.entries.map(e=>'<article class="ai-entry"><div><strong>'+esc(e.question)+'</strong><small>'+esc(e.kind==='faq'?'FAQ':'Panduan')+' · '+(e.archived?'Diarsipkan':e.published?'Terbit':'Draf')+'</small></div><div><button type="button" data-ai-edit="'+esc(e.id)+'">Edit</button> <button type="button" data-ai-archive="'+esc(e.id)+'">'+(e.archived?'Pulihkan':'Arsipkan')+'</button></div></article>').join('')||'<p class="empty">Belum ada pengetahuan.</p>';
 $('aiUnanswered').innerHTML=data.unanswered.map((e,i)=>'<article class="ai-entry"><div><strong>'+esc(e.question)+'</strong><small>'+esc(new Date(e.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}))+'</small></div><button type="button" data-ai-question="'+i+'">Jadikan draf</button></article>').join('')||'<p class="empty">Belum ada pertanyaan yang perlu dilengkapi.</p>';
 }catch(e){notice(e.message);}finally{loading=false;}
 }
 async function save(button,task,successMessage='Tersimpan. Perubahan terbit dipakai pada pertanyaan berikutnya.'){button.disabled=true;notice('');try{await task();await load();notice(successMessage);}catch(e){notice(e.message);}finally{button.disabled=false;}}
 $('aiReload').addEventListener('click',()=>load());
 $('aiSettingsForm').addEventListener('submit',e=>{e.preventDefault();if(!data)return;save(e.submitter,()=>api('ai_settings',{version:data.settings.version,enabled:$('aiEnabled').checked,doctrine:$('aiDoctrine').value,daily_limit:Number($('aiDaily').value),monthly_limit:Number($('aiMonthly').value)}));});
 $('aiKeyForm').addEventListener('submit',e=>{e.preventDefault();save(e.submitter,async()=>{const key=$('aiKey').value.trim();try{await api('ai_key',{key});}finally{$('aiKey').value='';}},'API key tersimpan. Centang Aktifkan jawaban DeepSeek, lalu klik Simpan doktrin & batas.');});
 $('aiKnowledgeForm').addEventListener('submit',e=>{e.preventDefault();save(e.submitter,async()=>{await api('ai_save',{id:editing?.id,version:editing?.version,question:$('aiQuestion').value,keywords:$('aiKeywords').value,answer:$('aiAnswer').value,kind:$('aiKind').value,published:$('aiPublished').checked});clear();});});
 $('aiCancelEdit').addEventListener('click',clear);
 $('aiEntryList').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!data)return;const id=b.dataset.aiEdit||b.dataset.aiArchive,row=data.entries.find(x=>x.id===id);if(!row)return;if(b.dataset.aiEdit)return edit(row);save(b,()=>api('ai_archive',{id,version:row.version,archived:!row.archived}));});
 $('aiUnanswered').addEventListener('click',e=>{const b=e.target.closest('[data-ai-question]');if(!b||!data)return;clear();$('aiQuestion').value=data.unanswered[Number(b.dataset.aiQuestion)].question;$('aiKnowledgeForm').scrollIntoView({block:'center'});$('aiAnswer').focus();});
 return {load,clear,ensure:()=>{if(!initialized)load();}};
}};
})();
