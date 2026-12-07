import assert from 'node:assert/strict';
import {analyzeJavaScript,literal} from './assets.mjs';

const key=p=>p.key?.name??p.key?.value;
const property=(node,name)=>node.properties.find(p=>key(p)===name)?.value;
export function customizeBrEntry(source,copy){
  const info=analyzeJavaScript(source);
  const content=info.objects.find(o=>o.data?.landing?.firstQuestion&&o.data?.steps);
  assert.ok(content,'Expected Brazilian quiz content');
  const contentNode=info.nodes.find(n=>n.type==='VariableDeclarator'&&n.start===content.start);
  const landing=property(contentNode.init,'landing'),variants=property(landing,'variants');
  const edits=[];
  for(const target of [landing,...(variants?.properties||[]).map(p=>p.value)])for(const name of ['badge','headline','subheadline']){
    const value=property(target,name);if(value&&literal(value)!==copy[name])edits.push({start:value.start,end:value.end,text:JSON.stringify(copy[name])});
  }
  const title=property(property(landing,'firstQuestion'),'title');
  edits.push({start:title.start,end:title.end,text:JSON.stringify(copy.firstQuestionTitle)});
  const renderer=info.nodes.find(n=>n.type==='FunctionDeclaration'&&n.id?.name==='ji');
  assert.ok(renderer,'Expected landing renderer');
  let component=source.slice(renderer.start,renderer.end);
  if(!component.includes('data-br-entry')){
    const replace=(before,after)=>{assert.equal(component.split(before).length,2,'Unexpected landing markup: '+before);component=component.replace(before,after);};
    replace('"data-step":`landing`,className:','"data-step":`landing`,"data-br-entry":true,className:');
    replace('className:`relative min-h-[calc(100svh-56px)] px-4 pt-1`','"data-br-entry-body":true,className:`relative min-h-[calc(100svh-56px)] px-4 pt-1`');
    replace('className:`mt-4 rounded-[28px] bg-paper/70 p-3 shadow-card ring-1 ring-white [@media(max-height:680px)]:mt-3`','"data-br-ages":true,className:`mt-4 rounded-[28px] bg-paper/70 p-3 shadow-card ring-1 ring-white [@media(max-height:680px)]:mt-3`');
    const ageBox=info.nodes.find(n=>n.start>=renderer.start&&n.end<=renderer.end&&n.type==='CallExpression'&&n.arguments[1]?.type==='ObjectExpression'&&n.arguments[1].properties.some(p=>key(p)==='className'&&literal(p.value)==='mt-4 rounded-[28px] bg-paper/70 p-3 shadow-card ring-1 ring-white [@media(max-height:680px)]:mt-3'));
    assert.ok(ageBox,'Expected existing age question');
    const ageEnd=source.slice(ageBox.end,renderer.end);
    replace(ageEnd,',(0,T.jsx)(`p`,{"data-testid":"br-entry-free",className:"br-entry-free",children:'+JSON.stringify(copy.freeLine)+'})'+ageEnd);
    edits.push({start:renderer.start,end:renderer.end,text:component});
  }
  for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+edit.text+source.slice(edit.end);
  analyzeJavaScript(source);return source;
}

const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function textMarkup(text){return text.split(/([.,;:!?…]+(?=\s|$))/).filter(Boolean).map(part=>/^[.,;:!?…]+$/.test(part)?'<span class="punct">'+escape(part)+'</span>':escape(part)).join('');}
function markdownMarkup(text){return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(part=>part.startsWith('**')?'<span class="hl">'+textMarkup(part.slice(2,-2))+'</span>':textMarkup(part)).join('');}

export function customizeBrEntryHtml(html,copy,css){
  const oldBadge='Quiz grátis · 4 minutos',oldTitle='Escolha a sua idade e comece';
  assert.ok(html.includes(oldBadge)&&html.includes(oldTitle),'Expected original prerendered landing');
  html=html.replace(oldBadge,escape(copy.badge)).replaceAll(oldTitle,escape(copy.firstQuestionTitle));
  html=html.replace(/(<section\b[^>]*data-step="landing")/,'$1 data-br-entry="true"');
  html=html.replace('class="relative min-h-[calc(100svh-56px)] px-4 pt-1"','data-br-entry-body="true" class="relative min-h-[calc(100svh-56px)] px-4 pt-1"');
  html=html.replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/,(_,open,close)=>open+'<span data-landing1="a b">'+markdownMarkup(copy.headline)+'</span><span data-landing1="c">'+markdownMarkup(copy.headline)+'</span>'+close);
  html=html.replace(/(<\/h1><p\b[^>]*>)[\s\S]*?(<\/p>)/,(_,open,close)=>open+'<span data-landing1="a b">'+markdownMarkup(copy.subheadline)+'</span><span data-landing1="c">'+markdownMarkup(copy.subheadline)+'</span>'+close);
  const ageOpening='<div class="mt-4 rounded-[28px] bg-paper/70 p-3 shadow-card ring-1 ring-white [@media(max-height:680px)]:mt-3">';
  const start=html.indexOf(ageOpening);assert.ok(start>=0,'Expected prerendered age controls');
  const tags=/<\/?div\b[^>]*>/g;tags.lastIndex=start+ageOpening.length;let depth=1,tag;
  while((tag=tags.exec(html))){depth+=tag[0].startsWith('</')?-1:1;if(!depth)break;}
  assert.equal(depth,0,'Age controls must have balanced markup');
  const end=tag.index+tag[0].length;
  html=html.slice(0,end)+'<p data-testid="br-entry-free" class="br-entry-free">'+escape(copy.freeLine)+'</p>'+html.slice(end);
  html=html.replace(ageOpening,ageOpening.replace('<div ','<div data-br-ages="true" '));
  return html.replace('</head>','<style data-br-entry-style>\n'+css+'\n</style></head>');
}
