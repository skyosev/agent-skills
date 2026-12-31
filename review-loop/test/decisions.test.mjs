import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  parseLedger, parseTrace, openSeverity, loadConfig, parseStartArgs, harnessOf, reviewDirOf, planStart, launchCommand,
  TOOL_ENV, withoutToolEnv, reviewerDispatch, authorDispatch, nextSteps, usageOf, inputBox, procStat, isQuiet,
} from '../scripts/review-loop.mjs';

const DOC = 'docs/process/2026-12-17-probe loop/brainstorm.md';
const T = '2026-12-17T10:00:00Z';
const C1 = 'codex-1a2b3c4d';
const G1 = 'gemini-5e6f7a8b';
const AUTHOR = 'author-7-70';
const BT = '\u0060';

const traceOf = (...events) => events.map((e) => JSON.stringify({ t: T, ...e })).join('\n') + '\n';
const ledgerOf = (...rows) =>
  ['# Review ledger: brainstorm.md', ...rows.map(([round, who, kind, files]) =>
    '- 2026-12-17 10:00 · round ' + round + ' · ' + who + ' · ' + kind + ' · ' + [].concat(files).join(', '))].join('\n') + '\n';
const tr = (...events) => parseTrace(traceOf(...events));
const lg = (...rows) => parseLedger(ledgerOf(...rows));

const reviewer = (name, extra = {}) => ({
  name, command: name === 'gemini' ? ['agy', '-i', '{prompt}'] : [name, '{prompt}'],
  harness: name === 'gemini' ? 'agy' : name, firstRound: 1, lastRound: 3, ...extra,
});
const loopOf = (extra = {}) => ({
  event: 'loop.started', t: T, document: DOC, newLoop: true, continuesAt: 1,
  reviewers: [reviewer('codex'), reviewer('gemini')],
  author: { session: AUTHOR, pid: 7, start: '70' },
  driver: { pid: 8, start: '80', pane: '%1', token: 'abcd', socket: '/tmp/tmux-1/default' }, ...extra,
});
const launched = (agent, session) => ({ event: 'session.launched', agent, session, command: [agent], pid: 100, start: '1' });
const dispatched = (agent, round, session) => ({ event: 'dispatch', agent, round, session, harness: agent, text: 'x' });
const completed = (agent, round, files) => ({ event: 'turn.completed', agent, round, files });
const roundStarted = (round, reviewers) => ({ event: 'round.started', round, reviewers });
const exitedEv = (agent, session) => ({ event: 'session.exited', agent, session, byDriver: false });
const left = (agent, round) => ({ event: 'reviewer.left', agent, round, reason: 'rounds' });
const stopped = (reason) => ({ event: 'loop.stopped', reason, unanswered: [] });
const liveOf = (...sessions) => (s) => sessions.includes(s);

const viewOf = (o = {}) => ({
  loop: loopOf(), ledger: [], committed: null, trace: [], files: new Set(), live: () => false, severity: () => null, ...o,
});
const severities = (levels) => (name, round) => levels[name + ':' + round] ?? null;

const DEFAULT_PROGRAMS = ['codex', 'agy', 'grok', 'claude'];
const allOnPath = (p) => DEFAULT_PROGRAMS.includes(p);
// config is the content of the user's file.
const startOf = ({ config = {}, onPath = allOnPath, ...o } = {}) => ({
  config: loadConfig('/c/config.json', onPath, () => JSON.stringify(config)),
  trace: [], ledger: [], files: new Set(), siblings: new Set(['brainstorm.md']), onPath, processLive: () => false, ...o,
  request: { document: DOC, rounds: { byName: {} }, model: {}, effort: {}, ...o.request },
});
const names = (plan) => plan.reviewers.map((r) => r.name);
const SPEC_CONFIG = {
  reviewers: {
    codex: { model: 'gpt-6.2-sol', effort: 'high', rounds: 2 },
    gemini: { command: ['agy', '-i', '{prompt}'], effort: 'high', rounds: 1 },
  },
};

describe('parseLedger', () => {
  const clean = [
    '# Review ledger: brainstorm.md',
    '- 2026-12-16 17:51 · round 1 · codex · reviewed · round-1-codex.md',
    '- 2026-12-16 18:00 · round 1 · gemini · reviewed · round-1-gemini.md',
    '- 2026-12-16 18:20 · round 1 · author · feedback addressed · round-1-response-codex.md, round-1-response-gemini.md',
  ];

  it('reads the round, name, kind and files of each line', () => {
    const lines = parseLedger(clean.join('\n') + '\n');
    assert.equal(lines.length, 3);
    assert.deepEqual(lines[0], { round: 1, who: 'codex', kind: 'reviewed', files: ['round-1-codex.md'], line: clean[1] });
    assert.deepEqual(lines[2].files, ['round-1-response-codex.md', 'round-1-response-gemini.md']);
    assert.deepEqual([lines[2].who, lines[2].kind], ['author', 'feedback addressed']);
  });

  it('reads a decision made without the user as a line of its own kind', () => {
    const decided = '- 2026-12-16 18:15 · round 1 · author · decided without the user · codex point 2 · round-1-response-codex.md';
    const lines = parseLedger([clean[0], clean[1], decided, clean[3]].join('\n'));
    assert.deepEqual(lines[1], { round: 1, who: 'author', kind: 'decided without the user', files: ['round-1-response-codex.md'], line: decided });
  });

  it('reads a hand-edited ledger as the clean one', () => {
    const backFilled = '- 2026-12-16 09:00 · round 1 · grok · reviewed · round-1-grok.md';
    const messy = [
      clean[0], clean[1] + '   ', '', '# Review ledger: brainstorm.md', clean[2] + '\r',
      '', backFilled + '  \r', clean[3], '',
    ].join('\n');
    const expected = parseLedger([clean[0], clean[1], clean[2], backFilled, clean[3]].join('\n'));
    assert.deepEqual(parseLedger(messy), expected);
    assert.deepEqual(expected.map((l) => l.who), ['codex', 'gemini', 'grok', 'author']);
  });

  it('skips a line that is not a ledger line', () => {
    const lines = parseLedger('- a list item · with · dots · and · more\n- 2026-12-16 · round x · a · b · c\n');
    assert.deepEqual(lines, []);
  });

  it('reads a decided-without-the-user line as its own kind', () => {
    const [line] = parseLedger('- 2026-12-16 15:10 · round 2 · author · decided without the user · codex point 3 · round-2-response-codex.md\n');
    assert.equal(line.who, 'author');
    assert.equal(line.round, 2);
    assert.equal(line.kind, 'decided without the user');
    assert.deepEqual(line.files, ['round-2-response-codex.md']);
  });
});

describe('parseTrace', () => {
  it('ignores a cut last line', () => {
    const text = traceOf({ event: 'a' }, { event: 'b' }, { event: 'c' }) + '{"t":"2026-12-17T10:00:00Z","eve';
    assert.deepEqual(parseTrace(text).map((e) => e.event), ['a', 'b', 'c']);
  });

  it('throws on a bad middle line, naming it', () => {
    const text = '{"event":"a"}\nnot json\n{"event":"c"}\n';
    assert.throws(() => parseTrace(text), new Error('trace.jsonl line 2 is not JSON'));
  });

  it('waits on a dispatch whose next line was cut', () => {
    const loop = loopOf({ reviewers: [reviewer('codex')] });
    const text = traceOf(loop, roundStarted(1, ['codex']), launched('codex', C1), dispatched('codex', 1, C1)) + '{"t":"2026-12-1';
    const steps = nextSteps(viewOf({ loop, trace: parseTrace(text), live: liveOf(C1) }));
    assert.deepEqual(steps, [{ kind: 'wait', agent: 'codex', round: 1, why: 'turn' }]);
  });
});

