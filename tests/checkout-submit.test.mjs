import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../bayar.html',import.meta.url),'utf8');
const submit=html.split('// ── Submit ──')[1].split('</script>')[0];
function checkout({fail=false,prepareFails=false}={}){
 const elements={payForm:{addEventListener:(_,fn)=>{elements.submit=fn;}},submitBtn:{disabled:false,classList:{add(){},remove(){}}},submitError:{hidden:true,textContent:''},namaInput:{value:'UJI BROWSER'},contactInput:{value:'buyer@example.com'},whatsappInput:{value:''},pesanInput:{value:''}};
 const values=new Map();const calls=[];
 const ctx={document:{getElementById:id=>elements[id]||null},submitting:false,
 validateForm(){elements.submitBtn.disabled=ctx.submitting;},isEn:()=>false,currentAmount:()=>{if(prepareFails)throw Error('Persiapan gagal');return {value:50123,display:'Rp 50.123'};},
 pid:'1',product:{name:'Produk uji',price:50000,img:'test.png'},uniqueCode:123,useCrypto:()=>false,
 selectedMethod:{value:'dana',name:'DANA',number:'083876123080',holder:'Ardikuntoro'},
 uploadedFile:new File([new Uint8Array([137,80,78,71])],'test.png',{type:'image/png'}),
 sessionStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},crypto,Date,FormData,AbortSignal,
 window:{IPI_PAYMENT:{endpoint:'https://relay.example',anonKey:'public-key'}},location:{href:''},
 fetch:async(url,opts)=>{calls.push({url,opts});return {ok:!fail,json:async()=>fail?{ok:false,message:'Telegram belum menerima bukti.'}:{ok:true}};},showToast:m=>calls.push({toast:m})};
 vm.runInNewContext(submit,ctx);
 return {elements,ctx,values,calls,run:()=>elements.submit({preventDefault(){}})};
}
test('checkout contains the error element referenced by the handler',()=>{
 assert.match(html,/<p id="submitError"[^>]*role="alert"/);
});
test('actual submit handler reaches relay and navigates after success',async()=>{
 const h=checkout();await h.run();const request=h.calls.find(x=>x.url);
 assert.equal(request.url,'https://relay.example');assert.equal(request.opts.body.get('receipt').name,'test.png');
 assert.equal(JSON.parse(request.opts.body.get('order')).method,'dana');
 assert.equal(h.ctx.location.href,'sukses.html');assert.equal(JSON.parse(h.values.get('ipi_order')).receiptSent,true);
 assert.equal(h.elements.submitError.hidden,true);
});
test('relay rejection stays on checkout with a persistent visible error',async()=>{
 const h=checkout({fail:true});await h.run();assert.equal(h.ctx.location.href,'');
 assert.equal(h.elements.submitError.hidden,false);assert.match(h.elements.submitError.textContent,/Telegram/);assert.equal(h.elements.submitBtn.disabled,false);
 assert.equal(h.values.has('ipi_order'),false);
});
test('errors before fetch also restore the button and show a message',async()=>{
 const h=checkout({prepareFails:true});await h.run();assert.equal(h.elements.submitError.hidden,false);assert.equal(h.elements.submitBtn.disabled,false);assert.equal(h.calls.some(x=>x.url),false);
});
