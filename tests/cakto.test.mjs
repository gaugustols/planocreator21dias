import { test,after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtemp,rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { caktoProduct,caktoMigratedProduct,caktoOffer,validateCakto } from '../analytics/cakto.mjs';
import { purchaseConnected } from '../analytics/purchases.mjs';

const tmp=await mkdtemp(path.join(os.tmpdir(),'gal-cakto-test-'));
process.env.ANALYTICS_LOCAL='1';process.env.ANALYTICS_REQUIRE_AUTH='0';process.env.ANALYTICS_SQLITE_FILE=path.join(tmp,'test.sqlite');
const {analyticsHandler}=await import('../analytics/handler.mjs'),{store}=await import('../analytics/store.mjs');
const db=await store(),server=createServer(analyticsHandler);
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,flow=[{id:'entrada',label:'Entrada',kind:'landing'},{id:'resultado',label:'Resultado',kind:'result'}],key=randomUUID(),at=Date.now()-60000;
await db.query('INSERT INTO qa_offers(id,name,origins,steps,public_key,created_at,demo) VALUES($1,$2,$3,$4,$5,$6,0)',[caktoOffer,'UGC BR teste',JSON.stringify([origin]),JSON.stringify(flow),key,at]);
after(async()=>{await new Promise(r=>server.close(r));db.close();assert.ok(path.resolve(tmp).startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(tmp).startsWith('gal-cakto-test-'));await rm(tmp,{recursive:true,force:true});});
async function req(action,body,params={}){
  const url=new URL('/api/analytics/',origin);url.searchParams.set('action',action);for(const[k,v]of Object.entries(params))url.searchParams.set(k,v);
  const r=await fetch(url,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};
}
const params={offer:caktoOffer,key};
const payment=(overrides={})=>({secret:process.env.CAKTO_WEBHOOK_SECRET,event:'purchase_approved',data:{id:randomUUID(),product:{id:caktoProduct},status:'paid',offer_type:'main',parent_order:null,paidAt:new Date().toISOString(),customer:{email:'buyer@example.com'},...overrides}});
async function lead(email,{qa=false}={}){
  const session=randomUUID(),meta={flow,qa,source:qa?'qa_percurso':'meta',campaign:'campanha',device:'mobile'};
  await req('collect',{session,path:'/br/',meta,events:[{id:randomUUID(),type:'view',step:'entrada',at},{id:randomUUID(),type:'view',step:'resultado',at:at+1},{id:randomUUID(),type:'checkout',step:'resultado',at:at+2}]},params);
  assert.equal((await req('identify',{session,path:'/br/',meta,email,step:'resultado',at:at+3},params)).status,202);return session;
}

test('Cakto approved payment pipeline stays authenticated, product-scoped and idempotent',async t=>{
  await t.test('disabled receiver and incorrect secret do not write payments',async()=>{
    assert.equal((await req('cakto',payment())).status,503);
    process.env.CAKTO_ENABLED='1';process.env.CAKTO_WEBHOOK_SECRET='test-only-cakto-secret-not-production-12345';
    assert.equal((await req('cakto',{...payment(),secret:'wrong'})).status,403);
    assert.equal((await req('cakto',{...payment(),secret:'é'.repeat(41)})).status,403);
    assert.equal(purchaseConnected(caktoOffer),true);assert.equal(purchaseConnected('another-offer'),false);
    assert.equal((await db.query('SELECT id FROM qa_purchases')).length,0);
  });
  await t.test('pending, refused, other products, bumps, QA and provider tests cannot count as paid',async()=>{
    for(const body of [payment({status:'pending'}),{...payment(),event:'purchase_refused'},payment({product:{id:'other-product'}}),payment({offer_type:'order_bump'}),payment({parent_order:'main-order'}),payment({utm_source:'QA_teste'}),{...payment(),test:true},payment({is_test:true})]){
      const r=await req('cakto',body);assert.equal(r.status,202);assert.equal(r.data.ignored,true);
    }
    for(const changes of [{paidAt:null},{paidAt:'bad-date'},{paidAt:new Date(Date.now()+3600000).toISOString()},{customer:{email:'invalid'}},{id:''}])assert.equal((await req('cakto',payment(changes))).status,400);
    assert.equal((await db.query('SELECT id FROM qa_purchases')).length,0);
  });
  await t.test('both account IDs validate against the same quiz without admitting the migrated extras',()=>{
    for(const id of [caktoProduct,caktoMigratedProduct]) assert.equal(validateCakto(payment({product:{id}})).offer,caktoOffer);
    for(const id of ['7a309e10-e1ad-43ff-bb72-b5a81dcae92c','995f6d1c-f794-4c77-a875-9612da08d1e7']) assert.equal(validateCakto(payment({product:{id}})).ignored,true);
  });
  await t.test('one approved transaction from the validated account links its email to the real visit and appears once in GAL Pulse',async()=>{
    const session=await lead('buyer@example.com');await lead('buyer@example.com',{qa:true});
    const body=payment({product:{id:caktoMigratedProduct},customer:{email:'  BUYER@example.com  '}}),r=await req('cakto',body);
    assert.equal(r.status,202);assert.equal(r.data.linked,true);await req('cakto',body);
    const [p]=await db.query('SELECT * FROM qa_purchases');assert.equal(p.visit_id,session);assert.equal(p.qa,0);
    assert.equal((await db.query('SELECT * FROM qa_purchases')).length,1);
    const report=(await req('overview',null,{offer:caktoOffer,from:at-1000,to:Date.now()+86400000})).data;
    assert.equal(report.top[5].count,1);assert.equal(report.checkoutIntegration.approved,1);assert.equal(report.checkoutIntegration.unmatched,0);assert.ok(report.checkoutIntegration.lastReceivedAt);
    const qa=(await req('overview',null,{offer:caktoOffer,from:at-1000,to:Date.now()+86400000,traffic:'test'})).data;assert.equal(qa.top[5].count,0);
  });
  await t.test('historical replay without a matching buyer is retained without inventing visit attribution',async()=>{
    const body=payment({customer:{email:'unmatched@example.com'},paidAt:new Date(at-3*86400000).toISOString()});
    const r=await req('cakto',body);assert.equal(r.status,202);assert.equal(r.data.linked,false);await req('cakto',body);
    assert.equal((await db.query('SELECT id FROM qa_purchases')).length,2);
    const report=(await req('overview',null,{offer:caktoOffer,from:at-1000,to:Date.now()+86400000})).data;
    assert.equal(report.top[5].count,1);assert.equal(report.checkoutIntegration.approved,2);assert.equal(report.checkoutIntegration.unmatched,1);
    assert.equal(JSON.stringify(await db.query('SELECT * FROM qa_checkout_receipts')).includes('@'),false);
  });
});