describe('loadConfig', () => {
  const readOf = (text) => (p) => (p === '/c/config.json' ? text : null);
  const load = (value) => loadConfig('/c/config.json', allOnPath, readOf(typeof value === 'string' ? value : JSON.stringify(value)));
  const defaults = JSON.parse(readFileSync(new URL('../config.default.json', import.meta.url), 'utf8'));

  it('gives the default config for a missing file', () => {
    assert.deepEqual(loadConfig('/c/config.json', allOnPath, () => null), defaults);
  });

  it('changes only the keys the file gives', () => {
    const { codex, gemini, ...others } = defaults.reviewers;
    assert.deepEqual(load(SPEC_CONFIG), {
      ...defaults,
      reviewers: {
        codex: { ...codex, model: 'gpt-6.2-sol', effort: 'high', rounds: 2 },
        gemini: { ...gemini, effort: 'high', rounds: 1 },
        ...others,
      },
    });
  });

  it('takes a reviewer out with null', () => {
    assert.deepEqual(Object.keys(load({ reviewers: { claude: null } }).reviewers), ['codex', 'gemini', 'grok']);
  });

  it('takes null for a reviewer only', () => {
    assert.throws(() => load({ reviewers: null }), /reviewers/);
    assert.throws(() => load({ reviewers: { codex: { command: null } } }), /reviewers\.codex\.command/);
    assert.throws(() => load({ policy: null }), /policy/);
  });

  it('refuses a misspelled key, naming file and key', () => {
    assert.throws(() => load({ reviewrs: {} }), (e) => e.message.includes('/c/config.json') && e.message.includes('reviewrs'));
    assert.throws(() => load({ reviewers: { codex: { modle: 'x' } } }), /reviewers\.codex\.modle/);
  });

  it('refuses zero rounds and a wrong type', () => {
    assert.throws(() => load({ reviewers: { codex: { rounds: 0 } } }), /reviewers\.codex\.rounds/);
    assert.throws(() => load({ rounds: 0 }), /: rounds must be an integer/);
    assert.throws(() => load({ reviewers: { codex: { model: 3 } } }), /reviewers\.codex\.model/);
  });

  it('refuses a command without one {prompt}', () => {
    assert.throws(() => load({ reviewers: { codex: { command: ['codex'] } } }), /reviewers\.codex\.command/);
    assert.throws(() => load({ reviewers: { codex: { command: ['codex', '{prompt}', '{prompt}'] } } }), /reviewers\.codex\.command/);
  });

  it('refuses invalid JSON, naming the file', () => {
    assert.throws(() => load('{'), /\/c\/config\.json/);
  });

  it('reads severityRule as true or false', () => {
    assert.equal(load({ severityRule: true }).severityRule, true);
    assert.throws(() => load({ severityRule: 'yes' }), /severityRule/);
  });

  it('reads policy as ask or recommended', () => {
    assert.equal(load({ policy: 'recommended' }).policy, 'recommended');
    assert.equal(load({ policy: 'ask' }).policy, 'ask');
    assert.throws(() => load({ policy: 'auto' }), /policy/);
  });
});

describe('parseStartArgs', () => {
  it('reads the document and every flag', () => {
    const request = parseStartArgs([DOC, '--reviewers', 'codex,gemini', '--rounds', '2', '--rounds', 'gemini=1',
      '--model', 'codex=gpt-6.2-sol', '--effort', 'codex=high']);
    assert.deepEqual(request, {
      document: DOC, reviewers: ['codex', 'gemini'], rounds: { all: 2, byName: { gemini: 1 } },
      model: { codex: 'gpt-6.2-sol' }, effort: { codex: 'high' },
    });
  });

  it('reads the severity rule flags without a value', () => {
    assert.equal(parseStartArgs([DOC, '--severity-rule']).severityRule, true);
    assert.equal(parseStartArgs(['--no-severity-rule', DOC]).severityRule, false);
    assert.equal('severityRule' in parseStartArgs([DOC]), false);
  });

  it('reads the policy flag with a value', () => {
    assert.equal(parseStartArgs([DOC, '--policy', 'ask']).policy, 'ask');
    assert.equal('policy' in parseStartArgs([DOC]), false);
    assert.throws(() => parseStartArgs([DOC, '--policy', 'auto']), /--policy/);
    assert.throws(() => parseStartArgs([DOC, '--policy']), /--policy/);
  });

  it('refuses malformed flags', () => {
    assert.throws(() => parseStartArgs([DOC, '--bogus']), /--bogus/);
    assert.throws(() => parseStartArgs([DOC, '--rounds']), /--rounds/);
    assert.throws(() => parseStartArgs([DOC, '--rounds', '0']), /--rounds/);
    assert.throws(() => parseStartArgs([DOC, '--rounds', 'codex=two']), /--rounds/);
    assert.throws(() => parseStartArgs([DOC, '--model', 'codex']), /--model/);
    assert.throws(() => parseStartArgs(['--rounds', '2']), /document/);
  });
});

describe('openSeverity', () => {
  it('reads the level of the last line', () => {
    assert.equal(openSeverity('# Round 1\n\nOpen severity: medium'), 'medium');
    assert.equal(openSeverity('# Round 1\r\n\r\nOpen severity: high   \r\n\r\n\n'), 'high');
    for (const level of ['critical', 'high', 'medium', 'low', 'none']) assert.equal(openSeverity('x\nOpen severity: ' + level + '\n'), level);
  });

  it('gives null without a readable line', () => {
    assert.equal(openSeverity(''), null);
    assert.equal(openSeverity('# Round 1\n\n**Revise.**\n'), null);
    assert.equal(openSeverity('x\nOpen severity: unclear\n'), null);
    assert.equal(openSeverity('x\nOpen severity: Medium\n'), null);
  });

  it('reads only the last nonblank line', () => {
    assert.equal(openSeverity('~~~\nOpen severity: low\n~~~\n\nMore text.\n'), null);
    assert.equal(openSeverity('Open severity: low\n\nOpen severity: unclear\n'), null);
  });
});

describe('harnessOf', () => {
  it('maps agent and cursor-agent to Grok Build', () => {
    assert.equal(harnessOf('/usr/bin/cursor-agent'), 'grok');
    assert.equal(harnessOf('agent'), 'grok');
    assert.equal(harnessOf('grok'), 'grok');
    assert.equal(harnessOf('/usr/local/bin/claude'), 'claude');
    assert.equal(harnessOf('my-wrapper.sh'), null);
  });
});

describe('reviewDirOf', () => {
  it('routes plan files to the index', () => {
    assert.equal(reviewDirOf('docs/p/00.plan.md', new Set(['00.plan.md', '01.x.md'])), 'docs/p/review-plan');
    assert.equal(reviewDirOf('docs/p/01.x.md', new Set(['01.x.md'])), 'docs/p/review-plan');
    assert.throws(() => reviewDirOf('docs/p/02.y.md', new Set(['00.plan.md', '02.y.md'])), /00\.plan\.md/);
    assert.throws(() => reviewDirOf('docs/p/01.x.md', new Set(['00.plan.md', '01.x.md'])), /00\.plan\.md/);
  });

  it('maps the brainstorm and the spec', () => {
    assert.equal(reviewDirOf(DOC, new Set(['brainstorm.md'])), 'docs/process/2026-12-17-probe loop/review-brainstorm');
    assert.equal(reviewDirOf('spec.md', new Set(['spec.md'])), 'review-spec');
  });

  it('gives each senior-review report a folder of its own', () => {
    const report = '2026-12-17-senior-review-opus-5-5.md';
    const dir = 'docs/p/review-2026-12-17-senior-review-opus-5-5';
    assert.equal(reviewDirOf('docs/p/' + report, new Set([report])), dir);
    assert.equal(reviewDirOf('docs/p/' + report, new Set(['00.plan.md', report])), dir);
    assert.equal(reviewDirOf('docs/p/2026-12-18-senior-review-opus-5-5.md', new Set([report])), 'docs/p/review-2026-12-18-senior-review-opus-5-5');
  });

  it('gives each hunter audit a folder of its own', () => {
    for (const hunter of ['type', 'simplicity', 'test', 'doc']) {
      const name = '2026-12-31-' + hunter + '-hunter-audit-opus-5-6';
      assert.equal(reviewDirOf('docs/p/' + name + '.md', new Set([name + '.md'])), 'docs/p/review-' + name);
    }
  });

  it('names the reports when it refuses another dated file', () => {
    assert.throws(() => reviewDirOf('docs/p/2026-12-17-notes.md', new Set()), /2026-12-17-notes\.md is not a document .*senior-review report or a hunter audit/);
    assert.throws(() => reviewDirOf('docs/p/2026-12-17-hunter-audit-notes.md', new Set()), /is not a document/);
  });
});

