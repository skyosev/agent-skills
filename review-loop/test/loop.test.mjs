import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseTrace, TOOL_ENV, typeInto } from '../scripts/review-loop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, '..', 'scripts', 'review-loop.mjs');
const FAKE = join(here, 'fake-harness.mjs');
const hasTmux = spawnSync('tmux', ['-V']).status === 0;
const REAL_TMUX = hasTmux ? execFileSync('sh', ['-c', 'command -v tmux'], { encoding: 'utf8' }).trim() : '';
const SESSION_FOLDER = '2026-12-17-probe loop';
const TWO_ROUNDS = '--reviewers codex,gemini --rounds 2';

const quote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sessionName = (session) => session.replace(/-[0-9a-f]{8}$/, '');

async function waitFor(check, { ms = 25000, what = 'a condition', detail = () => '' } = {}) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting for ' + what + '\n' + detail());
    await sleep(100);
  }
}

const SHIM = (realTmux) => '#!/bin/sh\n' +
  '# Runs the real tmux. A test arms one operation: the call holds that operation and the armed text.\n' +
  'gate="$FAKE_GATE_DIR"\nop="$1"\n' +
  'if [ -n "$gate" ] && [ -f "$gate/arm-$op" ]; then\n' +
  '  text=$(cat "$gate/arm-$op")\n' +
  '  case "$*" in\n    *"$text"*)\n' +
  '      if [ -f "$gate/fail-$op" ]; then echo "fake $op failure" >&2; exit 1; fi\n' +
  '      printf \'%s\\n\' "$*" > "$gate/reached-$op"\n' +
  '      if [ -f "$gate/after-$op" ]; then\n' +
  '        ' + realTmux + ' "$@"; status=$?\n' +
  '        while [ ! -e "$gate/open-$op" ] && [ -d "$gate" ]; do sleep 0.05; done\n        exit $status\n      fi\n' +
  '      while [ ! -e "$gate/open-$op" ] && [ -d "$gate" ]; do sleep 0.05; done\n      ;;\n  esac\nfi\n' +
  'exec ' + realTmux + ' "$@"\n';

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });

