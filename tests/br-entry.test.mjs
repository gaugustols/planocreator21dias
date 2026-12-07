import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {analyzeJavaScript} from '../lib/assets.mjs';
import {customizeBrEntry,customizeBrEntryHtml} from '../lib/br-entry.mjs';

const original=await readFile('recovered/br/assets/index-CsqgZ4_P.js','utf8');
const copy=JSON.parse(await readFile('content/br-entry.json','utf8'));
const updated=customizeBrEntry(original,copy);
const content=s=>analyzeJavaScript(s).objects.find(o=>o.data?.landing?.firstQuestion&&o.data?.steps).data;

test('approved entry preserves every later screen, age choice and reaction',()=>{
  const before=content(original),after=content(updated);
  assert.deepEqual(after.steps,before.steps);
  assert.deepEqual({...after.landing.firstQuestion,title:before.landing.firstQuestion.title},before.landing.firstQuestion);
  assert.deepEqual(after.legal,before.legal);
  assert.equal(after.landing.headline,copy.headline);
  assert.equal(after.landing.subheadline,copy.subheadline);
  assert.equal(after.landing.firstQuestion.title,copy.firstQuestionTitle);
});

test('shared question behavior, tracking and every renderer outside the landing remain byte-identical',()=>{
  const declarations=s=>analyzeJavaScript(s).nodes.filter(n=>n.type==='FunctionDeclaration'&&n.id?.name!=='ji').map(n=>s.slice(n.start,n.end));
  assert.deepEqual(declarations(updated),declarations(original));
  assert.ok(updated.includes('children:'+JSON.stringify(copy.freeLine)));
  assert.ok(updated.includes('step:n,eager:!r.has(`b`),compactCta:!0,compactTiles:!0,heading:o'));
});

test('initial HTML has the approved copy and preserves the original legal footer',async()=>{
  const originalHtml=await readFile('recovered/br/index.html','utf8');
  const html=customizeBrEntryHtml(originalHtml,copy,await readFile('content/br-entry.css','utf8'));
  assert.ok(html.includes('data-br-entry="true"'));
  assert.ok(html.includes('até R$ 4.000/mês'));
  assert.ok(!html.includes('4<span class="punct">.</span>000'));
  assert.ok(html.includes(copy.freeLine));
  const footer=originalHtml.slice(originalHtml.indexOf('<footer'));
  assert.ok(footer.length>100);
  assert.ok(html.endsWith(footer));
});