describe('planStart', () => {
  it('takes the default reviewers whose program is on PATH', () => {
    const plan = planStart(startOf({ onPath: (p) => ['codex', 'agy'].includes(p) }));
    assert.deepEqual(plan.reviewers, [reviewer('codex'), reviewer('gemini')]);
    assert.equal(plan.newLoop, true);
    assert.equal(plan.continuesAt, 1);
    assert.equal(plan.reviewDir, 'docs/process/2026-12-17-probe loop/review-brainstorm');
  });

  it("takes the config's models, efforts and rounds, and keeps the other default reviewers", () => {
    const plan = planStart(startOf({ config: SPEC_CONFIG }));
    const [codex, gemini, ...others] = plan.reviewers;
    assert.deepEqual(others, [reviewer('grok'), reviewer('claude')]);
    assert.deepEqual([codex.model, codex.effort, codex.lastRound], ['gpt-6.2-sol', 'high', 2]);
    assert.deepEqual([gemini.effort, gemini.lastRound], ['high', 1]);
    assert.equal('model' in gemini, false);
  });

  it('lets the request change one reviewer', () => {
    const plan = planStart(startOf({ config: SPEC_CONFIG, request: { rounds: { byName: { gemini: 2 } } } }));
    assert.deepEqual(plan.reviewers.map((r) => r.lastRound), [2, 2, 3, 3]);
    assert.equal(plan.reviewers[0].model, 'gpt-6.2-sol');
    const all = planStart(startOf({ config: SPEC_CONFIG, request: { rounds: { all: 5, byName: {} } } }));
    assert.deepEqual(all.reviewers.map((r) => r.lastRound), [5, 5, 5, 5]);
  });

  it("gives the config's rounds to each reviewer without its own", () => {
    const config = { rounds: 2, reviewers: { gemini: { rounds: 1 } } };
    assert.deepEqual(planStart(startOf({ config })).reviewers.map((r) => r.lastRound), [2, 1, 2, 2]);
  });

  it('runs a reviewer that the config adds', () => {
    const plan = planStart(startOf({ config: { reviewers: { second: { command: ['codex', '{prompt}'] } } } }));
    assert.deepEqual(names(plan), ['codex', 'gemini', 'grok', 'claude', 'second']);
    assert.deepEqual([plan.reviewers[4].harness, plan.reviewers[4].lastRound], ['codex', 3]);
  });

  it('runs a named reviewer that the config takes out', () => {
    const plan = planStart(startOf({ config: { reviewers: { grok: null } }, request: { reviewers: ['grok'] } }));
    assert.deepEqual(plan.reviewers, [reviewer('grok')]);
  });

  it('takes the model and effort of the request over those of the config', () => {
    const plan = planStart(startOf({ config: SPEC_CONFIG, request: { model: { codex: 'm2' }, effort: { gemini: 'low' } } }));
    assert.deepEqual([plan.reviewers[0].model, plan.reviewers[1].effort], ['m2', 'low']);
  });

  it('runs a named reviewer alone with its built-in command', () => {
    const plan = planStart(startOf({ config: SPEC_CONFIG, request: { reviewers: ['grok'] } }));
    assert.deepEqual(plan.reviewers, [reviewer('grok')]);
    assert.deepEqual(plan.reviewers[0].command, ['grok', '{prompt}']);
  });

  it('refuses a program that is no known harness', () => {
    const config = { reviewers: { codex: { command: ['my-wrapper.sh', '{prompt}'] } } };
    assert.throws(() => planStart(startOf({ config, onPath: () => true })), /my-wrapper\.sh/);
  });

  it('refuses a named or configured reviewer whose program is missing, and skips a missing default', () => {
    assert.throws(() => planStart(startOf({ request: { reviewers: ['grok'] }, onPath: () => false })), /grok/);
    assert.throws(() => planStart(startOf({ config: { reviewers: { gemini: { rounds: 1 } } }, onPath: (p) => p === 'codex' })), /"gemini", agy, is not on PATH/);
    assert.deepEqual(names(planStart(startOf({ onPath: (p) => p === 'claude' }))), ['claude']);
  });

  it('refuses a reviewer with no command', () => {
    assert.throws(() => planStart(startOf({ request: { reviewers: ['mistral'] } })), /mistral/);
  });

  it('reads its tables by own keys only', () => {
    assert.throws(() => planStart(startOf({ request: { reviewers: ['constructor'] } })), /reviewer "constructor" has no command/);
    assert.throws(() => loadConfig('/c/config.json', allOnPath, () => '{"reviewers":{"codex":{"constructor":"x"}}}'), /reviewers\.codex\.constructor is an unknown key/);
    assert.equal(harnessOf('constructor'), null);
    assert.throws(() => reviewDirOf('docs/constructor', new Set()), /constructor is not a document/);
  });

  it('refuses an unknown document and a bad reviewer name', () => {
    const refused = (request, input) =>
      assert.throws(() => planStart(startOf({ request })), (e) => e.message.includes(input), input);
    refused({ document: 'docs/notes.md' }, 'notes.md');
    refused({ reviewers: ['claude 2'] }, 'claude 2');
    refused({ reviewers: ['a/b'] }, 'a/b');
    refused({ reviewers: ['author'] }, 'author');
    refused({ reviewers: ['again'] }, 'again');
    refused({ reviewers: ['response-codex'] }, 'response-codex');
    refused({ reviewers: ['codex', 'codex'] }, 'codex');
  });

  it('refuses a start with no reviewer', () => {
    assert.throws(() => planStart(startOf({ onPath: () => false })), (e) =>
      /no reviewer/.test(e.message) && DEFAULT_PROGRAMS.every((p) => e.message.includes(p)));
  });

  describe('the severity rule', () => {
    const continuing = (severityRule) => tr(loopOf({ severityRule }), stopped('paused'));
    const plan = (o) => planStart(startOf(o)).severityRule;

    it('is off with no config and no flag', () => {
      assert.equal(plan({}), false);
    });

    it('takes the config, and the flag over the config', () => {
      assert.equal(plan({ config: { severityRule: true } }), true);
      assert.equal(plan({ config: { severityRule: true }, request: { severityRule: false } }), false);
      assert.equal(plan({ request: { severityRule: true } }), true);
    });

    it('keeps the value of the loop on a restart, and lets a flag replace it', () => {
      assert.equal(plan({ trace: continuing(true), config: {} }), true);
      assert.equal(plan({ trace: continuing(false), config: { severityRule: true } }), false);
      assert.equal(plan({ trace: continuing(true), request: { severityRule: false } }), false);
    });

    it('takes the config again for a new loop', () => {
      const finished = tr(loopOf({ severityRule: false }), { event: 'loop.stopped', reason: 'no reviewer left', unanswered: [] });
      assert.equal(plan({ trace: finished, config: { severityRule: true } }), true);
    });
  });

  describe('the decision policy', () => {
    const continuing = (policy) => tr(loopOf({ policy }), stopped('paused'));
    const plan = (o) => planStart(startOf(o)).policy;

    it('is recommended with no config and no flag', () => {
      assert.equal(plan({}), 'recommended');
    });

    it('takes the config, and the flag over the config', () => {
      assert.equal(plan({ config: { policy: 'ask' } }), 'ask');
      assert.equal(plan({ config: { policy: 'recommended' }, request: { policy: 'ask' } }), 'ask');
      assert.equal(plan({ config: { policy: 'ask' }, request: { policy: 'recommended' } }), 'recommended');
    });

    it('keeps the value of the loop on a restart, and lets a flag replace it', () => {
      assert.equal(plan({ trace: continuing('ask'), config: {} }), 'ask');
      assert.equal(plan({ trace: continuing('recommended'), config: { policy: 'ask' } }), 'recommended');
      assert.equal(plan({ trace: continuing('ask'), request: { policy: 'recommended' } }), 'recommended');
    });
  });

  describe('on a restart', () => {
    const roster = [reviewer('codex', { lastRound: 2 }), reviewer('gemini')];
    const base = (...more) => tr(loopOf({ reviewers: roster }), ...more);
    const paused = [stopped('paused')];

    it('keeps the roster, last rounds and departures on a plain restart', () => {
      const plan = planStart(startOf({ trace: base(left('gemini', 1), ...paused) }));
      assert.deepEqual(plan.reviewers, [reviewer('codex', { lastRound: 2 })]);
      assert.equal(plan.newLoop, false);
    });

    it('refuses a departed reviewer named without rounds', () => {
      const trace = base(left('gemini', 1), ...paused);
      assert.throws(() => planStart(startOf({ trace, request: { reviewers: ['codex', 'gemini'] } })), /--rounds gemini=N/);
    });

    it('refuses a flag for a reviewer outside the roster', () => {
      const trace = base(...paused);
      assert.throws(() => planStart(startOf({ trace, request: { rounds: { byName: { codx: 2 } } } })), /codx/);
      assert.throws(() => planStart(startOf({ trace, request: { reviewers: ['codex'], model: { gemini: 'm' } } })), /gemini/);
    });

    it('counts new rounds from the joinable round', () => {
      const trace = base(roundStarted(3, ['codex', 'gemini']), ...paused);
      const request = { rounds: { byName: { codex: 2 } } };
      assert.equal(planStart(startOf({ trace, request })).reviewers[0].lastRound, 4);
      const afterAuthor = base(roundStarted(3, ['codex', 'gemini']), dispatched('author', 3, AUTHOR), ...paused);
      assert.equal(planStart(startOf({ trace: afterAuthor, request })).reviewers[0].lastRound, 5);
    });

    it('brings a reviewer that left back for its new rounds', () => {
      const trace = base(left('codex', 2), ...paused);
      const ledger = lg([2, 'author', 'feedback addressed', 'round-2-response-codex.md']);
      const plan = planStart(startOf({ trace, ledger, request: { rounds: { byName: { codex: 2 } } } }));
      const codex = plan.reviewers.find((r) => r.name === 'codex');
      assert.deepEqual([codex.firstRound, codex.lastRound], [3, 4]);
    });

    it("drops a reviewer a restart leaves out before the author's dispatch", () => {
      const trace = base(roundStarted(2, ['codex', 'gemini']), launched('codex', C1), launched('gemini', G1), ...paused);
      const plan = planStart(startOf({ trace, request: { reviewers: ['codex'] }, processLive: () => true }));
      assert.deepEqual(plan.roundStarted, { round: 2, reviewers: ['codex'] });
      assert.deepEqual(plan.drop, [{ agent: 'gemini', session: G1 }]);
      assert.deepEqual(plan.ended, []);
    });

    it("adds a reviewer at the next round after the author's dispatch", () => {
      const trace = base(roundStarted(2, ['codex', 'gemini']), launched('gemini', G1), dispatched('author', 2, AUTHOR), ...paused);
      const plan = planStart(startOf({ trace, request: { reviewers: ['codex', 'grok'] }, processLive: () => true }));
      assert.equal(plan.roundStarted, undefined);
      assert.deepEqual(plan.drop, []);
      assert.equal(plan.reviewers.find((r) => r.name === 'grok').lastRound, 5);
    });

    it('begins a new loop after no reviewer was left', () => {
      const trace = base(left('codex', 3), left('gemini', 3), stopped('no reviewer left'));
      const ledger = lg([3, 'codex', 'reviewed', 'round-3-codex.md'], [3, 'author', 'feedback addressed', 'round-3-response-codex.md']);
      const plan = planStart(startOf({ trace, ledger }));
      assert.equal(plan.newLoop, true);
      assert.equal(plan.continuesAt, 4);
      assert.deepEqual(plan.reviewers.map((r) => r.lastRound), [6, 6, 6, 6]);
    });

    it('continues a loop whose driver died', () => {
      assert.equal(planStart(startOf({ trace: base(roundStarted(1, ['codex', 'gemini'])) })).newLoop, false);
    });

    it('lists sessions that ended while paused', () => {
      const trace = base(launched('codex', C1), ...paused);
      assert.deepEqual(planStart(startOf({ trace })).ended, [{ agent: 'codex', session: C1 }]);
      const newLoop = base(launched('codex', C1), left('codex', 3), left('gemini', 3), stopped('no reviewer left'));
      assert.deepEqual(planStart(startOf({ trace: newLoop })).ended, []);
      assert.deepEqual(planStart(startOf({ trace, processLive: ({ pid }) => pid === 100 })).ended, []);
    });

    it('does not drop a session twice', () => {
      const dropped = { event: 'session.dropped', agent: 'gemini', session: G1 };
      const common = [roundStarted(2, ['codex', 'gemini']), launched('gemini', G1), dropped];
      const request = { reviewers: ['codex'] };
      assert.deepEqual(planStart(startOf({ trace: base(...common), request, processLive: () => true })).drop, []);
      assert.deepEqual(planStart(startOf({ trace: base(...common, exitedEv('gemini', G1)), request, processLive: () => true })).drop, []);
    });

    it("leaves a dropped session's exit to the driver", () => {
      const dropped = { event: 'session.dropped', agent: 'gemini', session: G1 };
      const trace = base(roundStarted(2, ['codex', 'gemini']), launched('gemini', G1), dropped, ...paused);
      const plan = planStart(startOf({ trace, request: { reviewers: ['codex'] } }));
      assert.deepEqual(plan.ended, []);
      const steps = nextSteps(viewOf({ loop: loopOf({ reviewers: roster }), trace, live: () => false }));
      assert.equal(steps.some((s) => s.kind === 'exited'), false);
    });

    it('drops a reviewer whose harness exited while paused', () => {
      const trace = base(roundStarted(2, ['codex', 'gemini']), launched('gemini', G1), ...paused);
      const plan = planStart(startOf({ trace, request: { reviewers: ['codex'] } }));
      assert.deepEqual(plan.drop, [{ agent: 'gemini', session: G1 }]);
      assert.deepEqual(plan.ended, []);
    });

    it('drops no reviewer that left', () => {
      const trace = base(left('gemini', 1), roundStarted(2, ['codex']), launched('gemini', G1), ...paused);
      assert.deepEqual(planStart(startOf({ trace, processLive: () => true })).drop, []);
    });

    it('lets a plain restart finish a loop with no reviewer left', () => {
      const trace = base(left('codex', 2), left('gemini', 2));
      const ledger = lg([2, 'author', 'feedback addressed', 'round-2-response-codex.md']);
      const plan = planStart(startOf({ trace, ledger }));
      assert.deepEqual(plan.reviewers, []);
      const steps = nextSteps(viewOf({ loop: loopOf({ reviewers: roster }), ledger, trace }));
      assert.deepEqual(steps.at(-1), { kind: 'stop', reason: 'no reviewer left', unanswered: [], openPoints: [] });
    });

    it("keeps the round after the author's dispatch", () => {
      const trace = base(roundStarted(2, ['codex', 'gemini']), dispatched('author', 2, AUTHOR), ...paused);
      const request = { reviewers: ['codex'], rounds: { byName: { codex: 2 } } };
      const plan = planStart(startOf({ trace, request, processLive: () => true }));
      assert.deepEqual(plan.drop, []);
      assert.equal(plan.roundStarted, undefined);
      const ledger = lg([2, 'codex', 'reviewed', 'a.md'], [2, 'gemini', 'reviewed', 'b.md'], [2, 'author', 'feedback addressed', 'c.md']);
      const steps = nextSteps(viewOf({ loop: loopOf({ reviewers: plan.reviewers }), ledger, trace }));
      assert.deepEqual(steps.filter((s) => s.kind === 'start-round'), [{ kind: 'start-round', round: 3, reviewers: ['codex'] }]);
    });

    it('lists ledger names the roster lacks', () => {
      const ledger = lg([1, 'grok', 'reviewed', 'round-1-grok.md'], [1, 'author', 'feedback addressed', 'x.md']);
      assert.deepEqual(planStart(startOf({ ledger, request: { reviewers: ['codex'] } })).unknownLedgerNames, ['grok']);
    });

    it("starts a round done by hand with the start's roster", () => {
      const ledger = lg([1, 'codex', 'reviewed', 'round-1-codex.md']);
      const plan = planStart(startOf({ ledger, request: { reviewers: ['codex'] } }));
      assert.deepEqual(plan.roundStarted, { round: 1, reviewers: ['codex'] });
      assert.equal(plan.reviewers[0].firstRound, 1);
    });
  });
});

