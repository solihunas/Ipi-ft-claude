import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAnalyticsHandler} from '../supabase/functions/ipi-site-events/handler.mjs';
const body=()=>({key:'public-key',visitor:randomUUID(),session:randomUUID(),source:'google.com',events:[{id:randomUUID(),kind:'page_view',page:'home'}]});
const request=(b,origin='https://ipi-digital.com',agent='Mozilla/5.0')=>new Request('https://example.test',{method:'POST',headers:{origin,'user-agent':agent,'x-forwarded-for':'203.0.113.15'},body:typeof b==='string'?b:JSON.stringify(b)});
function harness(){const calls=[];return {calls,handler:createAnalyticsHandler({apiKey:'public-key',hash:async s=>'hashed:'+s,record:async(...args)=>{calls.push(args);return args[0].length;}})};}
test('analytics validates origin, public API identifier, batch size and event fields',async()=>{
 const h=harness();assert.equal((await h.handler(request(body(),'https://attacker.test'))).status,403);
 assert.equal((await h.handler(request({...body(),key:'wrong'}))).status,401);
 assert.equal((await h.handler(request({...body(),visitor:'invalid'}))).status,400);
 assert.equal((await h.handler(request({...body(),events:[]}))).status,400);
 for(const patch of [{page:'admin'},{group:'private',kind:'group_click'},{placement:'unknown'}]){const b=body();Object.assign(b.events[0],patch);assert.equal((await h.handler(request(b))).status,400);}
 assert.equal((await h.handler(request('x'.repeat(8193)))).status,413);assert.equal(h.calls.length,0);
});
test('analytics stores only hashes and allowed fields, never raw addresses or full URLs',async()=>{
 const h=harness(),b=body();b.source='https://example.test/private?email=x';b.events[0].contact='private';
 const r=await h.handler(request(b));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,accepted:1});
 const [events,ip]=h.calls[0];assert.equal(ip,'hashed:ip:203.0.113.15');assert.equal(events[0].visitor,'hashed:visitor:'+b.visitor);assert.equal(events[0].session,'hashed:session:'+b.session);assert.equal(events[0].source,'direct');assert.equal(events[0].contact,undefined);
});
test('known crawlers are ignored and database failures do not expose internals',async()=>{
 const h=harness();assert.deepEqual(await(await h.handler(request(body(),undefined,'Googlebot'))).json(),{ok:true,accepted:0});assert.equal(h.calls.length,0);
 const handler=createAnalyticsHandler({apiKey:'public-key',hash:async()=>'',record:async()=>{throw Error('secret database error');}});const r=await handler(request(body()));assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false});
});
