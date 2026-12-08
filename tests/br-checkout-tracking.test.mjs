import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { parse } from 'acorn';
import { cleanBrJavaScript } from '../lib/remove-br-tracking.mjs';

const cleaned = cleanBrJavaScript(await readFile('site/br/assets/index-CsqgZ4_P.js', 'utf8'));
const names = new Set(['wr', 'Pr', 'Dr', 'Or', 'kr', 'Ar']);
const functions = parse(cleaned, { ecmaVersion: 'latest', sourceType: 'module' }).body
  .filter(node => node.type === 'FunctionDeclaration' && names.has(node.id.name))
  .map(node => cleaned.slice(node.start, node.end)).join('\n');

test('BR checkout redirects with UTMs without sending Meta checkout or purchase', () => {
  const meta = [], redirects = [], timers = [], stored = new Map();
  const context = vm.createContext({ URL, URLSearchParams, Nr: false, sr: true,
    w: { checkoutUrl: 'https://pay.cakto.com.br/v8qxm9z_1402518', productName: 'Trilha UGC 21 Dias', price: 29.9 },
    Ve: { utm: 'utms', backToOffer: 'back' }, Er: /^utm_/, Cr: event => meta.push(event),
    ze: (scope, key, value) => stored.set(key, value), Re: (scope, key) => stored.get(key),
    window: { location: { search: '?utm_source=FB&utm_campaign=campanha&utm_content=anuncio', assign: url => redirects.push(url) },
      setTimeout: callback => timers.push(callback) } });
  vm.runInContext(functions, context);
  vm.runInContext('wr("ViewContent",{content_category:"quiz"});wr("InitiateCheckout",{});wr("Purchase",{});Pr("offer-summary");Pr("offer-summary");', context);
  timers.splice(0).forEach(callback => callback());
  assert.deepEqual(meta.map(event => event.name), ['ViewContent']);
  assert.equal(redirects.length, 1, 'Repeated clicks remain guarded');
  const checkout = new URL(redirects[0]);
  assert.equal(checkout.pathname, '/v8qxm9z_1402518');
  assert.equal(checkout.searchParams.get('utm_campaign'), 'campanha');
  assert.equal(checkout.searchParams.get('utm_content'), 'anuncio');
  assert.ok(stored.get('back'));
  vm.runInContext('Pr("return-offer",{code:"z752258y",price:24.9});', context);
  timers.splice(0).forEach(callback => callback());
  const returnOffer = new URL(redirects[1]);
  assert.equal(returnOffer.pathname, '/vo43ibm');
  assert.equal(returnOffer.searchParams.get('utm_source'), 'FB');
  assert.deepEqual(meta.map(event => event.name), ['ViewContent']);
});

test('the real GAL collector still records the purchase-button click and checkout', async () => {
  const requests = [], listeners = {}, stored = new Map(), meta = [];
  const step = { dataset: { step: 'result', kind: 'result' }, hasAttribute: name => name === 'data-quiz-result' };
  const button = { dataset: { trackId: 'offer-summary-checkout' }, textContent: 'Quero começar',
    closest: selector => selector === '[data-analytics-ignore]' ? null : selector === '[data-quiz-step],[data-step]' ? step : selector === '[data-section],[data-quiz-section]' ? null : button,
    matches: () => false, querySelector: () => null, hasAttribute: () => false,
    getAttribute: name => name === 'href' ? 'https://pay.cakto.com.br/v8qxm9z_1402518' : null };
  const sandbox = { URL, URLSearchParams, Blob, crypto: webcrypto, performance,
    sessionStorage: { getItem: key => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) },
    navigator: { userAgent: 'test browser' }, location: { pathname: '/br/', search: '?utm_source=FB' },
    matchMedia: () => ({ matches: false }), screen: { width: 1280, height: 900 }, innerHeight: 900, scrollY: 0,
    setInterval() {}, setTimeout() {}, addEventListener() {}, fbq: (...args) => meta.push(args),
    MutationObserver: class { observe() {} },
    fetch: async (url, options) => { requests.push(JSON.parse(options.body)); return { ok: true }; } };
  sandbox.window = sandbox;
  sandbox.document = { hidden: false, scrollingElement: { scrollHeight: 900 }, documentElement: {},
    currentScript: { src: 'https://pulse.example/quiz-analytics.js', dataset: { test: '1', offer: 'test-offer', key: 'test-key', flow: JSON.stringify([{ id: 'result', kind: 'result' }]) } },
    querySelector: () => step, querySelectorAll: () => [], addEventListener: (name, callback) => { listeners[name] = callback; } };
  vm.runInNewContext(await readFile('site/quiz-analytics.js', 'utf8'), sandbox);
  listeners.click({ target: button });
  await sandbox.QuizAnalytics.flush();
  const events = requests.flatMap(request => request.events);
  assert.equal(events.filter(event => event.type === 'click' && event.button === 'offer-summary-checkout').length, 1);
  assert.equal(events.filter(event => event.type === 'checkout' && event.button === 'offer-summary-checkout').length, 1);
  assert.equal(meta.length, 0, 'GAL events do not depend on Meta tracking');
});