describe('launchCommand', () => {
  const prompt = 'Use the feedback-give skill.';
  const run = (r) => launchCommand(r, prompt, 'S1');

  it("passes model and effort in each harness's form", () => {
    const withOpts = (name) => ({ ...reviewer(name), model: 'M', effort: 'E' });
    assert.deepEqual(run(withOpts('claude')).argv, ['claude', '--model', 'M', '--effort', 'E', prompt]);
    assert.deepEqual(run(withOpts('codex')).argv, ['codex', '-m', 'M', '-c', 'model_reasoning_effort="E"', prompt]);
    assert.deepEqual(run(withOpts('gemini')).argv, ['agy', '--model', 'M', '--effort', 'E', '-i', prompt]);
    const grok = run(withOpts('grok'));
    assert.deepEqual(grok.argv, ['grok', prompt]);
    assert.deepEqual(grok.env, {
      REVIEW_LOOP_SESSION: 'S1',
      GROK_CONFIG: '{"features":{"sidebar":false},"models":{"default":"M","default_reasoning_effort":"E"}}',
    });
    for (const name of ['claude', 'codex', 'gemini']) assert.equal(run(withOpts(name)).env.REVIEW_LOOP_SESSION, 'S1');
  });

  it('passes no model or effort when they are unset', () => {
    assert.deepEqual(run(reviewer('codex')), { argv: ['codex', prompt], env: { REVIEW_LOOP_SESSION: 'S1' } });
    assert.deepEqual(run(reviewer('grok')).env, { REVIEW_LOOP_SESSION: 'S1', GROK_CONFIG: '{"features":{"sidebar":false}}' });
  });

  it('keeps a prompt one argument', () => {
    const odd = 'a ' + BT + 'b' + BT + ' "c"';
    assert.deepEqual(launchCommand(reviewer('codex'), odd, 'S1').argv, ['codex', odd]);
  });
});

