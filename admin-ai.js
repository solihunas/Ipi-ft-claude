(()=>{'use strict';
window.IPIAdminAI={init({api,confirm=async()=>false,onDataChange}){
 const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let data=null,editing=null,loading=false,initialized=false,historyPage=1,historyData=null,historyLoading=false;
 const sourceName={ai:'Jawaban AI',faq:'FAQ',guide:'Panduan',catalog:'Katalog',scope:'Batas bantuan',unanswered:'Perlu ditinjau',fallback:'Jawaban cadangan'};
 const date=s=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'});
 const notice=text=>{$('aiNotice').textContent=text;$('aiNotice').hidden=!text;};
 function feedback(id,text,state='info'){const el=$(id);el.textContent=text;el.hidden=!text;el.className='ai-feedback '+state;}
 function clear(){editing=null;$('aiKnowledgeForm').reset();$('aiEntryTitle').textContent='Tambah pengetahuan';$('aiQuestion').focus();}
 function edit(row){window.IPIAdminRooms?.open('ai-support');editing=row;$('aiQuestion').value=row.question;$('aiKeywords').value=row.keywords;$('aiAnswer').value=row.answer;$('aiKind').value=row.kind;$('aiPublished').checked=row.published;$('aiEntryTitle').textContent='Edit pengetahuan';$('aiKnowledgeForm').scrollIntoView({block:'center'});$('aiQuestion').focus();}
 async function loadHistory(){
 if(historyLoading)return;historyLoading=true;feedback('aiHistoryNotice','Memuat riwayat…');
 try{const result=await api('ai_history',{page:historyPage,search:$('aiHistorySearch').value.trim(),source:$('aiHistorySource').value,class:$('aiHistoryClass').value});historyData=result.history;
 $('aiHistoryRows').innerHTML=historyData.rows.map((r,i)=>'<article class="ai-chat-row"><div class="ai-chat-meta">'+esc(date(r.created_at))+' WIB · '+esc(r.state==='pending'?'Belum selesai':sourceName[r.source]||r.source||'Belum selesai')+' · '+esc(({real:'Pengunjung / produksi',test:'Uji internal',unreviewed:'Belum diketahui'})[r.data_class]||'Belum diketahui')+' · Percakapan '+esc(r.conversation)+'</div><p class="ai-chat-question">'+esc(r.question)+'</p><details><summary>Lihat jawaban</summary><p class="ai-chat-answer">'+esc(r.answer||'Belum ada jawaban tersimpan.')+'</p></details><button type="button" data-ai-history-draft="'+i+'">Jadikan draf pengetahuan</button><div class="ops-actions">'+['real','test','unreviewed'].map(c=>'<button type="button" data-ai-class="'+c+'" data-ai-row="'+i+'">'+({real:'Pengunjung',test:'Uji internal',unreviewed:'Belum diketahui'})[c]+'</button>').join('')+'</div></article>').join('')||'<p class="empty">Tidak ada pertanyaan sesuai filter.</p>';
 $('aiHistoryPage').textContent='Halaman '+historyData.page+' · '+historyData.total+' pesan tersimpan';$('aiHistoryPrev').disabled=historyPage<=1;$('aiHistoryNext').disabled=historyPage*historyData.page_size>=historyData.total;
 feedback('aiHistoryNotice','Diperbarui '+date(new Date())+' WIB. Riwayat mencakup maksimal '+historyData.retention_days+' hari.','success');
 }catch(e){feedback('aiHistoryNotice',e.message,'error');}finally{historyLoading=false;}
 }
 async function load(){if(loading)return;loading=true;
 try{const result=await api('ai_get');data=result.assistant;initialized=true;const s=data.settings;
 $('aiEnabled').checked=s.enabled;$('aiDoctrine').value=s.doctrine;$('aiDaily').value=s.daily_limit;$('aiMonthly').value=s.monthly_limit;
 $('aiState').textContent=data.key_configured?(s.enabled?'DeepSeek aktif · pertanyaan biasa dijawab AI':'DeepSeek dijeda · jawaban cadangan dari panduan'):'API key belum diisi · panduan cadangan tersedia';
 $('aiUsage').textContent='Permintaan DeepSeek: '+data.usage.today+'/'+s.daily_limit+' hari ini · '+data.usage.month+'/'+s.monthly_limit+' bulan ini (WIB). Batas menghitung percobaan, termasuk kegagalan; bukan nominal tagihan.';
 $('aiEntryList').innerHTML=data.entries.map(e=>'<article class="ai-entry"><div><strong>'+esc(e.question)+'</strong><small>'+esc(e.kind==='faq'?'FAQ':'Panduan')+' · '+(e.archived?'Diarsipkan':e.published?'Terbit':'Draf')+'</small></div><div><button type="button" data-ai-edit="'+esc(e.id)+'">Edit</button> <button type="button" data-ai-archive="'+esc(e.id)+'">'+(e.archived?'Pulihkan':'Arsipkan')+'</button></div></article>').join('')||'<p class="empty">Belum ada pengetahuan.</p>';
 $('aiUnanswered').innerHTML=data.unanswered.map((e,i)=>'<article class="ai-entry"><div><strong>'+esc(e.question)+'</strong><small>'+esc(date(e.created_at))+' WIB</small></div><button type="button" data-ai-question="'+i+'">Jadikan draf</button></article>').join('')||'<p class="empty">Tidak ada pesan pada daftar tinjauan ini. Semua pesan lain dapat dilihat di Riwayat chat AI.</p>';
 }catch(e){notice(e.message);}finally{loading=false;}
 }
 async function save(button,task,feedbackId='aiKnowledgeStatus'){
 const label=button.textContent;button.disabled=true;button.textContent='Menyimpan…';notice('');feedback(feedbackId,'Menyimpan ke server…');
 try{const result=await task();if(feedbackId==='aiKeyStatus'){
 const c=result?.connection;const good=c?.state==='connected';feedback(feedbackId,(good?'✓ ':'⚠ ')+(c?.message||'API key tersimpan.')+(data?.settings.enabled?' AI saat ini aktif.':' AI masih dijeda; buka ruang Doktrin & batas untuk mengaktifkannya.'),good?'success':'warning');
 }else feedback(feedbackId,'✓ Tersimpan. Perubahan terbit dipakai pada pertanyaan berikutnya.','success');
 await load();
 }catch(e){feedback(feedbackId,'Gagal menyimpan: '+e.message,'error');}finally{button.disabled=false;button.textContent=label;}
 }
 $('aiReload').addEventListener('click',()=>{load();loadHistory();});
 $('aiSettingsForm').addEventListener('submit',e=>{e.preventDefault();if(!data)return;save(e.submitter,()=>api('ai_settings',{version:data.settings.version,enabled:$('aiEnabled').checked,doctrine:$('aiDoctrine').value,daily_limit:Number($('aiDaily').value),monthly_limit:Number($('aiMonthly').value)}),'aiSettingsStatus');});
 $('aiKeyForm').addEventListener('submit',e=>{e.preventDefault();save(e.submitter,async()=>{const key=$('aiKey').value.trim();try{return await api('ai_key',{key});}finally{$('aiKey').value='';}},'aiKeyStatus');});
 $('aiCheckConnection').addEventListener('click',async e=>{const button=e.currentTarget;button.disabled=true;feedback('aiKeyStatus','Memeriksa koneksi DeepSeek…');try{const r=await api('ai_test');feedback('aiKeyStatus',(r.connection.state==='connected'?'✓ ':'⚠ ')+r.connection.message,r.connection.state==='connected'?'success':'warning');}catch(err){feedback('aiKeyStatus',err.message,'error');}finally{button.disabled=false;}});
 $('aiKnowledgeForm').addEventListener('submit',e=>{e.preventDefault();save(e.submitter,async()=>{await api('ai_save',{id:editing?.id,version:editing?.version,question:$('aiQuestion').value,keywords:$('aiKeywords').value,answer:$('aiAnswer').value,kind:$('aiKind').value,published:$('aiPublished').checked});clear();});});
 $('aiCancelEdit').addEventListener('click',clear);
 $('aiEntryList').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!data)return;const id=b.dataset.aiEdit||b.dataset.aiArchive,row=data.entries.find(x=>x.id===id);if(!row)return;if(b.dataset.aiEdit)return edit(row);save(b,()=>api('ai_archive',{id,version:row.version,archived:!row.archived}));});
 function draft(question){window.IPIAdminRooms?.open('ai-support');clear();$('aiQuestion').value=question;$('aiKnowledgeForm').scrollIntoView({block:'center'});$('aiAnswer').focus();}
 $('aiUnanswered').addEventListener('click',e=>{const b=e.target.closest('[data-ai-question]');if(b&&data)draft(data.unanswered[Number(b.dataset.aiQuestion)].question);});
 $('aiHistoryRows').addEventListener('click',e=>{const b=e.target.closest('[data-ai-history-draft]');if(b&&historyData)draft(historyData.rows[Number(b.dataset.aiHistoryDraft)].question);});
 $('aiHistoryRows').addEventListener('click',async e=>{const b=e.target.closest('[data-ai-class]');if(!b||!historyData)return;const row=historyData.rows[Number(b.dataset.aiRow)],c=b.dataset.aiClass;if(!await confirm('Klasifikasi percakapan','Terapkan kategori ini pada seluruh pesan dalam percakapan yang sama?'))return;b.disabled=true;try{await api('ops_classify',{entity:'chat',id:row.id,version:row.data_version,class:c});await loadHistory();if(onDataChange)await onDataChange();}catch(err){feedback('aiHistoryNotice',err.message,'error');}finally{b.disabled=false;}});
 $('aiHistoryFilters').addEventListener('submit',e=>{e.preventDefault();historyPage=1;loadHistory();});
 $('aiHistoryReload').addEventListener('click',()=>loadHistory());
 $('aiHistoryPrev').addEventListener('click',()=>{if(historyPage>1){historyPage--;loadHistory();}});
 $('aiHistoryNext').addEventListener('click',()=>{historyPage++;loadHistory();});
 $('aiHistoryExport').addEventListener('click',()=>{if(!historyData)return;const cell=value=>{let s=String(value??'').replace(/[\u0000-\u0008]/g,' ');if(/^\s*[=+\-@]|^[\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const rows=[['Klasifikasi','Waktu WIB','Percakapan','Pertanyaan','Jawaban','Sumber','Status'],...historyData.rows.map(r=>[r.data_class||'unreviewed',date(r.created_at),r.conversation,r.question,r.answer,sourceName[r.source]||r.source,r.state])];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='IPI-Riwayat-Chat-halaman-'+historyData.page+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 return {load,loadHistory,clear,ensure:()=>{if(!initialized){load();loadHistory();}}};
}};
})();
