import test from 'node:test';import assert from 'node:assert/strict';import vm from'node:vm';import{readFileSync}from'node:fs';
import{checkDeepSeekKey}from'../supabase/functions/ipi-shop-admin/provider-check.mjs';import{assistantAdmin}from'../supabase/functions/ipi-shop-admin/ai-admin.mjs';
const source=readFileSync(new URL('../admin-ai.js',import.meta.url),'utf8');const tick=()=>new Promise(resolve=>setImmediate(resolve));
function ui(keyHandler,{holdRefresh=false}={}){let reads=0;const nodes=new Map(),calls=[];const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:id==='keySubmit'?'Simpan API key':'',hidden:true,disabled:false,checked:false,innerHTML:'',listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},focus(){},scrollIntoView(){},reset(){}});return nodes.get(id);};
 const data={settings:{enabled:true,version:1,doctrine:'Ramah',daily_limit:100,monthly_limit:1000},key_configured:true,entries:[],unanswered:[],usage:{today:2,month:2}};
 const api=async(action,fields)=>{calls.push({action,fields});if(action==='ai_get'){reads++;if(holdRefresh&&reads>1)return new Promise(()=>{});return {assistant:data};}if(action==='ai_key')return keyHandler(fields);if(action==='ai_history')return {history:{rows:[{question:'<img onerror=bad> pertanyaan',answer:'Jawaban aman',source:'ai',state:'done',created_at:'2026-12-08T00:00:00Z',conversation:'1234'}],total:1,page:1,page_size:20,retention_days:32}};if(action==='ai_test')return {connection:{state:'connected',message:'Koneksi berhasil'}};return {ok:true};};
 const window={};vm.runInNewContext(source,{window,document:{getElementById:node},URL,Blob,setTimeout,Date});const app=window.IPIAdminAI.init({api});return {app,node,calls};}
test('key save shows progress immediately and visible confirmation beside the key input',async()=>{
 let resolve;const x=ui(()=>new Promise(r=>resolve=r));await x.app.load();x.node('aiKey').value='sk-TEST000000000000000';x.node('aiKeyForm').listeners.submit({preventDefault(){},submitter:x.node('keySubmit')});
 assert.equal(x.node('keySubmit').disabled,true);assert.match(x.node('aiKeyStatus').textContent,/Menyimpan/);assert.equal(x.node('aiKeyStatus').hidden,false);
 resolve({connection:{state:'connected',message:'Koneksi berhasil'}});await tick();assert.equal(x.node('aiKey').value,'');assert.match(x.node('aiKeyStatus').textContent,/Koneksi berhasil/);assert.match(x.node('aiKeyStatus').className,/success/);assert.equal(x.node('keySubmit').disabled,false);
});
test('failed key saves restore the button, clear the input and show a local error',async()=>{
 const x=ui(async()=>{throw Error('Server belum tersedia');});await x.app.load();x.node('aiKey').value='sk-TEST000000000000000';x.node('aiKeyForm').listeners.submit({preventDefault(){},submitter:x.node('keySubmit')});await tick();assert.equal(x.node('aiKey').value,'');assert.equal(x.node('keySubmit').disabled,false);assert.match(x.node('aiKeyStatus').textContent,/Gagal menyimpan/);
});
test('history shows answered questions safely and supports its own search controls',async()=>{
 const x=ui(async()=>({}));x.app.ensure();await tick();assert.match(x.node('aiHistoryRows').innerHTML,/&lt;img/);assert.ok(!x.node('aiHistoryRows').innerHTML.includes('<img onerror'));
 x.node('aiHistorySearch').value='EA';x.node('aiHistoryFilters').listeners.submit({preventDefault(){}});await tick();assert.equal(x.calls.at(-1).fields.search,'EA');assert.match(x.node('aiHistoryPage').textContent,/1 pesan/);
});
test('provider connection check gives actionable results without echoing credentials or upstream data',async()=>{
 const key='sk-TEST000000000000000';const connected=await checkDeepSeekKey(key,async()=>new Response('{"data":[{"id":"deepseek-flash"}]}'));assert.equal(connected.state,'connected');assert.ok(!JSON.stringify(connected).includes(key));
 const invalid=await checkDeepSeekKey(key,async()=>new Response('secret upstream body',{status:401}));assert.equal(invalid.state,'invalid');assert.ok(!JSON.stringify(invalid).includes('secret upstream'));
 const unavailable=await checkDeepSeekKey(key,async()=>{throw Error('timeout');});assert.equal(unavailable.state,'unavailable');assert.equal((await checkDeepSeekKey(null)).state,'missing');
});
test('admin history parameters are bounded and key saves report saved status even if checking fails',async()=>{
 let called=false;assert.equal((await assistantAdmin({action:'ai_history',page:-1},async()=>{called=true;})).status,400);assert.equal(called,false);
 const r=await assistantAdmin({action:'ai_key',key:'sk-TEST000000000000000'},async()=>({saved:true}),async()=>{throw Error('offline');});assert.equal(r.body.saved,true);assert.equal(r.body.connection.state,'unavailable');assert.ok(!JSON.stringify(r).includes('sk-TEST'));
});

test('save confirmation is visible even if refreshing panel data is still pending',async()=>{
 const x=ui(async()=>({connection:{state:'connected',message:'Koneksi berhasil'}}),{holdRefresh:true});await x.app.load();x.node('aiKey').value='sk-TEST000000000000000';x.node('aiKeyForm').listeners.submit({preventDefault(){},submitter:x.node('keySubmit')});await tick();assert.match(x.node('aiKeyStatus').textContent,/Koneksi berhasil/);assert.equal(x.node('aiKeyStatus').hidden,false);
});