describe('withoutToolEnv', () => {
  it('prefixes env -u for each tool variable and keeps the argv', () => {
    const argv = withoutToolEnv(['codex', 'hi']);
    assert.equal(argv[0], 'env');
    assert.ok(argv.includes('CLAUDECODE') && argv.includes('CLAUDE_CODE_SESSION_ID'));
    assert.equal(argv.includes('CLAUDE_CONFIG_DIR'), false);
    assert.deepEqual(argv.slice(-3), ['--', 'codex', 'hi']);
    assert.equal(argv.filter((a) => a === '-u').length, TOOL_ENV.length);
  });
});

describe('dispatch sentences', () => {
  it('names the skill, round and name for a reviewer', () => {
    assert.equal(reviewerDispatch('codex', DOC, 2, 'codex'),
      'Use the feedback-give skill on ' + BT + DOC + BT + '. Round 2. Your reviewer name is ' + BT + 'codex' + BT + '.');
  });

  it('uses the slash form for agy', () => {
    assert.equal(reviewerDispatch('agy', DOC, 2, 'gemini'),
      '/feedback-give ' + BT + DOC + BT + ' Round 2. Your reviewer name is ' + BT + 'gemini' + BT + '.');
  });

  describe('decision policy', () => {
    it('adds the policy clause for recommended', () => {
      assert.equal(authorDispatch(DOC, ['round-2-codex.md'], 'recommended'),
        'Use the feedback-get skill on ' + BT + DOC + BT + '. Answer only these reviews: round-2-codex.md. Decision policy: recommended.');
    });

    it('names the ask policy', () => {
      assert.equal(authorDispatch(DOC, ['round-2-codex.md', 'round-2-gemini.md'], 'ask'),
        'Use the feedback-get skill on ' + BT + DOC + BT + '. Answer only these reviews: round-2-codex.md, round-2-gemini.md. Decision policy: ask.');
    });
  });
});

