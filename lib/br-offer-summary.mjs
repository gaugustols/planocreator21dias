import assert from 'node:assert/strict';
import { analyzeJavaScript, literal } from './assets.mjs';

export const brOfferSummaryVersion = 'br-offer-summary-20261207';

// The recovered result chunk supplies K (JSX), E (button), D (arrow),
// l (offer configuration), g (currency), y (checkout URL), and A (checkout action).
function BrOfferSummary() {
  const jsx = (tag, props, key) => (0, K.jsx)(tag, props, key);
  const jsxs = (tag, props, key) => (0, K.jsxs)(tag, props, key);
  const lines = [
    ['Plano de 21 dias', ' com o passo a passo para começar no UGC.'],
    ['Roteiros e ganchos', ' para gravar com o celular.'],
    ['Orientações para montar seu portfólio', ' e definir seus preços.'],
    ['Mensagens prontas', ' para apresentar propostas às marcas.'],
  ];
  return jsxs('section', {
    'data-section': 'offer-summary',
    'data-testid': 'br-offer-summary',
    'aria-label': 'Resumo da Trilha UGC 21 Dias',
    style: { marginTop: 20, overflow: 'hidden', border: '1.5px solid #f12b72', borderRadius: 26, background: '#fff', color: '#2a0e2f', boxShadow: '0 10px 30px #5413440a' },
    children: [
      jsx('div', { style: { padding: '10px 16px', background: 'linear-gradient(100deg,#e91d66,#f53878)', color: '#fff', textAlign: 'center', fontSize: 12, lineHeight: 1.4, fontWeight: 800, letterSpacing: '.06em' }, children: 'SEU PRÓXIMO PASSO' }),
      jsxs('div', {
        style: { padding: '23px 20px 19px' },
        children: [
          jsx('h2', { style: { margin: 0, textAlign: 'center', fontSize: 24, fontWeight: 800, letterSpacing: '-.045em', lineHeight: 1.2 }, children: 'Trilha UGC 21 Dias' }),
          jsx('p', { style: { margin: '10px 0 18px', color: '#69486d', textAlign: 'center', fontSize: 13, lineHeight: 1.65 }, children: 'Um passo por dia para gravar seus vídeos, montar seu portfólio e apresentar seu trabalho às marcas.' }),
          jsx('ul', {
            style: { listStyle: 'none', margin: '0 0 20px', padding: 0, display: 'grid', gap: 11 },
            children: lines.map(([title, text]) => jsxs('li', {
              style: { display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 13, lineHeight: 1.55, fontWeight: 500 },
              children: [
                jsx('span', { 'aria-hidden': true, style: { flex: '0 0 19px', height: 19, display: 'grid', placeItems: 'center', borderRadius: '50%', background: '#e7f8ee', color: '#18814c', fontSize: 12, fontWeight: 800, marginTop: 1 }, children: '✓' }),
                jsxs('span', { children: [jsx('strong', { style: { fontWeight: 800 }, children: title }), text] }),
              ],
            }, title)),
          }),
          jsxs('div', {
            'data-section': 'price',
            'data-testid': 'br-offer-summary-price',
            style: { padding: '14px 10px 15px', borderRadius: 19, background: '#fff4f7', border: '1px solid #ffe0eb', textAlign: 'center' },
            children: [
              jsx('p', { style: { margin: 0, color: '#9a3762', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.07em' }, children: 'Comece sua Trilha por' }),
              jsx('p', { 'data-price': true, style: { margin: '3px 0 0', fontSize: 46, lineHeight: 1.18, fontWeight: 800, letterSpacing: '-.055em' }, children: g(l.price) }),
              jsx('p', { style: { margin: '5px 0 0', color: '#79597e', fontSize: 12, lineHeight: 1.5, fontWeight: 600 }, children: 'Pagamento único · sem mensalidade' }),
            ],
          }),
          jsxs('p', { style: { margin: '14px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, color: '#236e46', fontSize: 12, lineHeight: 1.5, fontWeight: 700 }, children: [jsx('span', { 'aria-hidden': true, children: '🛡️' }), 'Garantia de ' + l.guaranteeDays + ' dias'] }),
          jsx(E, {
            href: y(),
            onClick: event => { event.preventDefault(); A('offer-summary'); },
            'data-testid': 'checkout',
            'data-track-id': 'offer-summary-checkout',
            'data-cta-anchor': true,
            size: 'xl',
            className: 'w-full',
            style: { fontSize: 14, borderRadius: 18 },
            icon: jsx(D, {}),
            children: 'Quero vender vídeos para marcas',
          }),
          jsx('p', { style: { margin: '11px 0 0', textAlign: 'center', color: '#79597e', fontSize: 11, lineHeight: 1.5 }, children: '🔒 Pagamento protegido pela Cakto' }),
        ],
      }),
    ],
  });
}

export function addBrOfferSummary(source) {
  if (source.includes('function BrOfferSummary()')) return source;
  const info = analyzeJavaScript(source);
  const bridges = info.nodes.filter(node => node.type === 'CallExpression' && node.arguments[1]?.type === 'ObjectExpression' && node.arguments[1].properties.some(property => (property.key?.name ?? property.key?.value) === 'data-section' && literal(property.value) === 'bridge'));
  assert.equal(bridges.length, 1, 'Expected one recovered result bridge');
  const bridge = bridges[0];
  const siblings = info.nodes.find(node => node.type === 'ArrayExpression' && node.elements.includes(bridge));
  assert.ok(siblings, 'Expected result sections to share their original list');
  const index = siblings.elements.indexOf(bridge);
  assert.ok(source.slice(siblings.elements[index - 1].start, siblings.elements[index - 1].end).includes('data-section":`recap`'), 'Summary must immediately follow the result recap');
  const insertion = '(0,K.jsx)(BrOfferSummary,{}),';
  const result = source.slice(0, bridge.start) + insertion + source.slice(bridge.start) + '\n' + BrOfferSummary.toString() + '\n';
  analyzeJavaScript(result);
  return result;
}
