#!/usr/bin/env node
// check.mjs — validate a plan-explain fact model against the code at its frozen commit.
//   node check.mjs model.json     errors block the render (exit 1); warnings go to the hand-over
//   node check.mjs --selftest     run the rules on an invented model in a temporary git repository
// The rules are listed in references/fact-model.md. render.mjs runs check() before it draws anything.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Same patterns as pr-explain's pack.mjs: text that looks like a credential never goes on a page.
export const SECRET_TEXT = /sk-ant-|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abeprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.|(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["'][^"'\s$<{]{12,}["']/i;

const STATUSES = ['new', 'changed', 'kept', 'removed', 'outside'];
const VIEWS = ['after', 'today', 'both'];
const CONTRACT_KINDS = ['real', 'proposed', 'sketch', 'undecided'];
const HOP_KINDS = ['call', 'return', 'local'];
const HOP_MARKS = ['new', 'changed', 'same'];
const MAX_BOXES = 14, MAX_SUMMARY_WORDS = 40, MAX_ANSWER_SENTENCES = 3, MAX_SENTENCE_WORDS = 25;

/** git in one repository, for commands that read objects only; hooks and fsmonitor are off. */
export function gitIn(repo) {
  return (...args) => {
    const r = spawnSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-C', repo, ...args],
      { encoding: 'utf8', maxBuffer: 64e6, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat' } });
    return { status: r.status, out: r.stdout || '', err: r.stderr || '' };
  };
}

/** "path", "path:12" or "path:12-30" → {path, start?, end?} */
export function parseAt(at) {
  const m = String(at).match(/^([^:]+?)(?::(\d+)(?:-(\d+))?)?$/);
  if (!m) return null;
  return { path: m[1], start: m[2] ? +m[2] : undefined, end: m[3] ? +m[3] : m[2] ? +m[2] : undefined };
}

const wordCount = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
/** sentences of a text; a full stop inside backticks (a path, a method) ends none */
export function sentences(t) {
  const masked = String(t || '').replace(/`[^`]*`/g, (m) => m.replace(/[.!?]/g, '_'));
  return masked.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

/**
 * Validate a fact model. Returns {errors, warnings, blob}; blob(path) gives the lines of a file at the
 * frozen commit (cached), so the renderer quotes exactly what the check read.
 */
export function check(model) {
  const errors = [], warnings = [];
  const err = (m) => errors.push(m), warn = (m) => warnings.push(m);
  const M = model || {};
  const code = M.code || {};
  const git = gitIn(code.repo || '.');
  const blobs = new Map();
  const blob = (path) => {
    if (blobs.has(path)) return blobs.get(path);
    let lines = null;
    if (!/^[-/]|(^|\/)\.\.(\/|$)/.test(path)) { const r = git('cat-file', 'blob', code.sha + ':' + path); if (r.status === 0) lines = r.out.replace(/\n$/, '').split('\n'); }
    blobs.set(path, lines); return lines;
  };

  // ── the document and the commit ──
  for (const k of ['title', 'summary']) if (!M[k]) err(k + ' is missing');
  if (!M.doc?.path) err('doc.path is missing');
  if (!code.repo) err('code.repo is missing');
  if (!/^[0-9a-f]{40}$/.test(code.sha || '')) err('code.sha must be a full 40-character commit id, got "' + code.sha + '"');
  else if (code.repo && git('cat-file', '-e', code.sha + '^{commit}').status !== 0) err('code.sha ' + code.sha + ' is not a commit in ' + code.repo);
  if (code.tip && (!/^[0-9a-f]{40}$/.test(code.tip) || git('cat-file', '-e', code.tip + '^{commit}').status !== 0)) err('code.tip "' + code.tip + '" is not a full commit id in ' + code.repo);
  const gitOk = !errors.length;   // without a repository and a commit, the location rules cannot run
  if (wordCount(M.summary) > MAX_SUMMARY_WORDS) warn('summary has ' + wordCount(M.summary) + ' words, more than ' + MAX_SUMMARY_WORDS);

  // ── ids ──
  const groups = M.groups || [], modules = M.modules || [], seams = M.seams || [], decisions = M.decisions || [];
  if (!modules.length) err('modules is empty');
  const seen = new Map();
  const claim = (id, what) => { if (!id) { err(what + ' has no id'); return; } if (seen.has(id)) err('id "' + id + '" is used twice (' + seen.get(id) + ', ' + what + ')'); else seen.set(id, what); };
  groups.forEach((g) => claim(g.id, 'group')); modules.forEach((m) => { claim(m.id, 'module'); (m.members || []).forEach((x) => claim(x.id, 'member of ' + m.id)); });
  seams.forEach((s) => claim(s.id, 'seam')); decisions.forEach((d) => claim(d.id, 'decision'));
  const mod = Object.fromEntries(modules.map((m) => [m.id, m])), seam = Object.fromEntries(seams.map((s) => [s.id, s]));
  const groupIds = new Set(groups.map((g) => g.id)), decisionIds = new Set(decisions.map((d) => d.id));

  // ── locations at the frozen commit ──
  const checkAt = (at, where, needLines) => {
    const p = parseAt(at); if (!p) { err(where + ': "' + at + '" is not path, path:line or path:start-end'); return; }
    if (needLines && p.start === undefined) { err(where + ': "' + at + '" needs line numbers'); return; }
    if (!gitOk) return;
    const lines = blob(p.path);
    if (!lines && p.start === undefined && !needLines && git('cat-file', '-t', code.sha + ':' + p.path).out.trim() === 'tree') return;   // a folder
    if (!lines) { err(where + ': ' + p.path + ' does not exist at ' + code.sha.slice(0, 7)); return; }
    if (p.start !== undefined && !(p.start >= 1 && p.start <= p.end && p.end <= lines.length)) err(where + ': ' + at + ' is outside the file (' + lines.length + ' lines at ' + code.sha.slice(0, 7) + ')');
  };

  // ── modules and the grid ──
  const cells = new Map();
  for (const m of modules) {
    const at = 'module ' + m.id;
    if (!STATUSES.includes(m.status)) err(at + ': status "' + m.status + '" is not one of ' + STATUSES.join(', '));
    if (!m.name) err(at + ': name is missing');
    if (!m.does) err(at + ': does is missing');
    if (!groupIds.has(m.group)) err(at + ': group "' + m.group + '" does not exist');
    if (!Number.isInteger(m.row) || !Number.isInteger(m.col) || m.row < 0 || m.col < 0) err(at + ': row and col must be integers from 0');
    else { const key = m.row + ',' + m.col; if (cells.has(key)) err(at + ': cell ' + key + ' is taken by ' + cells.get(key)); else cells.set(key, m.id); }
    (m.where || []).forEach((w, i) => {
      const kinds = ['at', 'proposed', 'note'].filter((k) => k in w);
      if (kinds.length !== 1) err(at + ': where[' + i + '] needs exactly one of at, proposed, note');
      else if (w.at) checkAt(w.at, at + ' where', false);
    });
    (m.decisions || []).forEach((d) => { if (!decisionIds.has(d)) err(at + ': decision "' + d + '" does not exist'); });
    for (const imp of m.imports || []) {
      const t = mod[imp.module], ia = at + ' imports ' + imp.module;
      if (!t) { err(ia + ': no such module'); continue; }
      if (!m.package || !t.package) err(ia + ': both modules need a package to draw an import (keep the rule in mayImport instead)');
      else if (m.package === t.package) err(ia + ': both are in package ' + m.package + '; an import joins two packages');
      if (!imp.at && !imp.source) err(ia + ': needs at (the import line) or source (the design section)');
      if (imp.at) checkAt(imp.at, ia, true);
    }
  }
  // a group frame is the rectangle of its members' cells; no other module may sit inside it
  for (const g of groups) {
    const ms = modules.filter((m) => m.group === g.id && Number.isInteger(m.row) && Number.isInteger(m.col));
    if (!ms.length) { err('group ' + g.id + ' has no modules'); continue; }
    const r0 = Math.min(...ms.map((m) => m.row)), r1 = Math.max(...ms.map((m) => m.row)), c0 = Math.min(...ms.map((m) => m.col)), c1 = Math.max(...ms.map((m) => m.col));
    for (const m of modules) if (m.group !== g.id && m.row >= r0 && m.row <= r1 && m.col >= c0 && m.col <= c1) err('group ' + g.id + ': module ' + m.id + ' (group ' + m.group + ') sits inside its frame (rows ' + r0 + '-' + r1 + ', cols ' + c0 + '-' + c1 + ')');
  }
  if (modules.length > MAX_BOXES) warn('the map has ' + modules.length + ' boxes, more than ' + MAX_BOXES + '; merge siblings into a box with members, or move kept modules to omitted');

  // ── seams and contracts ──
  const checkContract = (c, at) => {
    if (!c || !CONTRACT_KINDS.includes(c.kind)) { err(at + ': kind must be one of ' + CONTRACT_KINDS.join(', ')); return; }
    if (c.kind === 'real') { if (!c.slices?.length) err(at + ': a real contract needs slices'); (c.slices || []).forEach((s) => checkAt(s, at, true)); }
    if ((c.kind === 'proposed' || c.kind === 'sketch') && !c.code) err(at + ': a ' + c.kind + ' contract needs code');
    if (c.kind === 'undecided' && !c.purpose) err(at + ': an undecided contract needs its purpose');
  };
  for (const s of seams) {
    const at = 'seam ' + s.id;
    for (const k of ['label', 'crosses', 'source']) if (!s[k]) err(at + ': ' + k + ' is missing');
    if (!VIEWS.includes(s.views)) err(at + ': views must be one of ' + VIEWS.join(', '));
    for (const side of ['from', 'to']) { if (!s[side]?.length) err(at + ': ' + side + ' is empty'); (s[side] || []).forEach((id) => { if (!mod[id]) err(at + ': ' + side + ' names no module "' + id + '"'); }); }
    checkContract(s.contract, at + ' contract');
    if (s.today) checkContract(s.today, at + ' today');
  }

  // ── the case ──
  const c = M.case;
  if (c) {
    if (!c.source) err('case: source is missing');
    if (!c.input) err('case: input is missing');
    if (!c.after?.length) err('case: after has no hops');
    const hops = (view, list) => (list || []).forEach((h, i) => {
      const at = 'case.' + view + '[' + i + ']';
      const a = mod[h.from], b = mod[h.to];
      if (!a) err(at + ': from names no module "' + h.from + '"');
      if (!b) err(at + ': to names no module "' + h.to + '"');
      if (!h.value) err(at + ': value is missing');
      if (!h.why) err(at + ': why is missing');
      if (!HOP_KINDS.includes(h.kind)) err(at + ': kind must be one of ' + HOP_KINDS.join(', '));
      if (!HOP_MARKS.includes(h.mark)) err(at + ': mark must be one of ' + HOP_MARKS.join(', '));
      for (const [f, box] of [['fromMember', a], ['toMember', b]]) if (h[f] && !(box?.members || []).some((x) => x.id === h[f])) err(at + ': ' + f + ' "' + h[f] + '" is not a member of that box');
      if (h.kind === 'local') {
        if (h.seam) err(at + ': a local hop has no seam');
        if (h.from !== h.to) err(at + ': a local hop stays in one module (from = to)');
        if (!h.action) err(at + ': a local hop needs an action');
        return;
      }
      if (!h.seam) { if (h.from === h.to) err(at + ': a hop inside one module is kind local'); if (!h.action) err(at + ': a hop without a seam needs an action'); return; }
      const s = seam[h.seam]; if (!s) { err(at + ': seam "' + h.seam + '" does not exist'); return; }
      if (s.views !== 'both' && s.views !== view) err(at + ': seam ' + s.id + ' belongs to the ' + s.views + ' view, not ' + view);
      const [src, dst] = h.kind === 'call' ? [s.from, s.to] : [s.to, s.from];
      if (!src.includes(h.from) || !dst.includes(h.to)) err(at + ': a ' + h.kind + ' on seam ' + s.id + ' goes from {' + src.join(',') + '} to {' + dst.join(',') + '}, not ' + h.from + ' → ' + h.to);
    });
    hops('after', c.after); if (c.today) hops('today', c.today);
  }

  // ── the closing list ──
  const lists = M.checked || {};
  for (const kind of ['confirmed', 'contradicted', 'unverifiable']) (lists[kind] || []).forEach((it, i) => {
    const at = 'checked.' + kind + '[' + i + ']', e = it.evidence || {};
    if (!it.claim) err(at + ': claim is missing');
    if (!it.docAt) err(at + ': docAt is missing');
    const forms = ['at', 'search', 'reason'].filter((k) => k in e);
    if (forms.length !== 1) { err(at + ': evidence needs exactly one of at, search, reason'); return; }
    if (e.reason !== undefined && kind !== 'unverifiable') err(at + ': a reason is evidence only for an unverifiable item');
    if (kind === 'unverifiable' && e.reason === undefined) err(at + ': an unverifiable item gives its reason');
    if (e.at) checkAt(e.at, at, true);
    if (e.search) {
      if (typeof e.found !== 'boolean') err(at + ': search evidence needs found: true or false');
      if (!gitOk) return;
      let r, found;
      if (e.search.op === 'grep') {
        if (!e.search.pattern) { err(at + ': grep needs a pattern'); return; }
        const specs = [].concat(e.search.pathspec || []);
        // a path that names nothing at the commit would make any absence look proven
        const missing = specs.filter((p) => !/[*?[]/.test(p) && git('ls-tree', code.sha, '--', p.replace(/\/$/, '')).out.trim() === '');
        if (missing.length) { err(at + ': pathspec ' + missing.join(', ') + ' names nothing at ' + code.sha.slice(0, 7)); return; }
        r = git('grep', '-q', '-I', '-E', '-e', e.search.pattern, code.sha, '--', ...specs);
        if (r.status !== 0 && r.status !== 1) { err(at + ': git grep failed (exit ' + r.status + '): ' + r.err.trim()); return; }
        found = r.status === 0;
      } else if (e.search.op === 'ls-tree') {
        if (!e.search.path) { err(at + ': ls-tree needs a path'); return; }
        r = git('ls-tree', code.sha, '--', e.search.path);
        if (r.status !== 0) { err(at + ': git ls-tree failed (exit ' + r.status + '): ' + r.err.trim()); return; }
        found = r.out.trim() !== '';
      } else { err(at + ': search op must be grep or ls-tree'); return; }
      if (found !== e.found) err(at + ': the search ' + JSON.stringify(e.search) + ' found ' + (found ? 'a match' : 'nothing') + ' at ' + code.sha.slice(0, 7) + ', the model says found: ' + e.found);
    }
  });

  // ── layout hints ──
  for (const id of Object.keys(M.layout?.labelPair || {})) if (!seam[id]) err('layout.labelPair: seam "' + id + '" does not exist');

  // ── words ──
  const answer = (t, at) => { if (!t) return; const ss = sentences(t); if (ss.length > MAX_ANSWER_SENTENCES) warn(at + ': ' + ss.length + ' sentences, more than ' + MAX_ANSWER_SENTENCES); ss.forEach((s) => { if (wordCount(s) > MAX_SENTENCE_WORDS) warn(at + ': a sentence of ' + wordCount(s) + ' words ("' + s.slice(0, 40) + '…")'); }); };
  modules.forEach((m) => ['does', 'owns', 'mayImport'].forEach((k) => answer(m[k], 'module ' + m.id + ' ' + k)));
  seams.forEach((s) => ['crosses', 'mustNotCross'].forEach((k) => answer(s[k], 'seam ' + s.id + ' ' + k)));
  if (c) for (const view of ['after', 'today']) (c[view] || []).forEach((h, i) => answer(h.why, 'case.' + view + '[' + i + '] why'));

  // ── secrets: in the model and in every slice the page will quote ──
  const strings = []; (function walk(v) { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(M);
  if (strings.some((s) => SECRET_TEXT.test(s))) err('the model holds text that looks like a secret');
  if (gitOk) for (const s of seams) for (const ct of [s.contract, s.today]) for (const sl of (ct?.kind === 'real' ? ct.slices || [] : [])) {
    const p = parseAt(sl), lines = p && blob(p.path);
    if (lines && p.start && lines.slice(p.start - 1, p.end).some((l) => SECRET_TEXT.test(l))) err('seam ' + s.id + ': ' + sl + ' looks like it holds a secret; it cannot go on the page');
  }

  return { errors, warnings, blob };
}

// ───────────────────────── self-test ─────────────────────────
function selftest() {
  const dir = mkdtempSync(join(tmpdir(), 'plan-explain-selftest-'));
  const sh = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  try {
    sh('init', '-q');
    mkdirSync(join(dir, 'shop/cart'), { recursive: true }); mkdirSync(join(dir, 'shop/price'), { recursive: true });
    writeFileSync(join(dir, 'shop/cart/cart.go'), ['package cart', '', 'import "shop/price"', '', 'type Cart struct{ Items []int }', '', 'func (c Cart) Total() int {', '\treturn price.Sum(c.Items)', '}', ''].join('\n'));
    writeFileSync(join(dir, 'shop/price/price.go'), ['package price', '', '// Sum adds item prices in cents.', 'func Sum(items []int) int {', '\tt := 0', '\tfor _, i := range items {', '\t\tt += i', '\t}', '\treturn t', '}', ''].join('\n'));
    sh('add', '.'); sh('commit', '-qm', 'shop');
    const sha = sh('rev-parse', 'HEAD').trim();
    const base = () => ({
      title: 'Discounts in the cart', summary: 'The cart asks a new discount module before it sums the prices.',
      doc: { path: 'docs/discounts.md' }, code: { repo: dir, sha, ref: 'HEAD' },
      groups: [{ id: 'g1', label: 'shop' }],
      modules: [
        { id: 'cart', name: 'cart.Cart', package: 'shop/cart', status: 'changed', group: 'g1', row: 0, col: 0, does: 'Holds the items.', where: [{ at: 'shop/cart/cart.go:5-9' }], imports: [{ module: 'price', at: 'shop/cart/cart.go:3' }], decisions: ['d1'] },
        { id: 'price', name: 'price.Sum', package: 'shop/price', status: 'kept', group: 'g1', row: 0, col: 1, does: 'Adds the prices.', where: [{ at: 'shop/price/price.go' }] },
        { id: 'disc', name: 'discount', status: 'new', undecided: true, group: 'g1', row: 1, col: 0, does: 'Takes a share off.', where: [] },
      ],
      seams: [
        { id: 's1', label: 'Sum(items)', from: ['cart'], to: ['price'], views: 'both', contract: { kind: 'real', slices: ['shop/price/price.go:3-4'] }, crosses: 'Prices in cents.', source: 'Design' },
        { id: 's2', label: 'discount', from: ['cart'], to: ['disc'], views: 'after', contract: { kind: 'undecided', purpose: 'Get the share to take off.' }, crosses: 'The items.', source: 'Design' },
      ],
      case: { source: 'the document', input: 'Two items of 100 and 250 cents.', after: [
        { from: 'cart', to: 'disc', seam: 's2', kind: 'call', value: '[100, 250]', why: 'The cart owns the items.', mark: 'new' },
        { from: 'disc', to: 'cart', seam: 's2', kind: 'return', value: '10%', why: 'The discount owns the rule.', mark: 'new' },
        { from: 'cart', to: 'price', seam: 's1', kind: 'call', value: '[90, 225]', why: 'Price owns the sum.', mark: 'changed' },
        { from: 'price', to: 'price', kind: 'local', action: 'add the cents', value: '315', why: 'Only price adds.', mark: 'same' },
      ] },
      decisions: [{ id: 'd1', choice: 'Discount before the sum.', reason: 'Sum stays simple.', source: 'Design' }],
      checked: {
        confirmed: [{ claim: 'Sum takes cents.', docAt: 'Design', evidence: { at: 'shop/price/price.go:3' } }, { claim: 'Cart calls Sum.', docAt: 'Design', evidence: { search: { op: 'grep', pattern: 'price\\.Sum\\(', pathspec: 'shop' }, found: true } }],
        contradicted: [{ claim: 'A discount package exists.', docAt: 'Design', evidence: { search: { op: 'ls-tree', path: 'shop/discount' }, found: false } }],
        unverifiable: [{ claim: 'The shop front shows the share.', docAt: 'Design', evidence: { reason: 'another repository' } }],
      },
    });
    let fails = 0;
    const expect = (name, mutate, needle) => {
      const m = base(); mutate(m); const { errors } = check(m);
      const ok = needle ? errors.some((e) => e.includes(needle)) : errors.length === 0;
      if (!ok) { fails++; console.log('✗ ' + name + (needle ? ' — expected an error with "' + needle + '"' : '') + '\n    ' + errors.join('\n    ')); } else console.log('✓ ' + name);
    };
    expect('a valid model passes', () => {});
    expect('a broken path:line fails', (m) => { m.modules[0].where[0].at = 'shop/cart/cart.go:5-90'; }, 'outside the file');
    expect('a folder as a module place passes', (m) => { m.modules[1].where[0].at = 'shop/price'; });
    expect('a folder with lines fails', (m) => { m.modules[1].where[0].at = 'shop/price:1-2'; }, 'does not exist');
    expect('a missing file fails', (m) => { m.seams[0].contract.slices[0] = 'shop/price/nope.go:1-2'; }, 'does not exist');
    expect('an unknown module id fails', (m) => { m.seams[0].to = ['prices']; }, 'names no module "prices"');
    expect('a reversed call fails', (m) => { Object.assign(m.case.after[0], { from: 'disc', to: 'cart' }); }, 'a call on seam s2');
    expect('a return the wrong way fails', (m) => { Object.assign(m.case.after[1], { from: 'cart', to: 'disc' }); }, 'a return on seam s2');
    expect('a hop on a seam of the other view fails', (m) => { m.seams[1].views = 'today'; }, 'belongs to the today view');
    expect('an import inside one package fails', (m) => { m.modules[1].package = 'shop/cart'; }, 'an import joins two packages');
    expect('an import to a module without a package fails', (m) => { m.modules[0].imports.push({ module: 'disc', source: 'Design' }); }, 'both modules need a package');
    expect('a search whose result changed fails', (m) => { m.checked.confirmed[1].evidence.found = false; }, 'found a match');
    expect('a pathspec that names nothing fails', (m) => { m.checked.contradicted[0].evidence = { search: { op: 'grep', pattern: 'Discount', pathspec: ['shop', 'shop/cart shop/price'] }, found: false }; }, 'names nothing');
    expect('a pathspec list passes', (m) => { m.checked.confirmed[1].evidence.search.pathspec = ['shop/cart', 'shop/price']; });
    expect('a search that fails is an error', (m) => { m.checked.confirmed[1].evidence.search.pattern = '('; }, 'git grep failed');
    expect('a reason on a confirmed item fails', (m) => { m.checked.confirmed[0].evidence = { reason: 'trust me' }; }, 'only for an unverifiable item');
    expect('an unverifiable item without a reason fails', (m) => { m.checked.unverifiable[0].evidence = { at: 'shop/price/price.go:3' }; }, 'gives its reason');
    expect('two modules on one cell fail', (m) => { m.modules[2].row = 0; m.modules[2].col = 1; }, 'is taken by');
    expect('a module inside another group frame fails', (m) => { m.groups.push({ id: 'g2', label: 'x' }); m.modules[2].group = 'g2'; m.modules[1].row = 2; m.modules[1].col = 0; }, 'sits inside its frame');
    expect('a hop without a value fails', (m) => { delete m.case.after[2].value; }, 'value is missing');
    expect('a case without a source fails', (m) => { delete m.case.source; }, 'source is missing');
    expect('a local hop across modules fails', (m) => { m.case.after[3].to = 'cart'; }, 'stays in one module');
    expect('a member that the box lacks fails', (m) => { m.case.after[0].fromMember = 'x'; }, 'is not a member');
    expect('text that looks like a secret fails', (m) => { m.notChanging = ['api_key = "abcdefghijklmnopqrstuvwx"']; }, 'looks like a secret');
    expect('two modules, no seam and one hop with an action pass', (m) => { m.modules = m.modules.slice(0, 2); m.modules[0].imports = []; m.seams = []; m.case.after = [{ from: 'cart', to: 'price', kind: 'call', action: 'ask for the sum', value: '[100, 250]', why: 'Price owns the sum.', mark: 'same' }]; });
    expect('a hop between modules with no seam and no action fails', (m) => { m.seams = []; m.modules[0].imports = []; m.case.after = [{ from: 'cart', to: 'price', kind: 'call', value: 'x', why: 'y', mark: 'same' }]; }, 'needs an action');
    { const m = base(); m.modules[0].does = 'One. Two. Three. Four.'; m.summary = 'word '.repeat(41); const { warnings } = check(m);
      const ok = warnings.some((w) => w.includes('4 sentences')) && warnings.some((w) => w.includes('summary has 41 words')) && sentences('See `a.go:1-2`. Then `x.Y` runs.').length === 2;
      if (!ok) { fails++; console.log('✗ word warnings\n    ' + warnings.join('\n    ')); } else console.log('✓ word warnings, and a full stop inside backticks ends no sentence'); }
    { const bad = base(); bad.modules[0].where = [{ at: 'shop/cart/missing.go:1' }];
      const link = join(dir, 'check-link.mjs'), model = join(dir, 'bad.json');
      writeFileSync(model, JSON.stringify(bad)); symlinkSync(fileURLToPath(import.meta.url), link);
      const r = spawnSync(process.execPath, [link, model], { encoding: 'utf8' });
      if (r.status !== 1) { fails++; console.log('✗ started through a symbolic link, the check exits ' + r.status + ', not 1'); } else console.log('✓ started through a symbolic link, the check still runs'); }
    console.log(fails ? '\n✗ ' + fails + ' self-test case(s) failed' : '\n✓ self-test passed');
    return fails ? 1 : 0;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// Node gives import.meta.url with symbolic links resolved, and argv[1] as typed: compare the real paths.
const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = process.argv[2];
  if (arg === '--selftest') process.exit(selftest());
  if (!arg) { console.error('usage: node check.mjs model.json | --selftest'); process.exit(2); }
  const { errors, warnings } = check(JSON.parse(readFileSync(arg, 'utf8')));
  warnings.forEach((w) => console.log('⚠ ' + w));
  errors.forEach((e) => console.log('✗ ' + e));
  console.log(errors.length ? '\n✗ ' + errors.length + ' error(s), ' + warnings.length + ' warning(s)' : '✓ no errors' + (warnings.length ? ', ' + warnings.length + ' warning(s)' : ''));
  process.exit(errors.length ? 1 : 0);
}