describe('nextSteps', () => {
  const both = (round) => ({
    rows: [[round, 'codex', 'reviewed', 'round-' + round + '-codex.md'], [round, 'gemini', 'reviewed', 'round-' + round + '-gemini.md']],
    done: [completed('codex', round, ['round-' + round + '-codex.md']), completed('gemini', round, ['round-' + round + '-gemini.md'])],
  });
  const addressed = (round) => [round, 'author', 'feedback addressed', ['round-' + round + '-response-codex.md', 'round-' + round + '-response-gemini.md']];
  const authorDone = (round) => completed('author', round, ['round-' + round + '-response-codex.md', 'round-' + round + '-response-gemini.md']);
  const round1 = both(1);
  const finished = (extra = {}) => viewOf({
    ledger: lg(...round1.rows, addressed(1)),
    trace: [loopOf(), roundStarted(1, ['codex', 'gemini']), ...tr(...round1.done, authorDone(1))],
    committed: null, ...extra,
  });
  const only = (steps, kind) => steps.filter((s) => s.kind === kind);

  it('starts round 1 with every reviewer', () => {
    assert.deepEqual(nextSteps(viewOf()), [{ kind: 'start-round', round: 1, reviewers: ['codex', 'gemini'] }]);
  });

  it('lets reviewers whose last round is done leave, then starts the next round', () => {
    const loop = loopOf({ reviewers: [reviewer('codex', { lastRound: 1 }), reviewer('gemini')] });
    assert.deepEqual(nextSteps(finished({ loop })), [
      { kind: 'leave', agent: 'codex', round: 1, reason: 'rounds', openSeverity: null },
      { kind: 'start-round', round: 2, reviewers: ['gemini'] },
    ]);
  });

  it('stops when no reviewer is left', () => {
    const loop = loopOf({ reviewers: [reviewer('codex', { lastRound: 1 }), reviewer('gemini', { lastRound: 1 })] });
    const files = new Set(['round-1-codex.md', 'round-1-response-codex.md', 'round-1-claude.md']);
    assert.deepEqual(nextSteps(finished({ loop, files })), [
      { kind: 'leave', agent: 'codex', round: 1, reason: 'rounds', openSeverity: null },
      { kind: 'leave', agent: 'gemini', round: 1, reason: 'rounds', openSeverity: null },
      { kind: 'stop', reason: 'no reviewer left', unanswered: ['round-1-claude.md'], openPoints: [] },
    ]);
  });

  it("keeps the author's turn open until its commit", () => {
    const trace = [loopOf(), roundStarted(1, ['codex', 'gemini']), ...tr(...round1.done)];
    const view = { ledger: lg(...round1.rows, addressed(1)), trace };
    assert.deepEqual(nextSteps(viewOf({ ...view, committed: [] })), [{ kind: 'wait', agent: 'author', round: 1, why: 'commit' }]);
    const steps = nextSteps(viewOf({ ...view, committed: lg(addressed(1)) }));
    assert.deepEqual(only(steps, 'complete'), [{
      kind: 'complete', agent: 'author', round: 1, files: ['round-1-response-codex.md', 'round-1-response-gemini.md'],
    }]);
    assert.equal(only(nextSteps(viewOf({ ...view, committed: null })), 'complete').length, 1);
  });

  it('completes no decision line and no pre-loop round', () => {
    const decided = [2, 'author', 'decided without the user', ['round-2-response-codex.md']];
    const loop = loopOf({ continuesAt: 2, reviewers: [reviewer('codex', { firstRound: 2 }), reviewer('gemini', { firstRound: 2 })] });
    const steps = nextSteps(viewOf({ loop, ledger: lg(...round1.rows, addressed(1), decided), trace: [loop, roundStarted(2, ['codex', 'gemini'])] }));
    assert.deepEqual(only(steps, 'complete'), []);
  });

  it('lets no reviewer leave on a round before its first', () => {
    const loop = loopOf({ continuesAt: 4, reviewers: [reviewer('codex', { firstRound: 4, lastRound: 6 })] });
    const ledger = lg([3, 'author', 'feedback addressed', 'round-3-response-x.md']);
    assert.deepEqual(nextSteps(viewOf({ loop, ledger, trace: [loop] })), [{ kind: 'start-round', round: 4, reviewers: ['codex'] }]);
  });

  describe('a reviewer of the round', () => {
    const codexLoop = loopOf({ reviewers: [reviewer('codex')] });
    const inRound = (events, o = {}) => viewOf({ loop: codexLoop, trace: [codexLoop, roundStarted(1, ['codex']), ...events], ...o });

    it('launches a reviewer with no live session', () => {
      assert.deepEqual(nextSteps(inRound([])), [{ kind: 'launch', agent: 'codex', round: 1 }]);
    });

    it('types into a live session with no open dispatch', () => {
      assert.deepEqual(nextSteps(inRound([launched('codex', C1)], { live: liveOf(C1) })), [{ kind: 'type', agent: 'codex', round: 1, session: C1 }]);
    });

    it('waits for an open dispatch in a live session', () => {
      const events = [launched('codex', C1), dispatched('codex', 1, C1)];
      assert.deepEqual(nextSteps(inRound(events, { live: liveOf(C1) })), [{ kind: 'wait', agent: 'codex', round: 1, why: 'turn' }]);
    });

    it("launches again when the dispatch's session ended before this driver", () => {
      const restarted = { ...codexLoop, newLoop: false };
      const trace = [codexLoop, roundStarted(1, ['codex']), launched('codex', C1), dispatched('codex', 1, C1), exitedEv('codex', C1), restarted];
      assert.deepEqual(nextSteps(viewOf({ loop: restarted, trace })), [{ kind: 'launch', agent: 'codex', round: 1 }]);
    });

    it('reports a session that is no longer live once', () => {
      const events = [launched('codex', C1), dispatched('codex', 1, C1)];
      assert.deepEqual(nextSteps(inRound(events)), [
        { kind: 'exited', agent: 'codex', session: C1 },
        { kind: 'wait', agent: 'codex', round: 1, why: 'exited' },
      ]);
      assert.deepEqual(nextSteps(inRound([...events, exitedEv('codex', C1)])), [{ kind: 'wait', agent: 'codex', round: 1, why: 'exited' }]);
    });

    it('reads a session that tmux never launched as ended', () => {
      assert.deepEqual(nextSteps(inRound([dispatched('codex', 1, C1)])), [
        { kind: 'exited', agent: 'codex', session: C1 },
        { kind: 'wait', agent: 'codex', round: 1, why: 'exited' },
      ]);
    });

    it('never types into a live session of an earlier loop', () => {
      const trace = [loopOf(), launched('codex', C1), codexLoop, roundStarted(1, ['codex'])];
      assert.deepEqual(nextSteps(viewOf({ loop: codexLoop, trace, live: liveOf(C1) })), [{ kind: 'launch', agent: 'codex', round: 1 }]);
    });

    it('waits for a review file whose reviewer still works', () => {
      const events = [launched('codex', C1), dispatched('codex', 1, C1)];
      const steps = nextSteps(inRound(events, { live: liveOf(C1), files: new Set(['round-1-codex.md']) }));
      assert.deepEqual(steps, [{ kind: 'wait', agent: 'codex', round: 1, why: 'turn', present: ['round-1-codex.md'] }]);
    });

    it('blocks on a review file whose session ended', () => {
      const events = [launched('codex', C1), dispatched('codex', 1, C1), exitedEv('codex', C1)];
      const steps = nextSteps(inRound(events, { files: new Set(['round-1-codex.md']), live: liveOf(AUTHOR) }));
      assert.equal(steps.length, 1);
      assert.equal(steps[0].kind, 'blocked');
      assert.deepEqual([steps[0].round, steps[0].present, steps[0].missing], [1, ['round-1-codex.md'], []]);
      assert.match(steps[0].why, /round-1-codex\.md/);
    });

    it('uses the latest round.started of the round', () => {
      const view = viewOf({ trace: [loopOf(), roundStarted(1, ['codex', 'gemini']), roundStarted(1, ['codex'])] });
      assert.deepEqual(nextSteps(view), [{ kind: 'launch', agent: 'codex', round: 1 }]);
    });
  });

  describe("the author's turn", () => {
    const lines = lg(...round1.rows);
    const base = [loopOf(), roundStarted(1, ['codex', 'gemini']), ...tr(...round1.done)];
    const author = (o = {}) => viewOf({ ledger: lines, trace: base, live: liveOf(AUTHOR), ...o });

    it("dispatches the author with the round's review files only", () => {
      const ledger = lg(...round1.rows, [1, 'grok', 'reviewed', 'round-1-grok.md']);
      const steps = nextSteps(author({ ledger, files: new Set(['round-1-grok.md']) }));
      assert.deepEqual(only(steps, 'dispatch-author'), [{ kind: 'dispatch-author', round: 1, files: ['round-1-codex.md', 'round-1-gemini.md'] }]);
    });

    it('blocks on a late file of a dropped reviewer', () => {
      const steps = nextSteps(author({ files: new Set(['round-1-grok.md']) }));
      assert.deepEqual(only(steps, 'dispatch-author'), []);
      assert.deepEqual(only(steps, 'blocked').map((s) => s.present), [['round-1-grok.md']]);
    });

    it('blocks on a review file no reviewer of the round owns', () => {
      const steps = nextSteps(author({ files: new Set(['round-1-claude-2.md']) }));
      assert.deepEqual(only(steps, 'blocked').map((s) => s.present), [['round-1-claude-2.md']]);
      assert.deepEqual(only(steps, 'dispatch-author'), []);
    });

    it('blocks on an author answer that stopped part-way', () => {
      const steps = nextSteps(author({ files: new Set(['round-1-response-codex.md']) }));
      assert.equal(only(steps, 'dispatch-author').length, 0);
      const [blocked] = only(steps, 'blocked');
      assert.deepEqual([blocked.present, blocked.missing], [['round-1-response-codex.md'], ['round-1-response-gemini.md']]);
    });

    it("waits for the author's open dispatch", () => {
      const trace = [...base, dispatched('author', 1, AUTHOR)];
      assert.deepEqual(nextSteps(author({ trace })), [{ kind: 'wait', agent: 'author', round: 1, why: 'turn' }]);
      const withFile = nextSteps(author({ trace, files: new Set(['round-1-response-codex.md']) }));
      assert.deepEqual(withFile, [{
        kind: 'wait', agent: 'author', round: 1, why: 'turn',
        present: ['round-1-response-codex.md'], missing: ['round-1-response-gemini.md'],
      }]);
    });

    it('waits for an exited author', () => {
      for (const files of [new Set(), new Set(['round-1-response-codex.md'])]) {
        const present = [...files];
        const missing = ['round-1-response-codex.md', 'round-1-response-gemini.md'].filter((file) => !files.has(file));
        const waiting = { kind: 'wait', agent: 'author', round: 1, why: 'exited', present, missing };
        const steps = nextSteps(author({ live: () => false, files }));
        assert.deepEqual(steps, [{ kind: 'exited', agent: 'author', session: AUTHOR }, waiting]);
        const again = nextSteps(author({ live: () => false, files, trace: [...base, exitedEv('author', AUTHOR)] }));
        assert.deepEqual(again, [waiting]);
      }
    });
  });

  describe('turn.completed', () => {
    it('completes a ledger line once', () => {
      const ledger = lg(...round1.rows);
      const trace = [loopOf(), roundStarted(1, ['codex', 'gemini'])];
      assert.deepEqual(only(nextSteps(viewOf({ ledger, trace })), 'complete'), [
        { kind: 'complete', agent: 'codex', round: 1, files: ['round-1-codex.md'] },
        { kind: 'complete', agent: 'gemini', round: 1, files: ['round-1-gemini.md'] },
      ]);
      const some = [...trace, ...tr(completed('codex', 1, ['round-1-codex.md']))];
      assert.deepEqual(only(nextSteps(viewOf({ ledger, trace: some })), 'complete').map((s) => s.agent), ['gemini']);
    });
  });

  describe('severity rule', () => {
    const rows = (...rounds) => rounds.flatMap((round) => both(round).rows);
    const answered = (round) => addressed(round);
    // Round 2 is addressed and committed.
    const atRound2 = ({ levels = {}, rule = true, lastRound = 3 } = {}) => {
      const loop = loopOf({ severityRule: rule, reviewers: [reviewer('codex', { lastRound }), reviewer('gemini', { lastRound })] });
      return viewOf({
        loop, ledger: lg(...rows(1, 2), answered(1), answered(2)),
        trace: [loop, roundStarted(2, ['codex', 'gemini'])], severity: severities(levels),
      });
    };

    it('lets a reviewer at low or none leave', () => {
      const steps = nextSteps(atRound2({ levels: { 'codex:2': 'low', 'gemini:2': 'none' } }));
      assert.deepEqual(only(steps, 'leave'), [
        { kind: 'leave', agent: 'codex', round: 2, reason: 'severity', openSeverity: 'low' },
        { kind: 'leave', agent: 'gemini', round: 2, reason: 'severity', openSeverity: 'none' },
      ]);
      assert.deepEqual(only(steps, 'start-round'), []);
    });

    it('keeps a reviewer at medium or unknown', () => {
      const steps = nextSteps(atRound2({ levels: { 'codex:2': 'medium' } }));
      assert.deepEqual(only(steps, 'leave'), []);
      assert.deepEqual(only(steps, 'start-round'), [{ kind: 'start-round', round: 3, reviewers: ['codex', 'gemini'] }]);
    });

    it('lets one reviewer leave and keeps the other', () => {
      const steps = nextSteps(atRound2({ levels: { 'codex:2': 'low', 'gemini:2': 'high' } }));
      assert.deepEqual(only(steps, 'leave').map((s) => s.agent), ['codex']);
      assert.deepEqual(only(steps, 'start-round'), [{ kind: 'start-round', round: 3, reviewers: ['gemini'] }]);
    });

    it('gives the rounds reason in the last round, whatever the level', () => {
      for (const level of ['low', 'high']) {
        const steps = nextSteps(atRound2({ levels: { 'codex:2': level }, lastRound: 2 }));
        assert.deepEqual(only(steps, 'leave').map((s) => [s.agent, s.reason, s.openSeverity]), [['codex', 'rounds', level], ['gemini', 'rounds', null]]);
      }
    });

    it('ignores severity without the rule', () => {
      const steps = nextSteps(atRound2({ levels: { 'codex:2': 'low', 'gemini:2': 'none' }, rule: false }));
      assert.deepEqual(only(steps, 'leave'), []);
      assert.deepEqual(only(steps, 'start-round'), [{ kind: 'start-round', round: 3, reviewers: ['codex', 'gemini'] }]);
    });

    it('ignores a review from before the first round of a reviewer', () => {
      const levels = { 'codex:3': 'low', 'gemini:3': 'low' };
      const fresh = loopOf({ severityRule: true, continuesAt: 4, reviewers: [reviewer('codex', { firstRound: 4, lastRound: 6 }), reviewer('gemini', { firstRound: 4, lastRound: 6 })] });
      const ledger = lg(...rows(3), answered(3));
      const steps = nextSteps(viewOf({ loop: fresh, ledger, trace: [loopOf(), roundStarted(3, ['codex', 'gemini']), fresh], severity: severities(levels) }));
      assert.deepEqual(steps, [{ kind: 'start-round', round: 4, reviewers: ['codex', 'gemini'] }]);

      const broughtBack = loopOf({
        severityRule: true, newLoop: false, continuesAt: 4,
        reviewers: [reviewer('gemini', { lastRound: 6 }), reviewer('codex', { firstRound: 4, lastRound: 5 })],
      });
      const trace = [loopOf({ severityRule: true }), roundStarted(3, ['codex', 'gemini']), ...tr(left('codex', 3)), broughtBack];
      const again = nextSteps(viewOf({ loop: broughtBack, ledger, trace, severity: severities({ 'codex:3': 'low' }) }));
      assert.deepEqual(only(again, 'leave'), []);
      assert.deepEqual(only(again, 'start-round'), [{ kind: 'start-round', round: 4, reviewers: ['gemini', 'codex'] }]);
    });

    describe('the stop report', () => {
      const lastRoundOne = (levels, names = ['codex', 'gemini', 'grok', 'claude']) => {
        const loop = loopOf({ severityRule: true, reviewers: names.map((name) => reviewer(name, { lastRound: 1 })) });
        const reviewed = names.map((name) => [1, name, 'reviewed', 'round-1-' + name + '.md']);
        return viewOf({
          loop, ledger: lg(...reviewed, [1, 'author', 'feedback addressed', ['round-1-response-codex.md']]),
          trace: [loop, roundStarted(1, names)], severity: severities(levels),
        });
      };

      it('names the reviewers with open points above low', () => {
        const levels = { 'codex:1': 'high', 'gemini:1': 'low', 'grok:1': 'medium' };
        const stop = only(nextSteps(lastRoundOne(levels)), 'stop');
        assert.deepEqual(stop.map((s) => s.openPoints), [['codex', 'grok']]);
      });

      it('names a reviewer that left earlier in the loop', () => {
        const first = loopOf({ severityRule: true, reviewers: [reviewer('codex'), reviewer('gemini')] });
        const restart = loopOf({ severityRule: true, newLoop: false, continuesAt: 2, reviewers: [reviewer('gemini', { lastRound: 5 })] });
        const ledger = lg(...rows(1), [2, 'gemini', 'reviewed', 'round-2-gemini.md'], [3, 'gemini', 'reviewed', 'round-3-gemini.md'],
          answered(1), [2, 'author', 'feedback addressed', ['x.md']], [3, 'author', 'feedback addressed', ['x.md']]);
        const steps = nextSteps(viewOf({
          loop: restart, ledger, severity: severities({ 'codex:1': 'high', 'gemini:1': 'high', 'gemini:3': 'low' }),
          trace: [first, roundStarted(1, ['codex', 'gemini']), ...tr(left('codex', 1)), restart, roundStarted(3, ['gemini'])],
        }));
        assert.deepEqual(only(steps, 'leave').map((s) => [s.agent, s.reason]), [['gemini', 'severity']]);
        assert.deepEqual(only(steps, 'stop').map((s) => s.openPoints), [['codex']]);
      });

      it('leaves out a reviewer of an earlier loop', () => {
        const levels = { 'codex:1': 'high', 'gemini:2': 'low' };
        const earlier = loopOf({ reviewers: [reviewer('codex')] });
        const loop = loopOf({ severityRule: true, continuesAt: 2, reviewers: [reviewer('gemini', { firstRound: 2, lastRound: 2 })] });
        const ledger = lg([1, 'codex', 'reviewed', 'round-1-codex.md'], [2, 'gemini', 'reviewed', 'round-2-gemini.md'], answered(1), [2, 'author', 'feedback addressed', ['x.md']]);
        const steps = nextSteps(viewOf({ loop, ledger, trace: [earlier, roundStarted(1, ['codex']), loop, roundStarted(2, ['gemini'])], severity: severities(levels) }));
        assert.deepEqual(only(steps, 'stop').map((s) => s.openPoints), [[]]);
      });
    });
  });
});

