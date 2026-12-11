#!/usr/bin/env node
// render.mjs — draw the explainer page from a fact model.
//   node render.mjs model.json -o page.html [--artifact]
// It runs check.mjs first and draws nothing while the model has errors. Every real contract on the page is copied
// from git at the frozen commit. --artifact also writes page.artifact.html, a body-only copy for an artifact tool.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, parseAt, gitIn } from './check.mjs';
import { layoutMap } from './layout.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const input = argv[0];
const outIdx = argv.indexOf('-o');
if (!input || input.startsWith('-') || outIdx < 0 || !argv[outIdx + 1]) { console.error('usage: node render.mjs model.json -o page.html [--artifact]'); process.exit(2); }
const out = resolve(argv[outIdx + 1]);
const model = JSON.parse(readFileSync(input, 'utf8'));

const { errors, warnings, blob } = check(model);
warnings.forEach((w) => console.log('⚠ ' + w));
if (errors.length) { errors.forEach((e) => console.log('✗ ' + e)); console.log('\n✗ ' + errors.length + ' error(s): nothing rendered'); process.exit(1); }

const layout = layoutMap(model);

// real contracts, copied from the commit the check read
const quotes = {}, quotedFiles = new Set();
for (const s of model.seams || []) for (const c of [s.contract, s.today]) for (const sl of (c?.kind === 'real' ? c.slices : [])) {
  const p = parseAt(sl);
  quotes[sl] = { path: p.path, start: p.start, text: blob(p.path).slice(p.start - 1, p.end).join('\n') };
  quotedFiles.add(p.path);
}

// cited files that changed between the frozen commit and the tip of the default branch
const code = model.code;
let drift = null;
if (code.tip && code.tip !== code.sha) {
  const cited = new Set(quotedFiles);
  const add = (at) => { if (at) cited.add(parseAt(at).path); };
  for (const m of model.modules) { (m.where || []).forEach((w) => add(w.at)); (m.imports || []).forEach((i) => add(i.at)); }
  for (const kind of ['confirmed', 'contradicted', 'unverifiable']) (model.checked?.[kind] || []).forEach((it) => add(it.evidence?.at));
  const r = gitIn(code.repo)('diff', '--no-ext-diff', '--no-textconv', '--name-only', code.sha, code.tip, '--', ...cited);
  if (r.status !== 0) { console.log('✗ git diff ' + code.sha.slice(0, 7) + ' ' + code.tip.slice(0, 7) + ' failed: ' + r.err.trim()); process.exit(1); }
  drift = { tip: code.tip, changed: r.out.split('\n').filter(Boolean) };
}

const data = { model: { ...model, code: { ...code, repo: basename(code.repo) } }, layout, quotes, drift };
const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const page = readFileSync(join(here, '../assets/page.html'), 'utf8').replace('@TITLE@', () => escHtml(model.title)).replace('@DATA@', () => json);
writeFileSync(out, page);

console.log('✓ ' + out + '  ' + (Buffer.byteLength(page) / 1024).toFixed(0) + ' KB');
console.log('  design text on the page from: ' + [model.doc.path, ...(model.doc.read || [])].join(', '));
console.log('  code quoted on the page from: ' + ([...quotedFiles].sort().join(', ') || 'no file'));
if (drift) console.log('  cited files changed between ' + code.sha.slice(0, 7) + ' and the tip ' + code.tip.slice(0, 7) + ': ' + (drift.changed.join(', ') || 'none'));
if (argv.includes('--artifact')) {   // the artifact tool wraps a page in its own document shell: give it the content only
  const body = page.replace(/<!doctype[^>]*>\s*/i, '').replace(/<\/?html\b[^>]*>\s*/gi, '').replace(/<meta\b[^>]*>\s*/gi, '').replace(/<\/?head\b[^>]*>\s*/gi, '').replace(/<\/?body\b[^>]*>\s*/gi, '');
  const artPath = out.replace(/\.html?$/, '') + '.artifact.html';
  writeFileSync(artPath, body);
  console.log('✓ ' + artPath + '  publish this one');
}
