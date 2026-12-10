import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createAdminHandler,sha} from '../supabase/functions/ipi-shop-admin/handler.mjs';
const id='12345678-1234-4123-8123-123456789abc',token='a'.repeat(64);
function harness(overrides={}){
 const calls=[],codes=[];
 const rpc=async(name,args)=>{calls.push({name,args});
 if(name==='ipi_shop_admin_challenge')return true;
 if(name==='ipi_shop_admin_verify_device')return true;
 if(name==='ipi_shop_admin_session')return true;
 if(name==='ipi_shop_admin_dashboard')return {orders:[],summary:{},total:0};
 if(name==='ipi_shop_admin_update')return 'ok';
 if(name==='ipi_shop_admin_order')return {order:{receipt_path:id+'.png'},audit:[]};
 return null;};
 return {calls,codes,handler:createAdminHandler({rpc,sendCode:async code=>{codes.push(code);return true;},receipt:async()=>new Response(new Uint8Array([1]),{headers:{'Content-Type':'image/png'}}),...overrides})};
}
const req=(body,session=token,origin='https://ipi-digital.com')=>new Request('https://api.example',{method:'POST',headers:{origin,...(session?{'x-admin-session':session}:{})},body:JSON.stringify(body)});
test('anonymous callers cannot read admin data or private receipts',async()=>{
 for(const action of ['dashboard','analytics','order','receipt','update','logout','ai_get','ai_save','ai_settings','ai_key','ai_archive','ai_history','ai_test','mail_get','mail_key','mail_settings','mail_template','mail_test','mail_send']){
 const h=harness();assert.equal((await h.handler(req({action,id},''))).status,401);assert.equal(h.calls.length,0);
 }
});
test('valid-looking but expired session is checked server-side',async()=>{
 const h=harness({rpc:async()=>false});assert.equal((await h.handler(req({action:'order',id}))).status,401);
});
test('origin whitelist, bounded body and malformed JSON are enforced',async()=>{
 const h=harness();assert.equal((await h.handler(req({},token,'https://attacker.example'))).status,403);
 const r=await h.handler(new Request('https://api.example',{method:'POST',headers:{origin:'https://ipi-digital.com'},body:'a'.repeat(262145)}));assert.equal(r.status,413);
 const bad=await h.handler(new Request('https://api.example',{method:'POST',headers:{origin:'https://ipi-digital.com'},body:'{'}));assert.equal(bad.status,400);
});
test('OTP is sent only to fixed Telegram destination and never returned to browser',async()=>{
 const h=harness(),r=await h.handler(req({action:'login_request'},'')),body=await r.json();
 assert.equal(r.status,200);assert.equal(h.codes.length,1);assert.match(h.codes[0],/^\d{6}$/);assert.equal(body.code,undefined);
 assert.equal(h.calls[0].args.p_hash,await sha(body.challenge+':'+h.codes[0]));
});
test('rate-limited OTP does not send a Telegram message',async()=>{
 const h=harness({rpc:async()=>false});assert.equal((await h.handler(req({action:'login_request'},''))).status,429);assert.equal(h.codes.length,0);
});
test('successful login stores only hashed session token in database',async()=>{
 const h=harness(),r=await h.handler(req({action:'login_verify',challenge:id,code:'123456'},'')),b=await r.json();
 assert.match(b.token,/^[a-f0-9]{64}$/);assert.equal(h.calls[0].args.p_session_hash,await sha(b.token));assert.equal(b.expires_in,43200);
});
test('remembered login requires successful OTP and explicitly requests a 30-day device session',async()=>{
 const h=harness(),r=await h.handler(req({action:'login_verify',challenge:id,code:'123456',remember:true},'')),b=await r.json();
 assert.equal(r.status,200);assert.equal(b.expires_in,2592000);assert.equal(h.calls[0].name,'ipi_shop_admin_verify_device');assert.equal(h.calls[0].args.p_remember,true);assert.equal(h.calls[0].args.p_session_hash,await sha(b.token));
 const denied=harness({rpc:async()=>false});const bad=await denied.handler(req({action:'login_verify',challenge:id,code:'123456',remember:true},''));assert.equal(bad.status,401);assert.equal((await bad.json()).token,undefined);
});
test('truthy strings cannot enable remembered login',async()=>{
 const h=harness(),r=await h.handler(req({action:'login_verify',challenge:id,code:'123456',remember:'true'},''));assert.equal((await r.json()).expires_in,43200);assert.equal(h.calls[0].args.p_remember,false);
});
test('wrong OTP yields no session',async()=>{
 const h=harness({rpc:async()=>false});const r=await h.handler(req({action:'login_verify',challenge:id,code:'123456'},''));assert.equal(r.status,401);assert.equal((await r.json()).token,undefined);
});
test('dashboard validates periods, status and scopes test filter explicitly',async()=>{
 const h=harness();
 assert.equal((await h.handler(req({action:'dashboard',from:'bad',until:'bad'}))).status,400);
 const r=await h.handler(req({action:'dashboard',from:'2026-12-01',until:'2026-12-31',tests:true}));assert.equal(r.status,200);assert.equal(h.calls.at(-1).args.p_tests,true);
});
test('approve requires positive numeric amount and optimistic version',async()=>{
 const h=harness();assert.equal((await h.handler(req({action:'update',id,version:1,change:'approve',amount:-1}))).status,400);
 const r=await h.handler(req({action:'update',id,version:3,change:'approve',amount:50123}));assert.equal(r.status,200);
 assert.equal(h.calls.at(-1).args.p_version,3);assert.equal(h.calls.at(-1).args.p_amount,50123);
});
test('concurrent updates return conflict',async()=>{
 const h=harness({rpc:async name=>name==='ipi_shop_admin_session'?true:'conflict'});
 assert.equal((await h.handler(req({action:'update',id,version:1,change:'deliver'}))).status,409);
});
test('receipt is streamed only after session and order authorization',async()=>{
 const h=harness();const r=await h.handler(req({action:'receipt',id}));assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/png');
 assert.deepEqual(h.calls.map(x=>x.name),['ipi_shop_admin_session','ipi_shop_admin_order']);assert.equal(r.headers.get('Cache-Control'),'no-store');
});
test('admin frontend and every inline website script parse',()=>{
 for(const path of ['admin.js','admin-session.js','site.js'])new vm.Script(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 for(const path of ['admin.html','index.html','produk.html','bayar.html','sukses.html']){
 const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
 for(const match of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
 }
});