describe('usageOf', () => {
  const tokens = (newInput, cachedInput, output) => ({ newInput, cachedInput, output });
  const sent = (round) => ({ ...dispatched('codex', round, C1), text: 'round ' + round });
  const usage = (round, totals) => ({ event: 'usage', agent: 'codex', round, totals });
  // held maps each conversation to the rounds whose dispatch it took, totals to its running total.
  const codexUsage = ({ trace, round, held, totals }) => usageOf({
    trace: tr(...trace), agent: 'codex', round,
    conversationsWith: (harness, texts) => Object.keys(held).filter((id) => held[id].some((r) => texts.includes('round ' + r))),
    totalOf: (harness, id) => totals[id],
  });

  it("is a conversation's running total in its first round", () => {
    const first = codexUsage({ trace: [sent(1)], round: 1, held: { a: [1] }, totals: { a: tokens(10, 200, 3) } });
    assert.deepEqual(first, { tokens: tokens(10, 200, 3), totals: { a: tokens(10, 200, 3) } });
  });

  it('takes off the total logged for the round before', () => {
    const second = codexUsage({
      trace: [sent(1), usage(1, { a: tokens(10, 200, 3) }), sent(2)], round: 2, held: { a: [1, 2] }, totals: { a: tokens(15, 260, 4) },
    });
    assert.deepEqual(second, { tokens: tokens(5, 60, 1), totals: { a: tokens(15, 260, 4) } });
  });

  it('counts both conversations of a reviewer restarted within a round', () => {
    const { tokens: both } = codexUsage({
      trace: [sent(1), sent(1)], round: 1, held: { a: [1], b: [1] }, totals: { a: tokens(10, 200, 3), b: tokens(1, 20, 1) },
    });
    assert.deepEqual(both, tokens(11, 220, 4));
  });

  it('counts a conversation that is new in a later round from zero', () => {
    const { tokens: second } = codexUsage({
      trace: [sent(1), usage(1, { a: tokens(10, 200, 3) }), sent(2)], round: 2, held: { a: [1], b: [2] },
      totals: { a: tokens(10, 200, 3), b: tokens(7, 70, 2) },
    });
    assert.deepEqual(second, tokens(7, 70, 2));
  });

  it('is unknown when no conversation took the dispatch', () => {
    assert.deepEqual(codexUsage({ trace: [sent(1)], round: 1, held: {}, totals: {} }), { tokens: null, totals: {} });
  });

  it('is unknown in the round after an unknown one, and known again in the next', () => {
    const held = { a: [1, 2, 3] };
    const afterUnknown = codexUsage({ trace: [sent(1), usage(1, {}), sent(2)], round: 2, held, totals: { a: tokens(15, 260, 4) } });
    assert.deepEqual(afterUnknown, { tokens: null, totals: { a: tokens(15, 260, 4) } });
    const { tokens: third } = codexUsage({
      trace: [sent(1), usage(1, {}), sent(2), usage(2, afterUnknown.totals), sent(3)], round: 3, held, totals: { a: tokens(16, 300, 6) },
    });
    assert.deepEqual(third, tokens(1, 40, 2));
  });

  it('is unknown when the round before has no usage event', () => {
    const { tokens: third } = codexUsage({
      trace: [sent(1), usage(1, { a: tokens(10, 200, 3) }), sent(2), sent(3)], round: 3, held: { a: [1, 2, 3] }, totals: { a: tokens(16, 300, 6) },
    });
    assert.equal(third, null);
  });
});

