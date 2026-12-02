import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { parse } from 'acorn';
import { webcrypto } from 'node:crypto';
import { cleanBrJavaScript,cleanupBootstrap } from '../lib/remove-br-tracking.mjs';

const cleaned=cleanBrJavaScript(await readFile('site/br/assets/index-CsqgZ4_P.js','utf8'));
const names=new Set(['Jn','Yn','Qn','$n','er','kt','Gn']);
const declarations=parse(cleaned,{ecmaVersion:'latest',sourceType:'module'}).body
  .filter(n=>n.type==='FunctionDeclaration'&&names.has(n.id.name))
  .map(n=>cleaned.slice(n.start,n.end)).join('\n');
const collector=await readFile('site/quiz-analytics.js','utf8');

test('submitted BR contact reaches the collector without restoring legacy tracking',()=>{
  const data=new Map(),calls=[];
  const context=vm.createContext({qn:null,Ve:{email:'ugc-br-email-v1'},
    ze:(scope,key,value)=>data.set(key,JSON.stringify(value)),
    Re:(scope,key)=>JSON.parse(data.get(key)||'null'),
    fetch:()=>calls.push('legacy request'),navigator:{webdriver:false}});
  vm.runInContext(declarations,context);
  assert.equal(data.size,0,'Unsubmitted contact must not be captured');
  vm.runInContext('Qn({email:"buyer@example.com"});$n("Consentimento");er("Comprador teste");kt("/br/api/lead","ignored")',context);
  const contact=JSON.parse(data.get('ugc-br-email-v1'));
  assert.deepEqual(contact,{email:'buyer@example.com',optin:true,nome:'Comprador teste'});
  assert.equal(calls.length,0,'Legacy lead requests must remain disabled');
  assert.equal(vm.runInContext('Gn()',context),false);
  context.qn=null;
  assert.equal(vm.runInContext('Yn().email',context),'buyer@example.com','Submitted contact survives a reload');
  vm.runInContext('Qn({email:"another@example.com"})',context);
  assert.deepEqual(JSON.parse(data.get('ugc-br-email-v1')),{email:'another@example.com',optin:false});
});

test('BR cleanup preserves submitted contact while removing obsolete tracker state',()=>{
  const data={'ugc-br-email-v1':'submitted','ugc-br-m-v1':'legacy','ugc-br-ab-v1':'legacy'};
  const storage={...data,removeItem:key=>delete storage[key]};
  vm.runInNewContext(cleanupBootstrap.replace(/^<script>|<\/script>$/g,''),{sessionStorage:storage,localStorage:{removeItem(){}}});
  assert.equal(storage['ugc-br-email-v1'],'submitted');
  assert.equal(storage['ugc-br-m-v1'],undefined);
  assert.equal(storage['ugc-br-ab-v1'],undefined);
});

test('the real GAL collector identifies the submitted BR contact, outside anonymous events',async()=>{
  const data=new Map(),requests=[];
  const storage={getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value)};
  const sandbox={qn:null,Ve:{email:'ugc-br-email-v1'},
    ze:(scope,key,value)=>storage.setItem(key,JSON.stringify(value)),Re:(scope,key)=>JSON.parse(storage.getItem(key)),
    sessionStorage:storage,URL,URLSearchParams,Blob,crypto:webcrypto,performance,
    navigator:{userAgent:'test browser'},location:{search:'?utm_source=teste_real',pathname:'/br/'},
    matchMedia:()=>({matches:false}),screen:{width:1280,height:900},innerHeight:900,scrollY:0,
    setInterval(){},setTimeout(){},addEventListener(){},
    MutationObserver:class {observe(){}},
    fetch:async(url,options)=>{requests.push({url:new URL(url),body:JSON.parse(options.body)});return {ok:true};}};
  sandbox.window=sandbox;
  sandbox.document={hidden:false,currentScript:{src:'https://pulse.example/quiz-analytics.js',dataset:{offer:'test-offer',key:'test-key',endpoint:'https://pulse.example/api/q/',leadStorage:'ugc-br-email-v1',flow:JSON.stringify([{id:'email',kind:'email'},{id:'optin',kind:'optin'}])}},
    querySelector:()=>({dataset:{step:'optin'},hasAttribute:()=>false}),querySelectorAll:()=>[],documentElement:{},addEventListener(){}};
  const context=vm.createContext(sandbox);
  vm.runInContext(declarations,context);
  vm.runInContext('Qn({email:"buyer@example.com"});er("Comprador");',context);
  vm.runInContext(collector,context);
  await new Promise(resolve=>setImmediate(resolve));
  const identity=requests.find(r=>r.url.searchParams.get('action')==='identify');
  assert.ok(identity,'The actual collector must send the submitted contact');
  assert.equal(identity.body.email,'buyer@example.com');
  assert.equal(identity.body.name,'Comprador');
  assert.equal(identity.body.marketingConsent,false);
  assert.equal(identity.body.meta.source,'teste_real');
  assert.match(identity.body.session,/^[a-zA-Z0-9_-]{16,80}$/);
  assert.ok(!requests.some(r=>r.url.pathname.includes('/api/lead')));
});
