import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { analyzeJavaScript, literal } from '../lib/assets.mjs';
import { addBrOfferSummary } from '../lib/br-offer-summary.mjs';

const original = await readFile('recovered/br/assets/ResultScreen-CbSB5OWy.js', 'utf8');
const updated = addBrOfferSummary(original);
const info = analyzeJavaScript(updated);
const component = info.nodes.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'BrOfferSummary');

test('the summary is the only result markup change, directly after the recap', () => {
  const restored = updated.replace('(0,K.jsx)(BrOfferSummary,{}),', '').replace('\n' + updated.slice(component.start, component.end) + '\n', '');
  assert.equal(restored, original);
  assert.equal(addBrOfferSummary(updated), updated);
});

test('approved offer uses current price, guarantee, checkout handler and an observable price block', () => {
  const clicks = [];
  const jsx = (type, props) => ({ type, props });
  const sandbox = { K: { jsx, jsxs: jsx }, E: 'button', D: 'arrow', l: { price: 29.9, guaranteeDays: 30 }, g: value => 'R$ ' + value.toFixed(2).replace('.', ','), y: () => 'https://pay.cakto.com.br/test?utm_campaign=kept', A: position => clicks.push(position) };
  const tree = vm.runInNewContext(updated.slice(component.start, component.end) + ';BrOfferSummary()', sandbox);
  const nodes = [];
  function walk(value) { if (Array.isArray(value)) return value.forEach(walk); if (!value || typeof value !== 'object') return; if (value.props) { nodes.push(value); walk(value.props.children); } }
  walk(tree);
  assert.equal(nodes.filter(node => node.props['data-section'] === 'price').length, 1);
  assert.ok(nodes.some(node => node.props.children === 'R$ 29,90'));
  assert.ok(nodes.some(node => Array.isArray(node.props.children) && node.props.children.includes('Garantia de 30 dias')));
  const button = nodes.find(node => node.props['data-testid'] === 'checkout');
  assert.equal(button.props.href, sandbox.y());
  assert.equal(button.props['data-track-id'], 'offer-summary-checkout');
  let prevented = false;
  button.props.onClick({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(clicks, ['offer-summary']);
  assert.equal(nodes.filter(node => node.type === 'li').length, 4);
});