describe('procStat', () => {
  it('reads the ids after the last parenthesis', () => {
    const line = '4242 (my ) (cmd) S 1 4242 4200 34816 4242 4194304 100 0 0 0 1 2 0 0 20 0 1 0 9876543 1000 100 18446744073709551615';
    assert.deepEqual(procStat(line), { state: 'S', ppid: 1, pgrp: 4242, tpgid: 4242, start: '9876543' });
  });
});

describe('inputBox', () => {
  const dir = fileURLToPath(new URL('./captures/', import.meta.url));
  const verdicts = () => {
    const out = {};
    for (const line of readFileSync(dir + 'expected.txt', 'utf8').split('\n')) {
      const m = line.match(/^(\S+\.ansi\.txt)\s+(NOT EMPTY|EMPTY|NO INPUT LINE|ONE-LINE BOX)\b/);
      if (m) out[m[1]] = m[2];
    }
    return out;
  };
  const harnessOfFile = (name) => {
    const m = name.match(/(?:^|-)l?(planner|codex|grok|agy)(?=-|\.)/);
    return m[1] === 'planner' ? 'claude' : m[1];
  };
  const mapped = { 'EMPTY': { found: true, empty: true }, 'NOT EMPTY': { found: true, empty: false } };

  it('lists a verdict for every capture', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.ansi.txt')).sort();
    assert.deepEqual(Object.keys(verdicts()).sort(), files);
    assert.equal(files.length, 65);
  });

  it('gives each capture the verdict expected.txt lists', async (t) => {
    for (const [file, verdict] of Object.entries(verdicts())) {
      await t.test(file, () => {
        const got = inputBox(harnessOfFile(file), readFileSync(dir + file, 'utf8'));
        if (verdict === 'NO INPUT LINE') return assert.equal(got.found, false);
        if (verdict === 'ONE-LINE BOX') return assert.equal(got.oneLine, true);
        assert.deepEqual(got, mapped[verdict]);
      });
    }
  });

  it('reads a typed pipe in a Claude Code box as a draft', () => {
    const ansi = readFileSync(dir + 'draft-pipe-planner.ansi.txt', 'utf8');
    assert.deepEqual(inputBox('claude', ansi), { found: true, empty: false });
  });
});

describe('isQuiet', () => {
  const BOX = { found: true, empty: true };
  const NO_BOX = { found: false, empty: false };
  const quiet = (harness, box, stillSeconds, noBoxSeconds = 0) => isQuiet({ harness, box, stillSeconds, noBoxSeconds });

  it('is quiet after 60 s of a still screen', () => {
    for (const harness of ['claude', 'codex', 'agy', 'grok']) {
      assert.equal(quiet(harness, BOX, 60), true, harness);
      assert.equal(quiet(harness, BOX, 59), false, harness);
    }
  });

  it('is quiet when Claude Code shows no input line', () => {
    assert.equal(quiet('claude', NO_BOX, 0, 3), true);
  });

  it('is quiet when Grok Build shows neither box', () => {
    assert.equal(quiet('grok', NO_BOX, 0, 3), true);
    assert.equal(quiet('grok', { ...NO_BOX, oneLine: true }, 0, 3), false);
  });

  it('is not quiet for Codex or agy with no input line on a changing screen', () => {
    assert.equal(quiet('codex', NO_BOX, 0, 600), false);
    assert.equal(quiet('agy', NO_BOX, 0, 600), false);
  });

  it('waits out the first frames', () => {
    assert.equal(quiet('claude', NO_BOX, 0, 2), false);
    assert.equal(quiet('claude', NO_BOX, 0, 3), true);
  });
});
