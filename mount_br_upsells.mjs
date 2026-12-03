import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Retain the recovered layouts and personalization; use Cakto's generated
// components for payments. Never infer a purchase from visiting these pages.
const pages = [
  { source: 'index.html', route: '/br/grazie/kit/', file: 'grazie/kit/index.html', embed: 'cakto-upsell.html', offer: '48v4wt6', total: 47, next: '/br/grazie/marche/' },
  { source: 'downsell.html', route: '/br/grazie/marche/', file: 'grazie/marche/index.html', embed: 'cakto-downsell.html', offer: 'nqoyjf9', total: 27, next: '/br/grazie/' },
  { source: 'thanks.html', route: '/br/grazie/', file: 'grazie/index.html' },
];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = [];
for (const page of pages) {
  const original = await readFile(path.join('recovered/br-upsell-kit', page.source), 'utf8');
  let output = original;
  if (page.embed) {
    const start = output.indexOf('  // ---- with ?fsid');
    const end = output.indexOf('\n})();', start);
    assert.ok(start > 0 && end > start, 'Original legacy tracking section changed');
    // Never treat a URL parameter or a thank-you-page view as proof of payment.
    // Confirmed purchases are received only through the authenticated Cakto API.
    output = output.slice(0, start) + `  // The official Cakto component owns the payment and token forwarding.
  function ready() {
    fill();
    setTimeout(function () {
      if (!window.customElements || !customElements.get('cakto-upsell-accept')) {
        document.getElementById('widget').hidden = true;
        document.getElementById('fallback').hidden = false;
      }
    }, 8000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
` + output.slice(end);
    output = output.replace(/\/\/  - Like \/grazie\/,[\s\S]*?Never the name or the email in a request or an href\.\r?\n/, '');
    const embed = (await readFile('recovered/br-upsell-kit/' + page.embed, 'utf8')).replace(/<meta charset="UTF-8">/, '');
    assert.ok(embed.includes(`offer-id="${page.offer}"`), 'Generated Cakto offer must match this step');
    output = output.replace(/<div class="widget" id="widget">[\s\S]*?<!-- \/HOTMART_WIDGET_\w+ -->\s*<\/div>/, '<div class="widget" id="widget">' + embed + '</div>');
    const item = page.source === 'index.html' ? 'Kit' : 'Kit com desconto';
    output = output.replace(/<div class="fallback" id="fallback" hidden>[\s\S]*?<\/div>\s*<\/div>/, `<div class="fallback" id="fallback" hidden>
<p><strong>Não está vendo os botões aqui em cima?</strong> Você também pode comprar com um pagamento normal na Cakto.</p>
<a class="btn" href="https://pay.cakto.com.br/${page.offer}">Comprar o ${item} · R$ ${page.total}</a>
<a class="btn2" href="${page.next}">Não, obrigado →</a>
</div>`);
    output = output.replace(/ No cartão, (?:ele|ela) aparece na fatura como TRILHAUGC(?:KIT|MARCAS)\./, '');
    output = output.replace('Sem os 40 prompts.', 'Incluindo os 40 prompts do Kit Propostas.');
    if (page.source === 'downsell.html') output = output
      .replace('Só a lista já basta?', 'O mesmo Kit por menos?')
      .replace('aria-label="A lista das 60 marcas"', 'aria-label="Kit Propostas com desconto"')
      .replace('A lista é cobrada à parte', 'O Kit é cobrado à parte')
      .replace('30 dias de garantia também na lista.', '30 dias de garantia também no Kit.');
    // Remove obsolete Hotmart-only implementation notes (no visible copy).
    output = output.replace(/<script>\s*\/\/ ==== THIS STEP[\s\S]*?window\.UGC_STEP\s*=\s*([^;]+);/, '<script>\nwindow.UGC_STEP = $1;');
    output = output.replace(/<!-- FUNNEL SCRIPT:[\s\S]*?-->/, '<!-- Original quiz personalization -->');
    output = output.replace(/\/\/ The pages of the post-purchase funnel[\s\S]*?\(function \(\) \{/, '(function () {');
    output = output.replace(/  var fsid = param\('fsid'\);\r?\n/, '');
    output = output.replace(/  var seen = read\(MINE\);[\s\S]*?  write\(MINE, \{ t: now, f: fsid \}\);/, '  write(MINE, { t: now });');
  } else {
    output = output.replace(/<script>\s*\/\/ A purchase in this tab[\s\S]*?<\/script>/, '<!-- Confirmed payments are handled by the server webhook. -->');
    output = output
      .replace('<li><strong>Salve o nosso endereço.</strong> Adicione supporto@piano-ugc.com aos seus contatos, para as nossas respostas não caírem no spam.</li>', '<li><strong>Acesse seus produtos.</strong> Entre na área de membros da Cakto com o mesmo e-mail usado na compra para encontrar os produtos que você adquiriu.</li>')
      .replace('Chega um e-mail de acesso para cada extra, na mesma caixa de entrada: estão todos na sua área de membros da Hotmart.', 'Os produtos extras que você comprou também ficam disponíveis na sua área de membros da Cakto. Use o mesmo e-mail da compra para acessar.')
      .replace(/<footer><p>Trilha UGC é uma marca da GLE DIGITAL LTDA[\s\S]*?<\/p>/, '<footer><p>Trilha UGC é uma marca da GAL NEGOCIOS DIGITAIS LTDA</p>');
  }
  output = output
    .replace(/<p>Trilha UGC é uma marca da GLE DIGITAL LTDA[^<]*<\/p>/, '<p>Trilha UGC é uma marca da GAL NEGOCIOS DIGITAIS LTDA · Pagamentos processados pela Cakto.</p>')
    .replace(/\b(href|src)=(['"])\/(?!\/|br\/)/g, '$1=$2/br/')
    .replaceAll("url('/fonts/", "url('/br/fonts/")
    .replace(/\bugc-(?!br-)/g, 'ugc-br-')
    .replaceAll('Hotmart', 'Cakto')
    .replaceAll('https://consumer.hotmart.com', 'https://app.cakto.com.br/auth/login/');
  // The original CSS is byte-identical. Cakto exposes button parts specifically
  // for customization; scope new rules to the payment components only.
  const style = html => html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  assert.equal(style(output).replaceAll('/br/fonts/', '/fonts/'), style(original), 'Original CSS must remain unchanged');
  if (page.embed) output = output.replace('</head>', `<style id="cakto-button-style">
cakto-upsell-buttons,cakto-upsell-accept,cakto-upsell-reject{display:block;font-family:inherit}
cakto-upsell-accept::part(button){width:100%;box-sizing:border-box;background:linear-gradient(180deg,#f43f6f,#db2763);color:#fff;font-family:inherit;font-weight:800;font-size:18px;padding:17px 20px;border:0;border-radius:16px;box-shadow:0 10px 22px rgba(219,39,99,.28);height:auto;min-height:58px;white-space:normal}
cakto-upsell-reject::part(button){width:100%;box-sizing:border-box;font-family:inherit;color:#765a7c;font-size:14px;padding:14px 6px;min-height:44px;white-space:normal}
</style></head>`);
  assert.ok(!/navigator\.sendBeacon|\/api\/lead\/acquisto|\/api\/funil/.test(output), 'Legacy purchase telemetry must not be reintroduced');
  assert.ok(!/checkout\.hotmart\.com|consumer\.hotmart\.com/.test(output), 'No old payment integration');
  const target = path.join('site/br', page.file);
  output = output.replace(/[ \t]+$/gm, '');
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, output);
  files.push({ route: page.route, source: 'recovered/br-upsell-kit/' + page.source, file: target.replaceAll('\\', '/'), sourceSha256: sha(original), sha256: sha(output), originalStylesUnchanged: true, paymentProvider: 'Cakto', offer: page.offer, total: page.total });
}
const sharedAssets = ['/br/favicon.svg', '/br/fonts/plus-jakarta-sans-latin-wght-normal.woff2', '/br/fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2'];
for (const asset of sharedAssets) await readFile('site' + asset);
await mkdir('reports/br-upsell-kit', { recursive: true });
await writeFile('reports/br-upsell-kit/mount-manifest.json', JSON.stringify({ source: 'https://trilha-ugc.pages.dev/grazie/kit/', files, sharedAssets, paymentIntegration: 'Official Cakto buttons for validated account. Main course: 12 ebooks; order bump: 1 ebook; Kit: 5 paid lesson attachments. Delivery imported and persisted on 2026-12-02.', deliveryReady: true, realPurchaseTested: false }, null, 2) + '\n');
console.log(JSON.stringify({ upsellPages: files.length, route: pages[0].route, originalStylesUnchanged: true, paymentProvider: 'Cakto' }));
