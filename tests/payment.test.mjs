import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHandler} from '../supabase/functions/ipi-payment/handler.mjs';
const catalog=JSON.parse(readFileSync(new URL('../supabase/functions/ipi-payment/catalog.json',import.meta.url)));
const base={orderId:'12345678-1234-4123-8123-123456789abc',pid:'1',uniqueCode:123,nama:'Uji Sistem',contact:'buyer@example.com',pesan:'',method:'dana'};
const png=new Uint8Array([137,80,78,71,13,10,26,10,0]);
function harness({state='reserved',send='ok'}={}){
 let calls=[];
 const handler=createHandler({catalog,rpc:async(name,args)=>{calls.push({name,args});if(name==='ipi_shop_config')return {ipi_shop_telegram_token:'SECRET_TOKEN',ipi_shop_telegram_chat:'PRIVATE_CHAT'};if(name==='ipi_shop_reserve')return state;},storeReceipt:async(path,bytes,type)=>{calls.push({name:'storage',path,size:bytes.length,type});},telegram:async(token,form)=>{calls.push({name:'telegram',token,caption:form.get('caption'),chat:form.get('chat_id'),markup:JSON.parse(form.get('reply_markup'))});if(send==='timeout')throw new Error('https://telegram/SECRET_TOKEN');return {ok:send==='ok'};}});
 return {handler,calls};
}
function request(order=base,bytes=png,origin='https://www.ipi-digital.com'){
 const form=new FormData();form.set('order',JSON.stringify(order));form.set('receipt',new Blob([bytes],{type:'image/png'}),'receipt.png');
 return new Request('https://test',{method:'POST',headers:{origin},body:form});
}
test('sends original receipt with authoritative price and destination',async()=>{
 const h=harness();const res=await h.handler(request({...base,finalPrice:1,name:'FAKE',chat_id:'ATTACKER'}));assert.equal(res.status,200);
 const sent=h.calls.find(x=>x.name==='telegram');assert.equal(sent.chat,'PRIVATE_CHAT');assert.match(sent.caption,/50\.123/);assert.match(sent.caption,/083876123080/);assert.doesNotMatch(sent.caption,/FAKE/);assert.equal(h.calls.at(-1).args.p_state,'sent');assert.doesNotMatch(await res.text(),/SECRET_TOKEN|PRIVATE_CHAT/);
});
test('rejects invalid origin, price code, contact, product, forged images, and long notes',async()=>{
 for(const [order,bytes,origin] of [[base,png,'https://attacker.test'],[{...base,uniqueCode:1}],[{...base,contact:'garbage'}],[{...base,pid:'__proto__'}],[{...base,method:'constructor'}],[base,new TextEncoder().encode('<script>')],[{...base,pesan:'x'.repeat(181)}]]){
  const h=harness();const res=await h.handler(request(order,bytes,origin));assert.ok([400,403].includes(res.status));assert.equal(h.calls.length,0);
 }
});
test('idempotent replay does not send again',async()=>{const h=harness({state:'sent'});assert.equal((await h.handler(request())).status,200);assert.equal(h.calls.filter(x=>x.name==='telegram').length,0);});
test('conflict, processing, unknown and rate limits block sending',async()=>{for(const state of ['conflict','processing','unknown','limited']){const h=harness({state});const r=await h.handler(request());assert.equal(r.status,state==='limited'?429:409);assert.equal(h.calls.filter(x=>x.name==='telegram').length,0);}});
test('Telegram rejection retains the captured order and returns receipt success',async()=>{const h=harness({send:'reject'});const r=await h.handler(request());assert.equal(r.status,200);assert.equal(h.calls.at(-1).args.p_state,'sent');assert.equal(h.calls.find(x=>x.name==='ipi_shop_notification').args.p_state,'failed');assert.equal((await r.json()).notificationDelivered,false);});
test('notification timeout preserves receipt success without exposing secrets',async()=>{const h=harness({send:'timeout'});const r=await h.handler(request());assert.equal(r.status,200);assert.equal(h.calls.at(-1).args.p_state,'sent');assert.equal(h.calls.find(x=>x.name==='ipi_shop_notification').args.p_state,'unknown');assert.doesNotMatch(await r.text(),/SECRET_TOKEN/);});
test('reject oversized stream before parsing',async()=>{const h=harness();const r=await h.handler(new Request('https://test',{method:'POST',headers:{origin:'https://www.ipi-digital.com'},body:new Uint8Array(5*1024*1024+16001)}));assert.equal(r.status,413);assert.equal(h.calls.length,0);});
test('browser uses relay and contains no bot token, old methods or Battle link',()=>{
 const pay=readFileSync(new URL('../bayar.html',import.meta.url),'utf8');assert.doesNotMatch(pay,/api\.telegram\.org|firebase|_buildPayOpts|form.append\('chat_id'/);assert.match(pay,/window.IPI_PAYMENT.endpoint/);
 for(const name of ['index.html','produk.html'])assert.doesNotMatch(readFileSync(new URL('../'+name,import.meta.url),'utf8'),/battle.html|Tonton Battle/);
});
test('QRIS, crypto networks and promo prices match checkout',async()=>{
 for(const [pid,method,expected] of [['2','qris',/495\.123/],['3','dana',/3\.150\.123/],['4b','seabank',/3\.050\.123/],['6','usdt-trc20',/933 USDT/],['5','usdt-erc20',/125 USDT/]]){
  const h=harness();assert.equal((await h.handler(request({...base,pid,method}))).status,200);assert.match(h.calls.find(x=>x.name==='telegram').caption,expected);
 }
});

test('order notification includes callback buttons without granting browser payment authority',async()=>{const h=harness();await h.handler(request());const markup=h.calls.find(c=>c.name==='telegram').markup;const buttons=markup.inline_keyboard.flat();assert.equal(buttons[0].callback_data,'ip1:a:'+base.orderId);assert.equal(buttons[1].callback_data,'ip1:e:'+base.orderId);for(const b of buttons.filter(b=>b.callback_data))assert.ok(Buffer.byteLength(b.callback_data)<=64);});

test('new orders require an email; WhatsApp is optional and never replaces the delivery address',async()=>{for(const contact of ['081234567890','+628123456789','buyer@example.com;other@example.com']){const h=harness();assert.equal((await h.handler(request({...base,contact}))).status,400);assert.equal(h.calls.length,0);}const h=harness();assert.equal((await h.handler(request({...base,whatsapp:'+62 812-3456-7890'}))).status,200);const row=h.calls.find(c=>c.name==='ipi_shop_record_order').args.p_order;assert.equal(row.contact,'buyer@example.com');assert.equal(row.whatsapp,'+62 812-3456-7890');assert.match(h.calls.find(c=>c.name==='telegram').caption,/WhatsApp.*62 812/);});
test('optional WhatsApp may be omitted but malformed numbers are rejected',async()=>{for(const whatsapp of ['not a number','--- --- ---','+12345678901234567890',12345]){const h=harness();assert.equal((await h.handler(request({...base,whatsapp}))).status,400);assert.equal(h.calls.length,0);}const h=harness();assert.equal((await h.handler(request())).status,200);assert.equal(h.calls.find(c=>c.name==='ipi_shop_record_order').args.p_order.whatsapp,'');});

test('blank optional WhatsApp preserves the existing request fingerprint; filled WhatsApp is included',async()=>{const fingerprints=[];for(const fields of [{},{whatsapp:''},{whatsapp:'+62 812 3456 789'}]){const h=harness();await h.handler(request({...base,...fields}));fingerprints.push(h.calls.find(c=>c.name==='ipi_shop_reserve').args.p_payload_hash);}assert.equal(fingerprints[0],fingerprints[1]);assert.notEqual(fingerprints[0],fingerprints[2]);});

test('invalid test capability blocks checkout without recording a real order',async()=>{const h=harness();const r=await h.handler(request({...base,test_token:'not-valid'}));assert.equal(r.status,403);assert.equal(h.calls.length,0);});
test('a buyer name beginning TEST no longer decides whether production orders are tests',async()=>{const h=harness();await h.handler(request({...base,nama:'TEST buyer name'}));assert.equal(h.calls.find(c=>c.name==='ipi_shop_record_order').args.p_order.data_class,'real');});
