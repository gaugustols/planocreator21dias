import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'acorn';

const steps = [
  { route: 'kit', source: 'index.html', offer: '34ba4oh', type: 'upsell', price: '47', reject: 'https://planocreator21dias.vercel.app/br/grazie/marche/' },
  { route: 'marche', source: 'downsell.html', offer: 'nxdvq6e', type: 'downsell', price: '27', reject: 'https://planocreator21dias.vercel.app/br/grazie/' },
];
for (const step of steps) test(`${step.type}: correct offer, destinations and no browser purchase claims`, async () => {
  const html = await readFile(`site/br/grazie/${step.route}/index.html`, 'utf8');
  const original = await readFile(`recovered/br-upsell-kit/${step.source}`, 'utf8');
  const mainStyle = h => h.match(/<style>([\s\S]*?)<\/style>/)[1].replaceAll('/br/fonts/', '/fonts/');
  assert.equal(mainStyle(html), mainStyle(original));
  assert.ok(html.includes(`price: '${step.price}'`));
  const accept = html.match(/<cakto-upsell-accept\s[\s\S]*?>/)[0];
  const reject = html.match(/<cakto-upsell-reject\s[\s\S]*?>/)[0];
  assert.ok(accept.includes(`offer-id="${step.offer}"`));
  assert.ok(accept.includes(`offer-type="${step.type}"`));
  assert.ok(accept.includes('upsell-accept-url="https://planocreator21dias.vercel.app/br/grazie/"'));
  assert.ok(accept.includes(`upsell-reject-url="${step.reject}"`));
  assert.ok(reject.includes(`upsell-reject-url="${step.reject}"`));
  assert.ok(html.includes('https://caktoscripts.nyc3.cdn.digitaloceanspaces.com/upsell.js'));
  assert.doesNotMatch(html, /checkout\.hotmart|consumer\.hotmart|navigator\.sendBeacon|\/api\/q|\/api\/lead\/acquisto|ugc-br-bought|Sem os 40 prompts/);
  assert.ok(html.includes('40 prompts'));
  assert.ok(html.includes('30 dias de garantia também no Kit.'));
  const fallback = html.match(/<div class="fallback" id="fallback" hidden>[\s\S]*?<\/div>/)[0];
  assert.ok(fallback.includes(`href="${new URL(step.reject).pathname}"`));
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) parse(m[1], { ecmaVersion: 'latest' });
});

test('final page offers Cakto access without reporting a purchase from a page view', async () => {
  const html = await readFile('site/br/grazie/index.html', 'utf8');
  const original = await readFile('recovered/br-upsell-kit/thanks.html', 'utf8');
  const mainStyle = h => h.match(/<style>([\s\S]*?)<\/style>/)[1].replaceAll('/br/fonts/', '/fonts/');
  assert.equal(mainStyle(html), mainStyle(original));
  assert.ok(html.includes('href="https://app.cakto.com.br/auth/login/"'));
  assert.ok(html.includes('GAL NEGOCIOS DIGITAIS LTDA'));
  assert.ok(html.includes('mesmo e-mail usado na compra'));
  assert.doesNotMatch(html, /Hotmart|GLE DIGITAL|58\.857\.150|supporto@piano-ugc|<script\b|upsellToken|\/api\/q|ugc-br-bought/);
});

test('dedicated routes precede the Brazilian quiz fallback', async () => {
  const { rewrites } = JSON.parse(await readFile('vercel.json', 'utf8'));
  const fallback = rewrites.findIndex(x => x.source.startsWith('/br/(('));
  assert.ok(fallback > 0);
  for (const step of steps) for (const suffix of ['', '/']) {
    const index = rewrites.findIndex(x => x.source === `/br/grazie/${step.route}${suffix}`);
    assert.ok(index >= 0 && index < fallback);
    assert.equal(rewrites[index].destination, `/br/grazie/${step.route}/index.html`);
  }
  for (const suffix of ['', '/']) {
    const index = rewrites.findIndex(x => x.source === `/br/grazie${suffix}`);
    assert.ok(index >= 0 && index < fallback);
    assert.equal(rewrites[index].destination, '/br/grazie/index.html');
  }
});
