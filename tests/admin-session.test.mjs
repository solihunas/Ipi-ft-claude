import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../admin-session.js',import.meta.url),'utf8');
const token='a'.repeat(64),key='ipi_shop_admin_remembered_v1';
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),data};};
function boot(local=storage(),session=storage(),now=1000){
 const window={localStorage:local,sessionStorage:session};vm.runInNewContext(source,{window});return window.IPIAdminSession.create({now:()=>now});
}
test('trusted-device login survives a complete WebView restart with new session storage',()=>{
 const local=storage(),first=boot(local);assert.equal(first.save(token,2592000,true),true);
 const reopened=boot(local,storage(),1000+86400000);assert.equal(reopened.read(),token);assert.equal(reopened.getChallenge(),'');
});
test('unselected remember option keeps login in this tab only',()=>{
 const local=storage(),session=storage(),first=boot(local,session);assert.equal(first.save(token,43200,false),false);assert.equal(first.read(),token);assert.equal(boot(local).read(),'');
});
test('device expiry and explicit logout remove persistent and temporary credentials',()=>{
 const local=storage(),session=storage(),first=boot(local,session);first.save(token,2592000,true);
 assert.equal(boot(local,session,1000+2592000001).read(),'');assert.equal(local.getItem(key),null);
 first.save(token,2592000,true);first.setChallenge('pending-code');first.clear();assert.equal(boot(local,session).read(),'');assert.equal(first.getChallenge(),'');
});
test('blocked or malformed storage never crashes login and reports inability to remember',()=>{
 const broken={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}};
 const session=storage(),first=boot(broken,session);assert.equal(first.read(),'');assert.equal(first.save(token,2592000,true),false);assert.equal(first.read(),token);
 const local=storage();local.setItem(key,'not json');assert.equal(boot(local).read(),'');
 assert.equal(boot(broken,broken).save(token,43200,false),false);
});
test('legacy 12-hour sessions migrate without silently extending the server expiry',()=>{
 const session=storage();session.setItem('ipi_shop_admin_token',token);const first=boot(storage(),session);assert.equal(first.read(),token);
 assert.equal(boot(storage(),storage()).read(),'');
});
test('remember option cannot persist invalid tokens or extend local lifetime past 30 days',()=>{
 const local=storage(),first=boot(local);assert.throws(()=>first.save('invalid',2592000,true));first.save(token,999999999,true);assert.equal(JSON.parse(local.getItem(key)).expiresAt,1000+2592000000);
});

const adminSource=readFileSync(new URL('../admin.js',import.meta.url),'utf8');
function adminApp(local,session,respond){
 const calls=[],nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',hidden:false,checked:id==='rememberDevice',open:false,textContent:'',listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},focus(){},close(){this.open=false;}});return nodes.get(id);};
 const window={localStorage:local,sessionStorage:session,IPI_PAYMENT:{endpoint:'https://example.test/ipi-payment',anonKey:'public'}};
 const context=vm.createContext({window,document:{getElementById:node,querySelectorAll:()=>[]},addEventListener(){},Intl,Date,URL,AbortSignal,fetch:async(url,options)=>{const body=JSON.parse(options.body);calls.push({body,headers:options.headers});return respond(body);}});
 vm.runInContext(source,context);vm.runInContext(adminSource,context);return {calls,node};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('actual login handler remembers a device and reopening validates the session without requesting another OTP',async()=>{
 const local=storage(),session=storage();
 const app=adminApp(local,session,b=>b.action==='login_verify'?{ok:true,status:200,json:async()=>({ok:true,token,expires_in:2592000})}:new Promise(()=>{}));
 app.node('code').value='123456';app.node('codeForm').listeners.submit({preventDefault(){},submitter:app.node('submit')});await tick();
 assert.equal(app.calls[0].body.remember,true);assert.equal(JSON.parse(local.getItem(key)).token,token);
 const reopened=adminApp(local,storage(),()=>new Promise(()=>{}));assert.equal(reopened.calls.length,1);assert.equal(reopened.calls[0].body.action,'dashboard');assert.equal(reopened.calls[0].headers['x-admin-session'],token);
});
test('actual logout revokes on the server before clearing device storage; expired sessions also clear it',async()=>{
 const local=storage(),session=storage();boot(local,session,Date.now()).save(token,2592000,true);
 const app=adminApp(local,session,b=>b.action==='logout'?{ok:true,status:200,json:async()=>({ok:true})}:new Promise(()=>{}));
 app.node('logout').listeners.click({currentTarget:app.node('logout')});await tick();assert.equal(app.calls.at(-1).body.action,'logout');assert.equal(local.getItem(key),null);assert.equal(session.getItem('ipi_shop_admin_token'),null);
 boot(local,session,Date.now()).save(token,2592000,true);
 adminApp(local,session,()=>({ok:false,status:401,json:async()=>({ok:false,message:'Sesi berakhir'})}));await tick();assert.equal(local.getItem(key),null);assert.equal(session.getItem('ipi_shop_admin_token'),null);
});
test('a temporary network failure preserves remembered login instead of requesting a fresh code',async()=>{
 const local=storage();boot(local,storage(),Date.now()).save(token,2592000,true);
 const app=adminApp(local,storage(),()=>{throw Error('offline');});await tick();assert.equal(JSON.parse(local.getItem(key)).token,token);assert.equal(app.calls.length,1);assert.equal(app.calls[0].body.action,'dashboard');
});