// A temp git repository with a nested docs/process repository and one session folder, the fake harness programs,
// and the shim that stands in for tmux. Several tmux servers can share one project.
function project(t, { env = {}, document = 'brainstorm.md', reviewDir = 'review-brainstorm' } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-loop-test-')));
  const repo = join(root, 'repo');
  const bin = join(root, 'bin');
  const gateDir = join(root, 'gate');
  const home = join(root, 'home');
  for (const dir of [repo, bin, gateDir, home]) mkdirSync(dir, { recursive: true });
  const baseEnv = { ...process.env };
  for (const name of [...TOOL_ENV, 'TMUX', 'TMUX_PANE', 'TMUX_TMPDIR']) delete baseEnv[name];
  const serverEnv = {
    ...baseEnv, PATH: bin + ':' + process.env.PATH, HOME: home, FAKE_LOG: join(root, 'fake.jsonl'), FAKE_GATE_DIR: gateDir,
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', PS1: '$ ', ...env,
  };
  Object.assign(process.env, { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' });
  writeFileSync(join(repo, 'README.md'), 'x');
  git(repo, 'init', '-q');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-q', '-m', 'init');
  const docs = join(repo, 'docs', 'process');
  const session = join(docs, SESSION_FOLDER);
  mkdirSync(session, { recursive: true });
  git(docs, 'init', '-q');
  writeFileSync(join(session, document), '# A document\n');
  git(docs, 'add', '-A');
  git(docs, 'commit', '-q', '-m', 'add ' + SESSION_FOLDER);
  const ws = { repo, docs, session, document: join(session, document), reviewDir: join(session, reviewDir) };
  for (const [program, harness] of [['claude', 'claude'], ['codex', 'codex'], ['agy', 'agy'], ['grok', 'grok']]) {
    writeFileSync(join(bin, program), '#!/bin/sh\nFAKE_HARNESS=' + harness + ' exec ' + quote(process.execPath) + ' ' + quote(FAKE) + ' "$@"\n');
    chmodSync(join(bin, program), 0o755);
  }
  writeFileSync(join(bin, 'tmux'), SHIM(REAL_TMUX));
  chmodSync(join(bin, 'tmux'), 0o755);

  const cleanups = [() => rmSync(root, { recursive: true, force: true })];
  t.after(() => {
    for (const op of ['split-window', 'paste-buffer', 'new-session']) writeFileSync(join(gateDir, 'open-' + op), '');
    for (const cleanup of cleanups.toReversed()) {
      try { cleanup(); } catch { /* the server may be gone */ }
    }
  });

  const p = {
    root, ws, bin, home, serverEnv, cleanups, servers: [],
    traceFile: () => join(ws.reviewDir, 'trace.jsonl'),
    trace(file = join(ws.reviewDir, 'trace.jsonl')) {
      try { return parseTrace(readFileSync(file, 'utf8')); } catch { return []; }
    },
    untilTrace: (predicate, { ms = 30000, what = 'a trace line', file } = {}) => waitFor(() => {
      const events = p.trace(file);
      return predicate(events) ? events : null;
    }, { ms, what, detail: () => 'trace tail:\n' + p.trace(file).slice(-12).map((e) => JSON.stringify(e)).join('\n') + '\n' + p.driverScreens() }),
    driverScreens() {
      return p.servers.map((s) => {
        try { return s.tmux('list-panes', '-a', '-F', '#{pane_id} dead=#{pane_dead}') + '\n' + s.screens(); } catch { return ''; }
      }).join('\n');
    },
    log: () => {
      try { return readFileSync(serverEnv.FAKE_LOG, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
    },
    runs: (matches = () => true) => p.log().filter((e) => e.kind === 'run' && matches(e)),
    // Prompts per "agent|round", or per "session|round" with bySession.
    prompts({ bySession = false } = {}) {
      const counts = {};
      for (const entry of p.log()) {
        const { text } = entry;
        if (!text || text.startsWith('!') || text.startsWith('/review-loop')) continue;
        const agent = entry.session === 'author' ? 'author' : sessionName(entry.session);
        const round = agent === 'author' ? /round-(\d+)-/.exec(text)?.[1] : /Round (\d+)\./.exec(text)?.[1];
        if (!round) continue;
        const key = (bySession ? entry.session : agent) + '|' + round;
        counts[key] = (counts[key] ?? 0) + 1;
      }
      return counts;
    },
    arm(op, text, mode) {
      writeFileSync(join(gateDir, 'arm-' + op), text);
      if (mode) writeFileSync(join(gateDir, mode + '-' + op), '');
    },
    disarm(op) {
      for (const prefix of ['arm', 'fail', 'after']) rmSync(join(gateDir, prefix + '-' + op), { force: true });
    },
    reached(op) {
      const file = join(gateDir, 'reached-' + op);
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    },
    open: (op) => writeFileSync(join(gateDir, 'open-' + op), ''),
    stopped: (events) => events.filter((e) => e.event === 'loop.stopped'),
    started: (events) => events.filter((e) => e.event === 'loop.started'),
    ledger: () => (existsSync(join(ws.reviewDir, 'ledger.md')) ? readFileSync(join(ws.reviewDir, 'ledger.md'), 'utf8') : ''),
    traceLog: () => readFileSync(join(ws.reviewDir, 'trace.log'), 'utf8').trimEnd().split('\n'),
    reviewFiles: () => (existsSync(ws.reviewDir) ? readdirSync(ws.reviewDir) : []),
  };
  return p;
}

let serverCount = 0;

// A private tmux server whose first pane runs bash, and bash runs the fake claude.
async function server(p, { cols = 200, rows = 36, command = 'bash --norc --noprofile -i', authorStarts = true, env = {}, noTmux = false } = {}) {
  const socket = 'review-loop-test-' + process.pid + '-' + ++serverCount;
  const serverEnv = { ...p.serverEnv, ...env };
  const tmux = (...args) => execFileSync(REAL_TMUX, ['-L', socket, ...args], { encoding: 'utf8', env: serverEnv }).trimEnd();
  tmux('-f', '/dev/null', 'new-session', '-d', '-s', 'main', '-x', String(cols), '-y', String(rows), '-c', p.ws.repo, command);
  const socketPath = tmux('display-message', '-p', '#{socket_path}');
  p.cleanups.push(() => {
    try { tmux('kill-server'); } catch { /* already gone */ }
    rmSync(socketPath, { force: true });
  });
  const s = {
    socket, socketPath, tmux, p, author: null,
    capture: (pane) => tmux('capture-pane', '-p', '-t', pane),
    screens: () => tmux('list-panes', '-a', '-F', '#{pane_id}').split('\n').map((pane) => '--- ' + pane + '\n' + s.capture(pane)).join('\n'),
    // The runs of the fake's "!" lines that came from this server's panes.
    runs: (pane) => p.runs((e) => (noTmux ? e.tmux === '' : e.tmux.startsWith(socketPath + ',') && (pane === undefined || e.pane === pane))),
    async addAuthor() {
      const pane = tmux('new-window', '-d', '-P', '-F', '#{pane_id}', '-t', 'main:', '-c', p.ws.repo, command);
      await s.startFake(pane);
      return pane;
    },
    async startFake(pane) {
      await waitFor(() => /\$ $/m.test(s.capture(pane)) || /\$/.test(s.capture(pane)), { what: 'the shell prompt of ' + pane });
      tmux('send-keys', '-t', pane, 'claude', 'Enter');
      await waitFor(() => s.capture(pane).includes('auto mode on'), { what: 'the fake claude in ' + pane });
    },
    type(pane, text) {
      tmux('send-keys', '-t', pane, '-l', text);
      tmux('send-keys', '-t', pane, 'Enter');
    },
    // Types a start into an author pane and resolves with its result, the fake's log of the run.
    startLoop(flags = '', { document = p.ws.document, pane = s.authorPane } = {}) {
      const before = s.runs(pane).length;
      s.type(pane, '!' + quote(process.execPath) + ' ' + quote(SCRIPT) + ' start ' + quote(document) + (flags ? ' ' + flags : ''));
      const result = waitFor(() => s.runs(pane)[before] ?? null, { what: 'the start in ' + pane + ' to end', ms: 40000, detail: () => 'fake log tail:\n' + p.log().slice(-6).map((e) => JSON.stringify(e)).join('\n') + '\n' + s.screens() });
      result.catch(() => {});
      return result;
    },
    driverPane: (events = p.trace()) => p.started(events).at(-1)?.driver.pane,
    interrupt(events) {
      s.tmux('send-keys', '-t', s.driverPane(events), 'C-c');
    },
    // Ctrl-C, then waits for the pause and types a plain restart.
    async pauseAndRestart(flags = '') {
      const stoppedBefore = p.stopped(p.trace()).length;
      s.interrupt(p.trace());
      await p.untilTrace((events) => p.stopped(events).length > stoppedBefore, { what: 'a loop.stopped after Ctrl-C' });
      return s.startLoop(flags);
    },
    pause: async () => {
      const stoppedBefore = p.stopped(p.trace()).length;
      s.interrupt(p.trace());
      await p.untilTrace((events) => p.stopped(events).length > stoppedBefore, { what: 'a loop.stopped after Ctrl-C' });
    },
    untilFinished: (count = 1) => p.untilTrace((events) => p.stopped(events).filter((e) => e.reason === 'no reviewer left').length >= count, { ms: 60000, what: 'loop.stopped no reviewer left' }),
    // The driver's question after the last round, once it shows.
    question: (events = p.trace()) => waitFor(() => {
      const screen = s.capture(s.driverPane(events));
      return screen.includes('Close them and their panes?') ? screen : null;
    }, { what: 'the question to close the reviewers', detail: () => s.screens() }),
    async answer(key, events = p.trace()) {
      await s.question(events);
      s.tmux('send-keys', '-t', s.driverPane(events), key);
      await waitFor(() => /^Loop ended: /m.test(s.capture(s.driverPane(events))), { what: 'the report after the answer', detail: () => s.screens() });
    },
  };
  s.authorPane = tmux('display-message', '-p', '-t', 'main:', '#{pane_id}');
  p.servers.push(s);
  if (authorStarts) await s.startFake(s.authorPane);
  return s;
}

const setup = async (t, options = {}) => {
  const { projectEnv: env, document, reviewDir } = options;
  const p = project(t, { env, document, reviewDir });
  const s = await server(p, options);
  return { p, s };
};

const pidAlive = (pid) => {
  try {
    return !/^[ZX]/.test(readFileSync('/proc/' + pid + '/stat', 'utf8').slice(readFileSync('/proc/' + pid + '/stat', 'utf8').lastIndexOf(')') + 2));
  } catch {
    return false;
  }
};

const marked = (session) => readdirSync('/proc').filter((name) => /^\d+$/.test(name)).filter((pid) => {
  try {
    return readFileSync('/proc/' + pid + '/environ', 'utf8').split('\0').includes('REVIEW_LOOP_SESSION=' + session);
  } catch {
    return false;
  }
});

// A client of a second tmux server, attached to the session of s: its pane renders what a user would see.
function attachClient(p, s) {
  const other = 'review-loop-test-' + process.pid + '-client-' + ++serverCount;
  const otherTmux = (...args) => execFileSync(REAL_TMUX, ['-L', other, ...args], { encoding: 'utf8', env: p.serverEnv });
  otherTmux('-f', '/dev/null', 'new-session', '-d', '-s', 'c', '-x', '200', '-y', '36');
  const otherSocket = otherTmux('display-message', '-p', '-t', 'c', '#{socket_path}').trim();
  p.cleanups.push(() => {
    try { otherTmux('kill-server'); } catch { /* gone */ }
    rmSync(otherSocket, { force: true });
  });
  otherTmux('send-keys', '-t', 'c', 'TMUX= ' + REAL_TMUX + ' -L ' + s.socket + ' attach -t main', 'Enter');
  return { other, otherTmux, rendered: () => otherTmux('capture-pane', '-p', '-e', '-t', 'c') };
}

const countOf = (events, event, test = () => true) => events.filter((e) => e.event === event && test(e)).length;
const assertEachOnce = (prompts, keys) => {
  assert.deepEqual(Object.keys(prompts).sort(), [...keys].sort());
  for (const key of keys) assert.equal(prompts[key], 1, key + ' got ' + prompts[key] + ' prompts');
};
const TWO_ROUND_KEYS = ['codex|1', 'codex|2', 'gemini|1', 'gemini|2', 'author|1', 'author|2'];
// What the fake uses in a round, whatever its program.
const fakeTokens = (round) => ({ newInput: 132000 * round, cachedInput: 2000000 * round, output: 15000 * round });
const usageIn = (events) => events.filter((e) => e.event === 'usage').map((e) => [e.agent, e.round, e.tokens]);
const TWO_ROUND_USAGE = [['codex', 1, fakeTokens(1)], ['gemini', 1, fakeTokens(1)], ['codex', 2, fakeTokens(2)], ['gemini', 2, fakeTokens(2)]];
const launchedOf = (events, agent) => events.filter((e) => e.event === 'session.launched' && e.agent === agent);
const paneOfPid = (s, pid) => s.tmux('list-panes', '-a', '-F', '#{pane_id} #{pane_pid}').split('\n').map((line) => line.split(' ')).find((row) => Number(row[1]) === pid)?.[0];

const writeUserConfig = (p, config) => {
  const dir = join(p.home, '.config', 'review-loop');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
};

it("prints the defaults with the user's config merged in", (t) => {
  const p = project(t);
  writeUserConfig(p, { reviewers: { grok: { effort: 'medium' }, claude: null } });
  const result = spawnSync(process.execPath, [SCRIPT, 'config'], { encoding: 'utf8', env: p.serverEnv });
  assert.equal(result.status, 0, result.stderr);
  const { reviewers } = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(reviewers), ['codex', 'gemini', 'grok']);
  assert.deepEqual(reviewers.grok, { command: ['grok', '{prompt}'], effort: 'medium' });
});

it('runs when the skill directory is a symlink', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'review-loop-link-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const link = join(dir, 'review-loop');
  symlinkSync(join(here, '..'), link);
  const result = spawnSync(process.execPath, [join(link, 'scripts', 'review-loop.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^usage: /);
});

describe('review-loop in tmux', { skip: !hasTmux && 'tmux is not installed', concurrency: 6 }, () => {
  it('runs two rounds of two reviewers with no typed command', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop(TWO_ROUNDS);
    await s.untilFinished();
    assertEachOnce(p.prompts(), TWO_ROUND_KEYS);
    const events = p.trace();
    const responses = events.filter((e) => e.event === 'turn.completed' && e.agent === 'author');
    assert.equal(responses.length, 2);
    const logLines = p.traceLog();
    assert.equal(logLines.length, events.length, 'one log line for each trace event');
    assert.match(logLines[0], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}  loop started on brainstorm\.md in tmux session main; continues at round 1; /);
    assert.ok(logLines.some((line) => /  codex finished round 1 in \d+:\d\d: round-1-codex\.md$/.test(line)), logLines.join('\n'));
    assert.match(logLines.at(-1), /  loop stopped after \d+:\d\d: no reviewer left(;|$)/);
    const log = git(p.ws.docs, 'log', '--format=%H %s').trim().split('\n').find((line) => line.includes('round 1 responses')).split(' ')[0];
    assert.doesNotMatch(git(p.ws.docs, 'show', '--name-only', '--format=', log), /round-2-/);
    assert.equal(p.runs().length, 1, 'the test typed only the start');
  });

  it('gives each reviewer its own number of rounds', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop('--reviewers codex,gemini --rounds 2 --rounds codex=1');
    await s.untilFinished();
    const events = p.trace();
    assertEachOnce(p.prompts(), ['codex|1', 'gemini|1', 'gemini|2', 'author|1', 'author|2']);
    assert.ok(events.some((e) => e.event === 'reviewer.left' && e.agent === 'codex' && e.round === 1 && e.reason === 'rounds'));
  });

  it('keeps the rounds of a senior-review report in the folder of that report', async (t) => {
    const { p, s } = await setup(t, { document: '2026-12-17-senior-review-opus-5-5.md', reviewDir: 'review-2026-12-17-senior-review-opus-5-5' });
    s.startLoop('--reviewers codex --rounds 1');
    await s.untilFinished();
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
    assert.match(p.ledger(), /^# Review ledger: 2026-12-17-senior-review-opus-5-5\.md\n.* · round 1 · codex · reviewed · .*\n.* · round 1 · author · feedback addressed · /);
  });

  describe('the severity rule', { concurrency: 6 }, () => {
    const THREE_ROUNDS = '--reviewers codex,gemini --rounds 3';
    const departures = (events) => events.filter((e) => e.event === 'reviewer.left');

    it('lets a reviewer at low leave after one round', async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_SEVERITY_codex: 'low' } });
      const started = await s.startLoop(THREE_ROUNDS + ' --severity-rule');
      assert.match(started.stdout, /; severity rule on/);
      await s.untilFinished();
      assertEachOnce(p.prompts(), ['codex|1', 'gemini|1', 'gemini|2', 'gemini|3', 'author|1', 'author|2', 'author|3']);
      const events = p.trace();
      assert.equal(p.started(events).at(-1).severityRule, true);
      assert.deepEqual(departures(events).map((e) => [e.agent, e.round, e.reason, e.openSeverity]), [['codex', 1, 'severity', 'low'], ['gemini', 3, 'rounds', 'medium']]);
      assert.deepEqual(p.stopped(events).at(-1).openPoints, ['gemini']);
    });

    it('keeps it without the rule', async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_SEVERITY_codex: 'low' } });
      s.startLoop(THREE_ROUNDS);
      await s.untilFinished();
      assertEachOnce(p.prompts(), ['codex|1', 'codex|2', 'codex|3', 'gemini|1', 'gemini|2', 'gemini|3', 'author|1', 'author|2', 'author|3']);
      const events = p.trace();
      assert.equal(p.started(events).at(-1).severityRule, false);
      assert.deepEqual(departures(events).map((e) => [e.agent, e.reason, e.openSeverity]), [['codex', 'rounds', 'low'], ['gemini', 'rounds', 'medium']]);
    });
  });

  describe('the decision policy', { concurrency: 6 }, () => {
    const authorPrompts = (p) => p.log().filter((e) => e.session === 'author' && e.text?.startsWith('Use the feedback-get')).map((e) => e.text);

    for (const [flags, policy] of [['', 'recommended'], ['--policy ask', 'ask']]) {
      it('passes ' + policy + ' to the author' + (flags ? ' with ' + flags : ' by default'), async (t) => {
        const { p, s } = await setup(t);
        const started = await s.startLoop('--reviewers codex --rounds 1 ' + flags);
        assert.match(started.stdout, new RegExp('; decision policy ' + policy + '$', 'm'));
        await s.untilFinished();
        const prompts = authorPrompts(p);
        assert.equal(prompts.length, 1);
        assert.ok(prompts[0].endsWith(' Decision policy: ' + policy + '.'), prompts[0]);
        assert.equal(p.started(p.trace()).at(-1).policy, policy);
      });
    }
  });

  describe('the tokens of a round', { concurrency: 6 }, () => {
    it('are logged for each reviewer when the author finishes the round', { timeout: 120000 }, async (t) => {
      const { p, s } = await setup(t);
      s.startLoop('--reviewers codex,gemini,grok,claude --rounds 2');
      await s.untilFinished();
      const lines = p.traceLog().map((line) => line.replace(/^\S+ \S+ {2}/, ''));
      const linesAfter = (start) => lines.slice(lines.findIndex((line) => line.startsWith(start)) + 1).slice(0, 5);
      assert.deepEqual(linesAfter('author finished round 1'), [
        'codex used in round 1: 132k new input, 2.0M cached input, 15k output',
        'gemini used in round 1: 132k new input, 2.0M cached input, 15k output',
        'grok used in round 1: 132k new input, 2.0M cached input, 15k output',
        'claude used in round 1: 132k new input, 2.0M cached input, 15k output',
        'round 2 started: codex, gemini, grok, claude',
      ]);
      assert.deepEqual(linesAfter('author finished round 2'), [
        'codex used in round 2: 264k new input, 4.0M cached input, 30k output',
        'gemini used in round 2: 264k new input, 4.0M cached input, 30k output',
        'grok used in round 2: 264k new input, 4.0M cached input, 30k output',
        'claude used in round 2: 264k new input, 4.0M cached input, 30k output',
        'codex left after round 2: its rounds are done',
      ]);
    });

    it('are unknown when a program keeps no record, and the loop goes on', async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_TOKENS_codex: 'prompts', FAKE_TOKENS_gemini: 'none' } });
      s.startLoop(TWO_ROUNDS);
      await s.untilFinished();
      assert.deepEqual(usageIn(p.trace()), TWO_ROUND_USAGE.map(([agent, round]) => [agent, round, null]));
      const lines = p.traceLog();
      for (const agent of ['codex', 'gemini']) assert.ok(lines.some((line) => line.endsWith('  ' + agent + ' used in round 1: unknown')), lines.join('\n'));
    });

    it('leave out an older conversation that took the same dispatch', async (t) => {
      const { p, s } = await setup(t);
      const text = 'Use the feedback-give skill on `' + p.ws.document + '`. Round 1. Your reviewer name is `codex`.';
      const sessions = join(p.home, '.codex', 'sessions', '2026', '12', '16');
      mkdirSync(sessions, { recursive: true });
      writeFileSync(join(p.home, '.codex', 'history.jsonl'), JSON.stringify({ session_id: 'older', ts: Math.floor(Date.now() / 1000) - 3600, text }) + '\n');
      const total = { input_tokens: 900, cached_input_tokens: 500, output_tokens: 7 };
      writeFileSync(join(sessions, 'rollout-2026-12-16T10-00-00-older.jsonl'), [
        { type: 'session_meta', payload: { session_id: 'older', id: 'older' } },
        { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total } } },
      ].map((line) => JSON.stringify(line)).join('\n') + '\n');
      s.startLoop('--reviewers codex --rounds 1');
      await s.untilFinished();
      assert.deepEqual(usageIn(p.trace()), [['codex', 1, fakeTokens(1)]]);
    });
  });

  describe('never dispatches twice across a pause and a restart', { concurrency: 6 }, () => {
    const MOMENTS = [
      ['loop.started', { until: (ev) => countOf(ev, 'loop.started') > 0 }],
      ['the first reviewer\'s dispatch, during its launch', { gate: ['split-window', 'REVIEW_LOOP_SESSION=codex-'], until: (ev) => countOf(ev, 'dispatch', (e) => e.agent === 'codex') > 0 }],
      ['the first session.launched', { until: (ev) => countOf(ev, 'session.launched') > 0 }],
      ['the second reviewer\'s dispatch', { until: (ev) => countOf(ev, 'dispatch', (e) => e.agent === 'gemini') > 0 }],
      ['the first turn.completed', { until: (ev) => countOf(ev, 'turn.completed') >= 1 }],
      ['the second turn.completed', { until: (ev) => countOf(ev, 'turn.completed') >= 2 }],
      ['the author\'s dispatch, during the typed dispatch', { gate: ['paste-buffer', '%0'], until: (ev) => countOf(ev, 'dispatch', (e) => e.agent === 'author') > 0 }],
      ['the first response file', { until: (ev, p) => p.reviewFiles().some((f) => /^round-1-response-/.test(f)) }],
      ['the feedback addressed line before its commit', { env: { FAKE_COMMIT_DELAY_MS: '3000' }, until: (ev, p) => p.ledger().includes('feedback addressed') }],
      ['round.started 2', { until: (ev) => countOf(ev, 'round.started', (e) => e.round === 2) > 0 }],
      ['the first round-2 dispatch to a live session', { until: (ev) => countOf(ev, 'dispatch', (e) => e.round === 2 && e.agent !== 'author') > 0 }],
      ['the author\'s round-2 dispatch', { until: (ev) => countOf(ev, 'dispatch', (e) => e.round === 2 && e.agent === 'author') > 0 }],
    ];
    for (const [name, moment] of MOMENTS) {
      it('after Ctrl-C at ' + name, { timeout: 150000 }, async (t) => {
        const { p, s } = await setup(t, { projectEnv: moment.env });
        if (moment.gate) p.arm(moment.gate[0], moment.gate[1]);
        s.startLoop(TWO_ROUNDS);
        await p.untilTrace((ev) => moment.until(ev, p), { what: name });
        if (moment.gate) {
          await waitFor(() => p.reached(moment.gate[0]), { what: 'the gate of ' + moment.gate[0] });
          assert.ok(p.reached(moment.gate[0]).includes(moment.gate[1]), 'the gate held the armed call');
        }
        const stoppedBefore = p.stopped(p.trace()).length;
        s.interrupt(p.trace());
        if (moment.gate) p.open(moment.gate[0]);
        const events = await p.untilTrace((ev) => p.stopped(ev).length > stoppedBefore, { what: 'a loop.stopped' });
        if (p.stopped(events).at(-1).reason === 'paused') s.startLoop();
        await s.untilFinished();
        assertEachOnce(p.prompts(), TWO_ROUND_KEYS);
        assert.deepEqual(usageIn(p.trace()), TWO_ROUND_USAGE);
      });
    }
  });

  describe('finishes the held operation when the driver pane closes', { concurrency: 6 }, () => {
    for (const [op, text] of [['split-window', 'REVIEW_LOOP_SESSION=codex-'], ['paste-buffer', '%0']]) {
      it('at a held ' + op, { timeout: 150000 }, async (t) => {
        const { p, s } = await setup(t);
        p.arm(op, text);
        s.startLoop(TWO_ROUNDS);
        await waitFor(() => p.reached(op), { what: 'the gate of ' + op, ms: 40000 });
        const stoppedBefore = p.stopped(p.trace()).length;
        s.tmux('kill-pane', '-t', s.driverPane());
        p.open(op);
        await p.untilTrace((ev) => p.stopped(ev).length > stoppedBefore, { what: 'a loop.stopped after the pane closed' });
        s.startLoop();
        await s.untilFinished();
        assertEachOnce(p.prompts(), TWO_ROUND_KEYS);
      });
    }
  });

  it('starts one driver for two starts at once', async (t) => {
    const { p, s } = await setup(t);
    const second = await s.addAuthor();
    const first = s.startLoop(TWO_ROUNDS);
    const other = s.startLoop(TWO_ROUNDS, { pane: second });
    const results = await Promise.all([first, other]);
    assert.equal(countOf(p.trace(), 'loop.started'), 1);
    const loser = results.find((r) => r.code !== 0);
    assert.ok(loser, 'one start was refused: ' + JSON.stringify(results));
    assert.equal(loser.code, 1);
    assert.match(loser.stderr, new RegExp('another loop runs on ' + p.ws.document));
    assert.equal(results.filter((r) => r.code === 0).length, 1);
  });

  it('starts one driver for two starts at once on two tmux servers with the same pane id', async (t) => {
    const p = project(t);
    const a = await server(p);
    const b = await server(p);
    const results = await Promise.all([a.startLoop('--reviewers codex --rounds 1'), b.startLoop('--reviewers codex --rounds 1')]);
    assert.equal(countOf(p.trace(), 'loop.started'), 1);
    const loser = results.find((r) => r.code !== 0);
    assert.ok(loser, 'one start was refused: ' + JSON.stringify(results));
    assert.equal(loser.code, 1);
    assert.match(loser.stderr, /another loop runs on/);
  });

  it('plans from the state under the lock', { timeout: 120000 }, async (t) => {
    const { p, s } = await setup(t);
    const late = await s.addAuthor();
    p.arm('split-window', '"authorPane":"' + late + '"');
    const held = s.startLoop('--reviewers codex', { pane: late });
    await waitFor(() => p.reached('split-window'), { what: 'the late driver\'s split' });
    s.startLoop('--reviewers codex --rounds 2');
    await p.untilTrace((ev) => countOf(ev, 'round.started', (e) => e.round === 2) > 0, { what: 'round 2' });
    await s.pause();
    p.open('split-window');
    await held;
    const events = await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2, { what: 'the late loop.started' });
    assert.equal(events.filter((e) => e.event === 'loop.started').at(-1).continuesAt, 2);
    await s.untilFinished();
    for (const count of Object.values(p.prompts())) assert.equal(count, 1);
  });

  it('leaves no lock after a killed driver', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop('--reviewers codex --rounds 1');
    const events = await p.untilTrace((ev) => countOf(ev, 'loop.started') > 0);
    const { pid } = p.started(events)[0].driver;
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'the driver to die' });
    s.startLoop();
    await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2, { what: 'the second loop.started' });
    await s.untilFinished();
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
  });

  it('recovers a launch cut before session.launched', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_BACKGROUND_codex: '1' } });
    p.arm('split-window', 'REVIEW_LOOP_SESSION=codex-', 'after');
    s.startLoop('--reviewers codex --rounds 1');
    await waitFor(() => p.reached('split-window'), { what: 'the gate' });
    assert.ok(p.reached('split-window').includes('REVIEW_LOOP_SESSION=codex-'));
    const { pid } = p.started(p.trace())[0].driver;
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'the driver to die' });
    p.open('split-window');
    const panesBefore = s.tmux('list-panes', '-a', '-F', '#{pane_id}').split('\n').length;
    s.startLoop();
    const events = await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1, { what: 'the recovered session.launched' });
    const [launched] = launchedOf(events, 'codex');
    const panePids = s.tmux('list-panes', '-a', '-F', '#{pane_pid}').split('\n').map(Number);
    assert.ok(panePids.includes(launched.pid), 'the pid is the pane process, not a child of the harness');
    await s.untilFinished();
    assert.equal(s.tmux('list-panes', '-a', '-F', '#{pane_id}').split('\n').length, panesBefore, 'one codex pane at most, and the driver pane of the restart in place of the killed driver\'s');
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
    assert.equal(launchedOf(p.trace(), 'codex').length, 1);
  });

  it('waits for a launch still in flight', async (t) => {
    const { p, s } = await setup(t);
    p.arm('split-window', 'REVIEW_LOOP_SESSION=codex-');
    s.startLoop('--reviewers codex --rounds 1');
    await waitFor(() => p.reached('split-window'), { what: 'the gate' });
    const { pid } = p.started(p.trace())[0].driver;
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'the driver to die' });
    s.startLoop();
    await waitFor(() => {
      const pane = s.tmux('list-panes', '-a', '-F', '#{pane_id} #{pane_dead} #{pane_height}').split('\n').map((l) => l.split(' ')).find((r) => r[1] === '0' && r[2] === '3');
      return pane && /codex.*in flight/.test(s.capture(pane[0]));
    }, { what: 'the strip to name the launch in flight', detail: () => s.screens() });
    assert.equal(launchedOf(p.trace(), 'codex').length, 0);
    p.open('split-window');
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1, { what: 'session.launched for the held pane' });
    await s.untilFinished();
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
    assert.equal(s.tmux('list-panes', '-a', '-F', '#{pane_pid}').split('\n').map(Number).filter((pid2) => pid2 === launchedOf(p.trace(), 'codex')[0].pid).length, 1);
  });

  it('acknowledges a driver that waits on a launch', { timeout: 120000 }, async (t) => {
    const { p, s } = await setup(t);
    p.arm('split-window', 'REVIEW_LOOP_SESSION=codex-');
    s.startLoop('--reviewers codex --rounds 1');
    await waitFor(() => p.reached('split-window'), { what: 'the gate' });
    const { pid } = p.started(p.trace())[0].driver;
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'the driver to die' });
    const second = await s.startLoop();
    assert.equal(second.code, 0);
    assert.match(second.stdout, /codex/);
    assert.equal(countOf(p.trace(), 'loop.started'), 1, 'the waiting driver wrote no loop.started');
    const waiting = s.tmux('list-panes', '-a', '-F', '#{pane_id} #{pane_dead} #{pane_height}').split('\n').map((l) => l.split(' ')).find((r) => r[1] === '0' && r[2] === '3')[0];
    s.tmux('send-keys', '-t', waiting, 'C-c');
    await waitFor(() => s.tmux('display-message', '-p', '-t', waiting, '#{pane_dead}') === '1', { what: 'the waiting driver to end' });
    assert.equal(countOf(p.trace(), 'loop.started'), 1);
    s.startLoop();
    p.open('split-window');
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1, { what: 'session.launched for the held pane' });
    await s.untilFinished();
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
  });

  it('refuses to continue a loop from another tmux server', { timeout: 150000 }, async (t) => {
    const p = project(t, { env: { FAKE_DELAY_MS: '2500' } });
    const a = await server(p);
    const b = await server(p);
    a.startLoop('--reviewers codex --rounds 2');
    await p.untilTrace((ev) => countOf(ev, 'round.started', (e) => e.round === 2) > 0, { what: 'round 2', ms: 60000 });
    await a.pause();
    const refused = await b.startLoop();
    assert.equal(refused.code, 1);
    assert.ok(refused.stderr.includes("the loop's panes run on tmux server " + a.socketPath), refused.stderr);
    assert.equal(launchedOf(p.trace(), 'codex').length, 1);
    a.startLoop();
    await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2, { what: 'the continued loop.started' });
    await a.pause();
    const [{ pid }] = launchedOf(p.trace(), 'codex');
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'codex to die' });
    b.startLoop();
    const events = await p.untilTrace((ev) => countOf(ev, 'loop.started') === 3, { what: 'the loop continued on server B' });
    assert.equal(p.started(events).at(-1).driver.socket, b.socketPath);
    await b.untilFinished();
    assert.equal(launchedOf(p.trace(), 'codex').length, 2);
  });

  it('finishes a loop paused after its last reviewer left', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop('--reviewers codex --rounds 1');
    await s.untilFinished();
    const text = readFileSync(p.traceFile(), 'utf8');
    const lines = text.trimEnd().split('\n');
    assert.equal(JSON.parse(lines.at(-1)).event, 'loop.stopped');
    writeFileSync(p.traceFile(), lines.slice(0, -1).join('\n') + '\n');
    s.startLoop();
    await p.untilTrace((ev) => p.stopped(ev).length === 2 || (p.stopped(ev).length === 1 && countOf(ev, 'loop.started') === 2), { what: 'the second loop.stopped' });
    const events = p.trace();
    assert.equal(events.at(-1).event, 'loop.stopped');
    assert.equal(events.at(-1).reason, 'no reviewer left');
    await s.answer('n', events);
    assert.match(s.capture(s.driverPane(events)), /^Loop ended: no reviewer left\./m);
  });

  describe('asks after the last round whether to close the reviewers', () => {
    for (const [key, closes] of [['y', true], ['n', false], ['Enter', false]]) {
      it((closes ? 'closes them and their panes on ' : 'keeps them on ') + key, async (t) => {
        const { p, s } = await setup(t);
        s.startLoop(TWO_ROUNDS);
        const events = await s.untilFinished();
        const reviewers = [...launchedOf(events, 'codex'), ...launchedOf(events, 'gemini')];
        assert.match(await s.question(events), /^No review rounds left, but 2 reviewers still run: codex, gemini\.$/m);
        await s.answer(key, events);
        await waitFor(() => reviewers.every((r) => pidAlive(r.pid) === !closes), { what: 'the reviewers to ' + (closes ? 'end' : 'run on') });
        const panes = s.tmux('list-panes', '-a', '-F', '#{pane_id} #{pane_pid}').split('\n').map((line) => line.split(' '));
        for (const r of reviewers) assert.equal(panes.some(([, pid]) => Number(pid) === r.pid), !closes, r.agent + '\'s pane');
        for (const pane of [s.authorPane, s.driverPane(events)]) assert.ok(panes.some(([id]) => id === pane), pane + ' stays');
        const ended = p.trace().filter((e) => e.event === 'session.exited' && e.byDriver).map((e) => e.agent);
        assert.deepEqual(ended, closes ? ['codex', 'gemini'] : []);
      });
    }
  });

  describe('leaves one driver pane when a new loop starts', { concurrency: 6 }, () => {
    const paneIds = (s) => s.tmux('list-panes', '-a', '-F', '#{pane_id}').split('\n');
    const heightOf = (s, pane) => s.tmux('display-message', '-p', '-t', pane, '#{pane_height}');

    it('closes the pane of an ended driver and keeps the pane of an exited reviewer', async (t) => {
      const { p, s } = await setup(t);
      s.startLoop('--reviewers codex --rounds 1');
      const events = await s.untilFinished();
      await s.answer('n', events);
      const endedDriver = s.driverPane(events);
      const reviewer = launchedOf(events, 'codex')[0];
      const reviewerPane = paneOfPid(s, reviewer.pid);
      process.kill(reviewer.pid, 'SIGKILL');
      const isDead = (pane) => s.tmux('display-message', '-p', '-t', pane, '#{pane_dead}') === '1';
      await waitFor(() => isDead(endedDriver) && isDead(reviewerPane), { what: 'the driver and the reviewer to end' });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2, { what: 'the second loop.started' });
      await waitFor(() => !paneIds(s).includes(endedDriver), { what: 'the ended driver\'s pane to close', ms: 5000, detail: () => s.screens() });
      assert.ok(paneIds(s).includes(reviewerPane), 'the exited reviewer\'s pane stays');
      assert.equal(heightOf(s, s.driverPane()), '3');
    });

    it('lets a driver that waits for an answer close its own pane after it', async (t) => {
      const { p, s } = await setup(t);
      s.startLoop('--reviewers codex --rounds 1');
      const events = await s.untilFinished();
      await s.question(events);
      const waitingDriver = s.driverPane(events);
      const reviewer = launchedOf(events, 'codex')[0];
      s.startLoop('--reviewers codex --rounds 1');
      await s.untilFinished(2);
      assert.match(s.capture(waitingDriver), /Close them and their panes\?/, 'the question stays');
      s.tmux('send-keys', '-t', waitingDriver, 'y');
      await waitFor(() => !paneIds(s).includes(waitingDriver), { what: 'the answered driver\'s pane to close', ms: 5000, detail: () => s.screens() });
      assert.ok(!pidAlive(reviewer.pid), 'the answer still ends the reviewer');
      assert.equal(heightOf(s, s.driverPane()), '3', 'the new driver\'s pane stays as it was');
    });
  });

  it('names the reviewers with open points in the report of a pause', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '1500' } });
    s.startLoop('--reviewers codex --rounds 1');
    await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'codex') > 0, { what: 'the codex review' });
    await s.pause();
    const stopped = p.stopped(p.trace()).at(-1);
    assert.equal(stopped.reason, 'paused');
    assert.deepEqual(stopped.openPoints, ['codex']);
    const screen = s.capture(s.driverPane());
    assert.match(screen, /^Paused\./m);
    assert.match(screen, /open points above low: codex\./);
  });

  it('reads a cut trace across two restarts', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '1500' } });
    s.startLoop('--reviewers codex --rounds 2');
    await p.untilTrace((ev) => countOf(ev, 'dispatch', (e) => e.agent === 'codex') > 0 && countOf(ev, 'session.launched') > 0);
    await s.pause();
    const lines = readFileSync(p.traceFile(), 'utf8').trimEnd().split('\n');
    const last = lines.pop();
    assert.equal(JSON.parse(last).event, 'loop.stopped');
    writeFileSync(p.traceFile(), lines.join('\n') + '\n' + last.slice(0, Math.floor(last.length / 2)));
    s.startLoop();
    await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2, { what: 'the restart after the cut' });
    await s.pause();
    s.startLoop();
    await s.untilFinished();
    const text = readFileSync(p.traceFile(), 'utf8');
    assert.ok(text.endsWith('\n'));
    for (const line of text.trimEnd().split('\n')) JSON.parse(line);
    assertEachOnce(p.prompts(), ['codex|1', 'codex|2', 'author|1', 'author|2']);
  });

  it('keeps the roster on a plain restart', async (t) => {
    const project1 = project(t);
    writeUserConfig(project1, { reviewers: { gemini: { rounds: 2 } } });
    const s = await server(project1);
    s.startLoop('--reviewers codex --rounds 1');
    await project1.untilTrace((ev) => countOf(ev, 'loop.started') > 0);
    await s.pause();
    s.startLoop();
    await s.untilFinished();
    const events = project1.trace();
    assert.deepEqual(project1.started(events).at(-1).reviewers.map((r) => r.name), ['codex']);
    assertEachOnce(project1.prompts(), ['codex|1', 'author|1']);
  });

  it('keeps the author\'s turn open until its commit', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_COMMIT_DELAY_MS: '3000' } });
    s.startLoop('--reviewers codex --rounds 2');
    await s.untilFinished();
    const events = p.trace();
    const completed = events.filter((e) => e.event === 'turn.completed' && e.agent === 'author' && e.round === 1);
    assert.equal(completed.length, 1);
    const commitSeconds = Number(git(p.ws.docs, 'log', '--format=%ct %s').split('\n').find((line) => line.includes('round 1 responses')).split(' ')[0]);
    assert.ok(Date.parse(completed[0].t) >= commitSeconds * 1000, 'turn.completed comes after the responses commit');
    assert.ok(events.indexOf(completed[0]) < events.findIndex((e) => e.event === 'round.started' && e.round === 2));
  });

  it('takes a restart typed while the author answers', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '3000' } });
    s.startLoop('--reviewers codex --rounds 1');
    await p.untilTrace((ev) => countOf(ev, 'dispatch', (e) => e.agent === 'author') > 0, { ms: 60000 });
    await s.pause();
    s.startLoop();
    await s.untilFinished();
    assertEachOnce(p.prompts(), ['codex|1', 'author|1']);
  });

  it('waits for a draft to clear', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop('--reviewers codex --rounds 2');
    await p.untilTrace((ev) => countOf(ev, 'round.started', (e) => e.round === 2) > 0);
    const [{ pid }] = launchedOf(p.trace(), 'codex');
    const pane = paneOfPid(s, pid);
    s.tmux('send-keys', '-t', pane, '-l', 'half typed');
    await sleep(3000);
    assert.equal(p.prompts()['codex|2'], undefined, 'no round-2 prompt reached codex');
    s.tmux('send-keys', '-t', pane, 'C-u');
    await waitFor(() => p.prompts()['codex|2'] === 1, { what: 'the round-2 prompt' });
    await s.untilFinished();
    assert.equal(p.prompts()['codex|2'], 1);
    assert.ok(!p.log().some((e) => e.text?.includes('half typed')));
  });

  it('does not dispatch an author whose session ended part-way', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_AUTHOR_EXIT_AFTER_FIRST: '1' } });
    s.startLoop('--reviewers codex,gemini --rounds 1');
    const events = await p.untilTrace((ev) => countOf(ev, 'session.exited', (e) => e.agent === 'author') > 0, { what: 'the author to exit', ms: 60000 });
    assert.ok(events.some((e) => e.event === 'session.exited' && e.agent === 'author'));
    await waitFor(() => {
      const screen = s.capture(s.driverPane());
      return screen.includes('round-1-response-codex.md') && screen.includes('round-1-response-gemini.md');
    }, { what: 'the strip to name the present and the missing response files', detail: () => s.screens() });
    assert.equal(p.prompts()['author|1'], 1);
    s.type(s.authorPane, 'claude');
    await waitFor(() => s.capture(s.authorPane).includes('auto mode on'));
    await s.pause();
    s.startLoop();
    await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2);
    await sleep(3000);
    assert.equal(p.prompts()['author|1'], 1, 'no further author prompt, also after a restart');
  });

  it('ends a dropped reviewer and its background child', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_BACKGROUND_codex: '1' } });
    s.startLoop('--reviewers codex,gemini --rounds 1');
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1);
    await s.pause();
    s.startLoop('--reviewers gemini');
    const events = await p.untilTrace((ev) => countOf(ev, 'session.dropped') === 1);
    const session = events.find((e) => e.event === 'session.dropped').session;
    await waitFor(() => marked(session).length === 0, { ms: 20000, what: 'the dropped reviewer and its child to end' });
    assert.ok(!p.reviewFiles().includes('round-1-codex.md'));
    assert.deepEqual(marked(session), []);
  });

  describe('holds the author until a dropped reviewer has exited', { concurrency: 6 }, () => {
    const droppedAfterGemini = async (t, env, restartFlags = '--reviewers gemini') => {
      const { p, s } = await setup(t, { projectEnv: env });
      s.startLoop('--reviewers codex,gemini --rounds 1');
      await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'gemini') > 0, { ms: 60000 });
      await s.pause();
      return { p, s, restart: () => s.startLoop(restartFlags) };
    };

    it('while the fake ignores its first SIGTERM', { timeout: 120000 }, async (t) => {
      const { p, s, restart } = await droppedAfterGemini(t, { FAKE_BACKGROUND_codex: '1', FAKE_SLOW_EXIT_codex: '1' });
      const [{ pid, session }] = launchedOf(p.trace(), 'codex');
      restart();
      await waitFor(() => p.prompts()['author|1'] !== undefined || (pidAlive(pid) && s.capture(s.driverPane()).includes(session)), { what: 'the strip to name codex\'s session', detail: () => s.screens() });
      while (pidAlive(pid)) {
        assert.equal(p.prompts()['author|1'], undefined, 'no author prompt while codex\'s fake runs');
        await sleep(100);
      }
      await waitFor(() => p.prompts()['author|1'] === 1, { what: 'the author prompt after the exit' });
      const exited = p.trace().filter((e) => e.event === 'session.exited' && e.session === session);
      assert.equal(exited.length, 1);
      assert.equal(exited[0].byDriver, true);
      await s.untilFinished();
    });

    it('across a pause right after session.dropped', { timeout: 120000 }, async (t) => {
      const { p, s, restart } = await droppedAfterGemini(t, { FAKE_BACKGROUND_codex: '1', FAKE_SLOW_EXIT_codex: '1', FAKE_SLOW_EXIT_MS: '9000' });
      const [{ pid, session }] = launchedOf(p.trace(), 'codex');
      restart();
      await p.untilTrace((ev) => countOf(ev, 'session.dropped') === 1);
      await s.pause();
      s.startLoop('--reviewers gemini');
      await p.untilTrace((ev) => countOf(ev, 'loop.started') === 3);
      assert.ok(pidAlive(pid), 'codex\'s fake still runs');
      assert.equal(p.prompts()['author|1'], undefined);
      assert.equal(countOf(p.trace(), 'session.exited', (e) => e.session === session), 0);
      await waitFor(() => !pidAlive(pid), { ms: 20000, what: 'codex\'s fake to exit' });
      await waitFor(() => p.prompts()['author|1'] === 1, { what: 'the author prompt' });
      assert.equal(countOf(p.trace(), 'session.exited', (e) => e.session === session), 1);
      await s.untilFinished();
    });

    it('while only a marked child runs, across a pause and a restart', { timeout: 120000 }, async (t) => {
      const { p, s, restart } = await droppedAfterGemini(t, { FAKE_BACKGROUND_codex: '1', FAKE_SLOW_CHILD_codex: '1', FAKE_SLOW_CHILD_MS: '9000' });
      const [{ session }] = launchedOf(p.trace(), 'codex');
      restart();
      await p.untilTrace((ev) => countOf(ev, 'loop.started') === 2);
      const driver = s.driverPane();
      s.tmux('pipe-pane', '-t', driver, 'cat >> ' + quote(join(p.root, 'driver-output')));
      await p.untilTrace((ev) => countOf(ev, 'session.dropped') === 1);
      await s.pause();
      s.startLoop('--reviewers gemini');
      await p.untilTrace((ev) => countOf(ev, 'loop.started') === 3);
      assert.equal(marked(session).length > 0, true, 'the child still runs');
      assert.equal(p.prompts()['author|1'], undefined);
      await waitFor(() => marked(session).length === 0, { ms: 20000, what: 'the child to end' });
      await waitFor(() => p.prompts()['author|1'] === 1, { what: 'the author prompt' });
      const exited = p.trace().filter((e) => e.event === 'session.exited' && e.session === session);
      assert.equal(exited.length, 1);
      assert.equal(exited[0].byDriver, true);
      assert.ok(!existsSync(join(p.root, 'driver-output')) || !readFileSync(join(p.root, 'driver-output'), 'utf8').includes('\x07'), 'no bell for a dropped session');
      await s.untilFinished();
    });

    it('when the harness exited while paused and its child lives on', { timeout: 120000 }, async (t) => {
      const { p, s, restart } = await droppedAfterGemini(t, { FAKE_BACKGROUND_codex: '1', FAKE_SLOW_CHILD_codex: '1', FAKE_SLOW_CHILD_MS: '6000' });
      const [{ pid, session }] = launchedOf(p.trace(), 'codex');
      process.kill(pid, 'SIGKILL');
      await waitFor(() => !pidAlive(pid), { what: 'codex\'s fake to die' });
      restart();
      await p.untilTrace((ev) => countOf(ev, 'session.dropped', (e) => e.session === session) === 1);
      assert.equal(countOf(p.trace(), 'session.exited', (e) => e.session === session), 0, 'no session.exited while the child runs');
      assert.equal(p.prompts()['author|1'], undefined);
      await p.untilTrace((ev) => countOf(ev, 'session.exited', (e) => e.session === session) === 1, { what: 'the exit after the child ended' });
      assert.equal(marked(session).length, 0);
      await waitFor(() => p.prompts()['author|1'] === 1, { what: 'the author prompt' });
      await s.untilFinished();
    });
  });

  it('starts new sessions for a new loop', async (t) => {
    const { p, s } = await setup(t);
    s.startLoop('--reviewers codex,gemini --rounds 1');
    await s.untilFinished();
    const before = p.prompts({ bySession: true });
    const oldSessions = Object.keys(before).map((key) => key.split('|')[0]);
    s.startLoop('--reviewers codex,gemini --rounds 1');
    await s.untilFinished(2);
    const after = p.prompts({ bySession: true });
    for (const key of Object.keys(before)) assert.equal(after[key], before[key], 'the earlier session ' + key + ' got no prompt');
    const events = p.trace();
    for (const agent of ['codex', 'gemini']) {
      const launched = launchedOf(events, agent);
      assert.equal(launched.length, 2);
      assert.ok(!oldSessions.includes(launched[1].session));
      assert.notEqual(launched[0].pid, launched[1].pid);
    }
    assert.equal(p.started(events).at(-1).newLoop, true);
  });

  it('types nothing into a suspended author\'s shell', async (t) => {
    const { p, s } = await setup(t);
    await s.startLoop('--reviewers codex --rounds 1');
    s.tmux('send-keys', '-t', s.authorPane, 'C-z');
    await waitFor(() => /Stopped/.test(s.capture(s.authorPane)), { what: 'the author to stop' });
    await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'codex') > 0, { ms: 60000 });
    await sleep(3000);
    assert.doesNotMatch(s.capture(s.authorPane), /command not found/);
    assert.equal(p.prompts()['author|1'], undefined);
    s.type(s.authorPane, 'fg');
    await waitFor(() => p.prompts()['author|1'] === 1, { what: 'the author prompt after fg', detail: () => s.screens() });
    await s.untilFinished();
    assert.equal(p.prompts()['author|1'], 1);
  });

  it('replaces every reviewer of the round before the author\'s dispatch', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '4000' } });
    s.startLoop('--reviewers codex,gemini --rounds 1');
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1 && launchedOf(ev, 'gemini').length === 1);
    await s.pause();
    s.startLoop('--reviewers grok');
    await s.untilFinished();
    assert.equal(p.prompts()['grok|1'], 1);
    const events = p.trace();
    for (const agent of ['codex', 'gemini']) {
      const [{ session }] = launchedOf(events, agent);
      const exited = events.filter((e) => e.event === 'session.exited' && e.session === session);
      assert.equal(exited.length, 1);
      assert.equal(exited[0].byDriver, true);
    }
  });

  it('relaunches a reviewer that exited while paused', async (t) => {
    const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '5000' } });
    s.startLoop('--reviewers codex --rounds 1');
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1);
    await s.pause();
    const [{ pid }] = launchedOf(p.trace(), 'codex');
    const firstPane = paneOfPid(s, pid);
    process.kill(pid, 'SIGKILL');
    await waitFor(() => !pidAlive(pid), { what: 'codex to die' });
    s.startLoop();
    await s.untilFinished();
    const launched = launchedOf(p.trace(), 'codex');
    assert.equal(launched.length, 2);
    assert.notEqual(paneOfPid(s, launched[1].pid), firstPane);
    assert.equal(p.prompts({ bySession: true })[launched[1].session + '|1'], 1);
  });

  it('keeps the author\'s marker out of the panes it opens on a server that holds it', { timeout: 120000 }, async (t) => {
    const p = project(t, { env: { CLAUDECODE: '1' } });
    const s = await server(p);
    s.tmux('set-environment', '-g', 'CLAUDECODE', '1');
    const result = await s.startLoop('--reviewers codex --rounds 1');
    assert.equal(result.code, 0, result.stderr);
    await p.untilTrace((ev) => launchedOf(ev, 'codex').length === 1);
    for (const pane of s.tmux('list-panes', '-a', '-F', '#{pane_id} #{pane_pid}').split('\n').map((l) => l.split(' ')).filter(([id]) => id !== s.authorPane)) {
      assert.ok(!readFileSync('/proc/' + pane[1] + '/environ', 'utf8').split('\0').includes('CLAUDECODE=1'), pane[0] + ' holds the marker');
    }
    await s.untilFinished();
  });

  describe('refuses a start outside tmux', { concurrency: 6 }, () => {
    // An author whose pane holds no tmux variables. A start that opened a tmux session would open it on the default server of tmuxDir.
    const outsideTmux = async (t, claudeSessionId) => {
      const tmuxDir = realpathSync(mkdtempSync(join(tmpdir(), 'review-loop-tmpdir-')));
      const p = project(t, { env: { TMUX_TMPDIR: tmuxDir, CLAUDE_CODE_SESSION_ID: claudeSessionId } });
      const defaultServer = (...args) => spawnSync(REAL_TMUX, args, { encoding: 'utf8', env: p.serverEnv }).stdout;
      p.cleanups.push(() => {
        defaultServer('kill-server');
        rmSync(tmuxDir, { recursive: true, force: true });
      });
      const s = await server(p, { command: 'env -u TMUX -u TMUX_PANE bash --norc --noprofile -i', noTmux: true });
      return { p, s, defaultServer };
    };
    const shellWords = (line) => execFileSync('sh', ['-c', "printf '%s\\n' " + line], { encoding: 'utf8' }).trimEnd().split('\n');

    it('prints the command that continues the conversation inside tmux', async (t) => {
      const { p, s, defaultServer } = await outsideTmux(t, 'abc');
      const flags = '--reviewers codex --rounds 1';
      const result = await s.startLoop(flags);
      assert.equal(result.code, 1);
      const [reason, command, ...more] = result.stderr.trimEnd().split('\n');
      assert.match(reason, /^review-loop runs only inside tmux\. Quit this conversation/);
      assert.deepEqual(more, []);
      assert.deepEqual(shellWords(command), ['tmux', 'new-session', '-c', p.ws.repo, 'claude', '--resume', 'abc', '/review-loop ' + quote(p.ws.document) + ' ' + flags]);
      assert.equal(defaultServer('list-sessions'), '', 'the start opened a tmux session');
      assert.ok(!existsSync(p.ws.reviewDir));
    });

    it('refuses a bad request for its own reason, without the command', async (t) => {
      const { p, s } = await outsideTmux(t, 'abc');
      const bogus = await s.startLoop('--bogus');
      assert.equal(bogus.code, 1);
      assert.match(bogus.stderr, /--bogus/);
      assert.doesNotMatch(bogus.stderr, /new-session/);
      const inside = await server(p);
      const running = await inside.startLoop('--reviewers codex --rounds 2');
      assert.equal(running.code, 0, running.stderr);
      const locked = await s.startLoop('--reviewers codex --rounds 2');
      assert.equal(locked.code, 1);
      assert.match(locked.stderr, /another loop runs on/);
      assert.doesNotMatch(locked.stderr, /new-session/);
    });

    it('prints no command without a Claude Code session id', async (t) => {
      const { s } = await outsideTmux(t, '');
      const result = await s.startLoop('--reviewers codex --rounds 1');
      assert.equal(result.code, 1);
      assert.match(result.stderr, /^review-loop runs only inside tmux/);
      assert.doesNotMatch(result.stderr, /new-session|--resume/);
    });
  });

  it('refuses a missing document', async (t) => {
    const { p, s } = await setup(t);
    const result = await s.startLoop('', { document: join(p.ws.session, 'missing.md') });
    assert.equal(result.code, 1);
    assert.ok(result.stderr.includes('missing.md'), result.stderr);
    assert.ok(!existsSync(p.ws.reviewDir));
  });

  it('refuses a document the feedback skills do not know, and a bad reviewer name', async (t) => {
    const { p, s } = await setup(t);
    writeFileSync(join(p.ws.session, 'notes.md'), 'x');
    const notes = await s.startLoop('', { document: join(p.ws.session, 'notes.md') });
    assert.equal(notes.code, 1);
    assert.ok(notes.stderr.includes('notes.md'), notes.stderr);
    const name = await s.startLoop("--reviewers 'my reviewer'");
    assert.equal(name.code, 1);
    assert.ok(name.stderr.includes('my reviewer'), name.stderr);
    assert.ok(!existsSync(p.ws.reviewDir));
    assert.equal(s.tmux('list-panes', '-a').split('\n').length, 1, 'nothing was launched');
  });

  it('refuses a second start on the same document', async (t) => {
    const { p, s } = await setup(t);
    await s.startLoop('--reviewers codex --rounds 2');
    const second = await s.startLoop('--reviewers codex --rounds 2');
    assert.equal(second.code, 1);
    assert.ok(second.stderr.includes('another loop runs on ' + p.ws.document), second.stderr);
    assert.equal(countOf(p.trace(), 'loop.started'), 1);
  });

  it('opens a window for each reviewer the grid cannot hold', { timeout: 150000 }, async (t) => {
    const { p, s } = await setup(t);
    s.tmux('new-window', '-d', '-t', 'main:', '-n', 'other');
    let next = 'other';
    const toggle = setInterval(() => {
      try {
        s.tmux('select-window', '-t', 'main:' + next);
        next = next === 'other' ? '0' : 'other';
      } catch { /* the server ended */ }
    }, 150);
    t.after(() => clearInterval(toggle));
    s.startLoop('--rounds 1');
    await s.untilFinished();
    clearInterval(toggle);
    const panes = s.tmux('list-panes', '-s', '-t', 'main', '-F', '#{window_name} #{pane_left} #{pane_height}').split('\n').map((l) => l.split(' '));
    const beside = s.tmux('list-panes', '-t', s.authorPane, '-F', '#{pane_id} #{pane_left} #{pane_height}').split('\n').map((l) => l.split(' ')).filter((row) => Number(row[1]) > 0);
    assert.equal(beside.length, 3);
    for (const [, , height] of beside) assert.ok(Number(height) >= 10, 'a reviewer pane has ' + height + ' rows');
    assert.ok(panes.some(([name]) => name === 'claude'), 'the fourth reviewer has a window of its own: ' + JSON.stringify(panes));
    assert.equal(countOf(p.trace(), 'turn.completed', (e) => e.round === 1 && e.agent !== 'author'), 4);
    assert.ok(!p.trace().some((e) => e.event === 'session.launched' && !e.pid));
  });

  it('opens a window for the first reviewer of an 80 x 12 window', async (t) => {
    const { p, s } = await setup(t, { cols: 80, rows: 12 });
    s.startLoop('--reviewers codex --rounds 1');
    await s.untilFinished();
    assert.equal(s.tmux('list-panes', '-t', 'main:0', '-F', '#{pane_id}').split('\n').length, 2, 'the author window holds the author and the driver only');
    assert.equal(s.tmux('list-windows', '-F', '#{window_name}').split('\n').length, 2);
    assert.equal(p.prompts()['codex|1'], 1);
  });

  it('recovers from a failed split on a restart', { timeout: 150000 }, async (t) => {
    const { p, s } = await setup(t);
    p.arm('split-window', 'REVIEW_LOOP_SESSION=codex-', 'fail');
    s.startLoop('--reviewers codex,gemini --rounds 1');
    await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'gemini') > 0, { ms: 60000 });
    assert.equal(launchedOf(p.trace(), 'codex').length, 0);
    await waitFor(() => {
      const strip = s.capture(s.driverPane());
      return strip.includes('fake split-window failure') && strip.includes('codex exited: waiting for the restart');
    }, { what: 'the strip to show the error and the notice that follows it', detail: () => s.screens() });
    p.disarm('split-window');
    await s.pause();
    s.startLoop();
    await s.untilFinished();
    assert.equal(launchedOf(p.trace(), 'codex').length, 1);
    assert.equal(p.prompts()['codex|1'], 1);
    assert.equal(p.prompts()['author|1'], 1);
  });

  it('keeps a client\'s keys out of a dispatch', { timeout: 120000 }, async (t) => {
    const p = project(t);
    const s = await server(p, { command: 'codex', authorStarts: false });
    const pane = s.authorPane;
    await waitFor(() => /›/.test(s.capture(pane)), { what: 'the fake codex' });
    const { other } = attachClient(p, s);
    await waitFor(() => s.tmux('list-clients').length > 0, { what: 'the client to attach' });
    const stop = join(p.root, 'stop-keys');
    const keys = spawn('sh', ['-c', 'while [ ! -e ' + quote(stop) + ' ]; do ' + REAL_TMUX + ' -L ' + other + ' send-keys -t c x Enter; done'], { stdio: 'ignore' });
    p.cleanups.push(() => {
      writeFileSync(stop, '');
      keys.kill();
    });
    process.env.TMUX = s.socketPath + ',0,0';
    t.after(() => { delete process.env.TMUX; });
    const sentences = Array.from({ length: 50 }, (_, i) => 'typed sentence ' + (i + 1) + ' end');
    for (const sentence of sentences) {
      await typeInto(pane, sentence);
      await sleep(30);
    }
    writeFileSync(stop, '');
    await sleep(500);
    const lines = p.log().filter((e) => e.text !== undefined).map((e) => e.text);
    for (const sentence of sentences) assert.ok(lines.some((line) => line.endsWith(sentence)), sentence + ' arrived');
    assert.ok(lines.includes('x'), 'the client\'s keys arrived');
    assert.ok(!lines.some((line) => /typed sentence \d+ end./s.test(line)), 'a key landed between a dispatch and its Enter');
  });

  describe('driver-pane commands', { concurrency: 6 }, () => {
    const TINT_CODE = '48;5;52';
    const driverOf = (s) => s.capture(s.driverPane());
    const typeCommand = (s, text) => s.type(s.driverPane(), text);
    const styleOf = (s, pane) => s.tmux('show-options', '-p', '-v', '-t', pane, 'window-style');
    const launchedPane = async (p, s, agent) => {
      await p.untilTrace((ev) => launchedOf(ev, agent).length > 0, { what: agent + ' to launch' });
      return paneOfPid(s, launchedOf(p.trace(), agent).at(-1).pid);
    };
    const sentOf = (p) => p.trace().filter((e) => e.event === 'sent');
    const sessionLog = (p, agent) => p.log().filter((e) => e.session?.startsWith(agent + '-'));
    const quietOf = (events, agent) => events.filter((e) => e.event === 'quiet' && e.agent === agent);
    // A reviewer on the fake claude that shows a dialog on its prompt, until the test types "y".
    const atDialog = async (t, { env = {}, flags = '--reviewers claude --rounds 1' } = {}) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DIALOG_claude: '1', ...env } });
      s.startLoop(flags);
      const pane = await launchedPane(p, s, 'claude');
      await waitFor(() => s.capture(pane).includes('Do you want to proceed?'), { what: 'the dialog', detail: () => s.screens() });
      return { p, s, pane };
    };

    it('marks a reviewer at a dialog and clears the mark once answered', { timeout: 90000 }, async (t) => {
      const { p, s, pane } = await atDialog(t);
      const events = await p.untilTrace((ev) => quietOf(ev, 'claude').length > 0, { ms: 5000, what: 'a quiet line within 5 s of the dialog' });
      assert.equal(quietOf(events, 'claude').length, 1);
      assert.equal(s.tmux('display-message', '-p', '-t', s.driverPane(), '#{window_bell_flag}'), '1', 'the driver pane rang the bell');
      assert.equal(styleOf(s, pane), 'bg=colour52');
      await waitFor(() => driverOf(s).includes('claude 1/1: QUIET'), { what: 'the mark on the strip', detail: () => s.screens() });
      const client = attachClient(p, s);
      await waitFor(() => client.rendered().includes(TINT_CODE), { what: 'the tint in an attached client', detail: () => client.rendered() });
      await sleep(2500);
      assert.equal(quietOf(p.trace(), 'claude').length, 1, 'one quiet line for the spell');
      typeCommand(s, 'claude y');
      await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'claude') > 0, { what: 'the round to complete' });
      assert.equal(styleOf(s, pane), '');
      assert.doesNotMatch(driverOf(s), /QUIET/);
      await waitFor(() => !client.rendered().includes(TINT_CODE), { what: 'the tint to go', detail: () => client.rendered() });
    });

    it('gives back the pane\'s own style', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DIALOG_claude: '1' } });
      s.startLoop('--reviewers claude --rounds 1');
      const pane = await launchedPane(p, s, 'claude');
      s.tmux('set-option', '-p', '-t', pane, 'window-style', 'fg=white,bg=blue');
      await p.untilTrace((ev) => quietOf(ev, 'claude').length > 0, { what: 'a quiet line' });
      assert.equal(styleOf(s, pane), 'bg=colour52');
      typeCommand(s, 'claude y');
      await waitFor(() => styleOf(s, pane) === 'fg=white,bg=blue', { what: 'the pane\'s own style back', detail: () => styleOf(s, pane) });
    });

    it('watches the author until its commit', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DIALOG_author: '1', FAKE_COMMIT_DELAY_MS: '1000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => quietOf(ev, 'author').length > 0, { ms: 60000, what: 'a quiet line of the author' });
      assert.ok(p.ledger().includes('feedback addressed'), 'the author is warned after its ledger line');
      assert.equal(countOf(p.trace(), 'turn.completed', (e) => e.agent === 'author'), 0);
      assert.equal(styleOf(s, s.authorPane), 'bg=colour52');
      await waitFor(() => driverOf(s).includes('author: QUIET'), { what: 'the mark on the strip', detail: () => s.screens() });
      typeCommand(s, 'author y');
      await s.untilFinished();
      assert.equal(quietOf(p.trace(), 'author').length, 1);
      assert.equal(styleOf(s, s.authorPane), '');
    });

    for (const [ending, end] of [['when its session exits', (p) => process.kill(launchedOf(p.trace(), 'claude').at(-1).pid, 'SIGTERM')], ['when the loop pauses', (p, s) => s.pause()]]) {
      it('clears the tint ' + ending, { timeout: 90000 }, async (t) => {
        const { p, s, pane } = await atDialog(t);
        await p.untilTrace((ev) => quietOf(ev, 'claude').length > 0, { what: 'a quiet line' });
        assert.equal(styleOf(s, pane), 'bg=colour52');
        await end(p, s, pane);
        await waitFor(() => styleOf(s, pane) === '', { what: 'the tint to go', detail: () => s.screens() });
      });
    }

    it('shows the round of each reviewer', { timeout: 90000 }, async (t) => {
      const { s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '3000' } });
      s.startLoop('--reviewers codex,gemini --rounds 2 --rounds codex=1');
      const stripIn = (round, row1) => waitFor(() => {
        const rows = s.driverPane() ? driverOf(s).split('\n') : [];
        return row1.test(rows[0]) && rows;
      }, { what: 'the strip of round ' + round, detail: () => s.screens() });
      const first = await stripIn(1, /^codex 1\/1: \w.* \| gemini 1\/2: \w.* \| author: \w/);
      assert.equal(first[1], '', 'row 2 is empty while the reviewers work');
      const second = await stripIn(2, /^codex: left \| gemini 2\/2: \w.* \| author: \w/);
      assert.equal(second[1], '', 'row 2 is empty while the reviewers work');
    });

    it('shows a reviewer that joins at the next round with that round', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_COMMIT_DELAY_MS: '20000' } });
      s.startLoop('--reviewers codex --rounds 2');
      await p.untilTrace((ev) => countOf(ev, 'dispatch', (e) => e.agent === 'author') > 0, { what: 'the author\'s turn' });
      await s.pauseAndRestart('--reviewers codex,gemini --rounds gemini=2');
      await waitFor(() => /^codex 1\/2: \w.* \| gemini 2\/3: \w.* \| author: \w.*\nwaiting for the author's commit of round 1\n/.test(driverOf(s)), { what: 'the strip with the joining reviewer', detail: () => s.screens() });
    });

    it('types a command into an agent\'s pane and records it', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '20000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      typeCommand(s, 'codex /compact');
      await waitFor(() => sessionLog(p, 'codex').some((e) => e.text === '/compact'), { what: '/compact to reach codex', detail: () => s.screens() });
      const [sent] = sentOf(p);
      assert.deepEqual({ agent: sent.agent, text: sent.text, key: sent.key }, { agent: 'codex', text: '/compact', key: undefined });
    });

    it('sends Escape and records the key', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '20000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      typeCommand(s, 'codex Escape');
      await waitFor(() => sessionLog(p, 'codex').some((e) => e.key === 'Escape'), { what: 'Escape to reach codex', detail: () => s.screens() });
      const [sent] = sentOf(p);
      assert.deepEqual({ agent: sent.agent, text: sent.text, key: sent.key }, { agent: 'codex', text: undefined, key: 'Escape' });
    });

    it('keeps a typed command across redraws', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '30000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      s.tmux('send-keys', '-t', s.driverPane(), '-l', 'codex hel');
      await sleep(2500);
      assert.match(driverOf(s).split('\n')[2], /^> codex hel/);
      s.tmux('send-keys', '-t', s.driverPane(), '-l', 'lo');
      s.tmux('send-keys', '-t', s.driverPane(), 'Enter');
      await waitFor(() => sessionLog(p, 'codex').some((e) => e.text === 'hello'), { what: 'hello to reach codex', detail: () => s.screens() });
      // A tick repairs a scrolled strip within a second, so several commands make the check hit the moment after Enter.
      for (let n = 0; n < 5; n++) {
        s.tmux('send-keys', '-t', s.driverPane(), '-l', 'codex x' + n);
        s.tmux('send-keys', '-t', s.driverPane(), 'Enter');
        await sleep(60);
        const rows = driverOf(s).split('\n');
        assert.match(rows[0], /codex 1\/1: .*author: /, 'row 1 keeps the strip');
        assert.doesNotMatch(rows[1], /^>|codex x/, 'row 2 holds no command');
        assert.match(rows[2], /^>/, 'row 3 is the prompt');
        await sleep(240);
      }
    });

    it('runs a typed command after the automatic step in flight', { timeout: 120000 }, async (t) => {
      const { p, s } = await setup(t);
      s.startLoop('--reviewers codex --rounds 2');
      const pane = await launchedPane(p, s, 'codex');
      p.arm('paste-buffer', 'review-loop-' + pane + ' -t');
      await waitFor(() => p.reached('paste-buffer'), { what: 'the paste to codex at the gate', ms: 60000, detail: () => s.screens() });
      typeCommand(s, 'codex /compact');
      await sleep(2500);
      assert.equal(sessionLog(p, 'codex').some((e) => e.text === '/compact'), false, 'the command waits for the step in flight');
      p.disarm('paste-buffer');
      p.open('paste-buffer');
      await waitFor(() => sessionLog(p, 'codex').some((e) => e.text === '/compact'), { what: '/compact to reach codex', detail: () => s.screens() });
      const texts = sessionLog(p, 'codex').filter((e) => e.text !== undefined).map((e) => e.text);
      assert.match(texts.at(-2), /Round 2\./);
      assert.equal(texts.at(-1), '/compact');
      const events = p.trace();
      assert.ok(events.findLastIndex((e) => e.event === 'dispatch' && e.agent === 'codex') < events.findIndex((e) => e.event === 'sent'));
      assert.doesNotMatch(driverOf(s), /tmux error/);
    });

    it('types the open dispatch again', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '20000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      typeCommand(s, 'again codex');
      await waitFor(() => p.prompts()['codex|1'] === 2, { what: 'the dispatch a second time', detail: () => s.screens() });
      const dispatches = p.trace().filter((e) => e.event === 'dispatch' && e.agent === 'codex');
      assert.equal(dispatches.length, 2);
      assert.equal(dispatches[1].again, true);
      assert.equal(dispatches[0].again, undefined);
      assert.equal(dispatches[1].text, dispatches[0].text);
      assert.equal(dispatches[1].session, dispatches[0].session);
      assert.equal(sentOf(p).length, 0, 'again writes a dispatch, not a sent line');
    });

    it('refuses again with no open dispatch', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_COMMIT_DELAY_MS: '15000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => countOf(ev, 'turn.completed', (e) => e.agent === 'codex') > 0, { ms: 60000 });
      const before = p.trace().filter((e) => e.event === 'dispatch').length;
      typeCommand(s, 'again codex');
      await waitFor(() => /refused.*codex.*no open dispatch/.test(driverOf(s)), { what: 'the refusal on the strip', detail: () => s.screens() });
      assert.equal(p.trace().filter((e) => e.event === 'dispatch').length, before);
      assert.equal(sentOf(p).length, 0);
    });

    it('refuses a command for a suspended author or an unknown agent', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '30000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      s.tmux('send-keys', '-t', s.authorPane, 'C-z');
      await waitFor(() => /Stopped/.test(s.capture(s.authorPane)), { what: 'the author to stop' });
      typeCommand(s, 'nobody hello');
      await waitFor(() => /refused.*nobody/.test(driverOf(s)), { what: 'the refusal of nobody', detail: () => s.screens() });
      typeCommand(s, 'author hello');
      await waitFor(() => /refused.*author/.test(driverOf(s)), { what: 'the refusal of the author', detail: () => s.screens() });
      await sleep(1500);
      assert.equal(sentOf(p).length, 0);
      assert.ok(!p.log().some((e) => e.text === 'hello'));
      assert.doesNotMatch(s.capture(s.authorPane), /hello/);
    });

    it('pauses on Ctrl-C while the command line holds text', { timeout: 90000 }, async (t) => {
      const { p, s } = await setup(t, { projectEnv: { FAKE_DELAY_MS: '30000' } });
      s.startLoop('--reviewers codex --rounds 1');
      await p.untilTrace((ev) => launchedOf(ev, 'codex').length > 0);
      s.tmux('send-keys', '-t', s.driverPane(), '-l', 'codex h');
      await s.pause();
      assert.equal(p.stopped(p.trace()).at(-1).reason, 'paused');
    });
  });
});
