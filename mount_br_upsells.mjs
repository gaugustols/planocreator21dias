import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Recovery of the original public HTML, not a redesign. The Hotmart widget is
// retained for fidelity; linking this offer to Cakto is a separate setup step.
const pages = [
  { source: 'index.html', route: '/br/grazie/kit/', file: 'grazie/kit/index.html' },
  { source: 'thanks.html', route: '/br/grazie/', file: 'grazie/index.html' },
];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const files = [];
for (const page of pages) {
  const original = await readFile(path.join('recovered/br-upsell-kit', page.source), 'utf8');
  let output = original;
  if (page.source === 'index.html') {
    const start = output.indexOf('  // ---- with ?fsid');
    const end = output.indexOf('  // ---- the one-click widget');
    assert.ok(start > 0 && end > start, 'Original legacy tracking section changed');
    // Never treat a URL parameter or a thank-you-page view as proof of payment.
    // Confirmed purchases are received only through the authenticated Cakto API.
    output = output.slice(0, start) + '  // Confirmed payments are handled by the server webhook.\n\n' + output.slice(end);
    output = output.replace(/\/\/  - Like \/grazie\/,[\s\S]*?Never the name or the email in a request or an href\.\r?\n/, '');
  } else {
    output = output.replace(/<script>\s*\/\/ A purchase in this tab[\s\S]*?<\/script>/, '<!-- Confirmed payments are handled by the server webhook. -->');
  }
  output = output
    .replace(/\b(href|src)=(['"])\/(?!\/|br\/)/g, '$1=$2/br/')
    .replaceAll("url('/fonts/", "url('/br/fonts/")
    .replace(/\bugc-(?!br-)/g, 'ugc-br-');
  // All visible copy, markup and styles remain the original. Only local paths,
  // quiz storage keys and obsolete analytics side effects are adjusted.
  const style = html => html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  assert.equal(style(output).replaceAll('/br/fonts/', '/fonts/'), style(original), 'Original CSS must remain unchanged');
  const visible = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<!--[^]*?-->/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(visible(output), visible(original), 'Original visible copy must remain unchanged');
  assert.ok(!/navigator\.sendBeacon|\/api\/lead\/acquisto|\/api\/funil/.test(output), 'Legacy purchase telemetry must not be reintroduced');
  const target = path.join('site/br', page.file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, output);
  files.push({ route: page.route, source: 'recovered/br-upsell-kit/' + page.source, file: target.replaceAll('\\', '/'), sourceSha256: sha(original), sha256: sha(output), visibleCopyUnchanged: true, stylesUnchanged: true });
}
const sharedAssets = ['/br/favicon.svg', '/br/fonts/plus-jakarta-sans-latin-wght-normal.woff2', '/br/fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2'];
for (const asset of sharedAssets) await readFile('site' + asset);
await mkdir('reports/br-upsell-kit', { recursive: true });
await writeFile('reports/br-upsell-kit/mount-manifest.json', JSON.stringify({ source: 'https://trilha-ugc.pages.dev/grazie/kit/', price: 'R$ 47', files, sharedAssets, paymentIntegration: 'Original Hotmart widget preserved; Cakto upsell not yet configured.' }, null, 2) + '\n');
console.log(JSON.stringify({ upsellPages: files.length, route: pages[0].route, visibleCopyUnchanged: true, stylesUnchanged: true }));
