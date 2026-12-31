// review-loop driver: every decision of the loop as a function of text, file names and injected process checks.
// The pure decisions come first. Below them, the runtime reads /proc, runs tmux and git, and writes the trace.
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { accessSync, appendFileSync, constants, existsSync, globSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, truncateSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { PassThrough } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const DEFAULT_CONFIG = JSON.parse(readFileSync(new URL('../config.default.json', import.meta.url), 'utf8'));
const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const RESERVED_NAMES = ['author', 'again'];
const PROMPT_PLACEHOLDER = '{prompt}';

// Variables that Claude Code's tool adds to its environment and that a fresh tmux pane does not hold.
// ponytail: an exact list; a variable a later Claude Code adds leaks until the list grows.
export const TOOL_ENV = [
  'AI_AGENT', 'CLAUDECODE', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_PERSONS_COREDUMP_FILTER', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS', 'CLAUDE_EFFORT', 'CLAUDE_PID', 'CLAUDE_PLUGIN_DATA',
  'CODEX_COMPANION_SESSION_ID', 'CODEX_COMPANION_TRANSCRIPT_PATH', 'COREPACK_ENABLE_AUTO_PIN',
  'DISABLE_FEEDBACK_COMMAND', 'GIT_EDITOR', 'NoDefaultCurrentDirectoryInExePath', 'OLDPWD',
];

export const withoutToolEnv = (argv) => ['env', ...TOOL_ENV.flatMap((name) => ['-u', name]), '--', ...argv];

// Ledger and trace

const LEDGER_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

export function parseLedger(text) {
  const lines = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r/g, '').trim();
    if (!line.startsWith('- ')) continue;
    const fields = line.slice(2).split(' · ');
    const round = /^round (\d+)$/.exec(fields[1] ?? '');
    if (fields.length < 5 || !LEDGER_TIME.test(fields[0]) || !round) continue;
    lines.push({
      round: Number(round[1]),
      who: fields[2],
      kind: fields[3],
      files: fields.at(-1).split(', '),
      line,
    });
  }
  return lines;
}

const lastNonBlankLine = (text) => text.split('\n').map((line) => line.trimEnd()).findLast((line) => line !== '') ?? '';

// Only the last nonblank line counts: a scan of the whole text would read a quoted line in the body, or an earlier line above an
// invalid closing line, as the level of the review.
export function openSeverity(text) {
  return lastNonBlankLine(text).trim().match(/^Open severity: (critical|high|medium|low|none)$/)?.[1] ?? null;
}

const parseObject = (line) => {
  try {
    const value = JSON.parse(line);
    return value !== null && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
};

export function parseTrace(text) {
  const lines = text.split('\n');
  const lastLine = lines.findLastIndex((line) => line.trim() !== '');
  const events = [];
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    const event = parseObject(line);
    if (event) events.push(event);
    else if (index !== lastLine) throw new Error('trace.jsonl line ' + (index + 1) + ' is not JSON');
  });
  return events;
}

const minutesSeconds = (seconds) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

const loopSummaryOf = (started) => {
  const reviewers = started.reviewers.map((r) => r.name + ' to round ' + r.lastRound + (r.model ? ', model ' + r.model : '') + (r.effort ? ', effort ' + r.effort : ''));
  return 'continues at round ' + started.continuesAt + '; ' + (reviewers.join('; ') || 'no reviewer') + (started.severityRule ? '; severity rule on' : '') + '; decision policy ' + started.policy;
};

const inThousandsOrMillions = (count) => (count < 1e6 ? Math.round(count / 1e3) + 'k' : (count / 1e6).toFixed(1) + 'M');
const tokensInWords = ({ newInput, cachedInput, output }) =>
  inThousandsOrMillions(newInput) + ' new input, ' + inThousandsOrMillions(cachedInput) + ' cached input, ' + inThousandsOrMillions(output) + ' output';

// A trace event as a sentence of trace.log. A duration runs from one of the earlier events.
function eventInWords(e, earlier) {
  const since = (start) => minutesSeconds(Math.floor((Date.parse(e.t) - Date.parse(start.t)) / 1000));
  switch (e.event) {
    case 'loop.started': {
      return 'loop ' + (e.newLoop ? 'started' : 'resumed') + ' on ' + basename(e.document) + ' in tmux session ' + e.driver.session + '; ' + loopSummaryOf(e);
    }
    case 'session.launched':
      return 'launched ' + e.agent + ', session ' + e.session + ', pid ' + e.pid;
    case 'round.started':
      return 'round ' + e.round + ' started: ' + e.reviewers.join(', ');
    case 'dispatch':
      return 'sent round ' + e.round + ' to ' + e.agent + (e.again ? ' again' : '');
    case 'turn.completed': {
      const sent = earlier.findLast((d) => d.event === 'dispatch' && !d.again && d.agent === e.agent && d.round === e.round);
      return e.agent + ' finished round ' + e.round + (sent ? ' in ' + since(sent) : '') + ': ' + e.files.join(', ');
    }
    case 'usage':
      return e.agent + ' used in round ' + e.round + ': ' + (e.tokens ? tokensInWords(e.tokens) : 'unknown');
    case 'quiet':
      return e.agent + ' is quiet, its screen still for ' + e.seconds + ' s: it may need you';
    case 'sent':
      return 'you sent ' + (e.key ? 'the key ' + e.key : JSON.stringify(e.text)) + ' to ' + e.agent;
    case 'reviewer.left':
      return e.agent + ' left after round ' + e.round + (e.reason === 'rounds' ? ': its rounds are done' : ': open severity ' + e.openSeverity);
    case 'session.exited':
      return (e.byDriver ? 'the driver ended ' + e.agent : e.agent + ' exited') + ', session ' + e.session;
    case 'session.dropped':
      return 'dropped ' + e.agent + ' from the loop, session ' + e.session;
    case 'loop.stopped': {
      const started = earlier.findLast((s) => s.event === 'loop.started');
      const openPoints = e.openPoints.length > 0 ? '; open points above low: ' + e.openPoints.join(', ') : '';
      const unanswered = e.unanswered.length > 0 ? '; reviews without a response: ' + e.unanswered.join(', ') : '';
      return 'loop stopped after ' + since(started) + ': ' + e.reason + openPoints + unanswered;
    }
  }
}

// Start options

const readTextOrNull = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

// Tables are plain objects and their keys come from user input, so a name such as "constructor" must not find an inherited value.
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = (value) => typeof value === 'string';
const holdsOnePrompt = (value) =>
  Array.isArray(value) && value.every(isString) && value.filter((item) => item === PROMPT_PLACEHOLDER).length === 1;
const REVIEWER_KEYS = {
  command: [holdsOnePrompt, 'an array of strings with exactly one "' + PROMPT_PLACEHOLDER + '"'],
  model: [isString, 'a string'],
  effort: [isString, 'a string'],
  rounds: [(value) => Number.isInteger(value) && value >= 1, 'an integer of at least 1'],
};

const CONFIG_KEYS = ['rounds', 'reviewers', 'severityRule', 'policy'];
const POLICIES = ['ask', 'recommended'];

// The default config with the user's file merged in: the options of a new loop whose request gives none.
// A default reviewer whose program is missing is left out, unless the user's file names it.
export function loadConfig(path, onPath, read = readTextOrNull) {
  const text = read(path) ?? '{}';
  const refuse = (key, problem) => {
    throw new Error(path + ': ' + key + ' ' + problem);
  };
  let config;
  try {
    config = JSON.parse(text);
  } catch (error) {
    throw new Error(path + ' is not valid JSON: ' + error.message);
  }
  if (!isObject(config)) refuse('the file', 'must hold a JSON object');
  for (const key of Object.keys(config)) if (!CONFIG_KEYS.includes(key)) refuse(key, 'is an unknown key');
  const [isRounds, roundsProblem] = REVIEWER_KEYS.rounds;
  if (config.rounds !== undefined && !isRounds(config.rounds)) refuse('rounds', 'must be ' + roundsProblem);
  if (config.severityRule !== undefined && typeof config.severityRule !== 'boolean') refuse('severityRule', 'must be true or false');
  if (config.policy !== undefined && !POLICIES.includes(config.policy)) refuse('policy', 'must be ' + POLICIES.join(' or '));
  if (config.reviewers !== undefined && !isObject(config.reviewers)) refuse('reviewers', 'must be an object');
  const changes = config.reviewers ?? {};
  const reviewers = Object.fromEntries(
    Object.entries(DEFAULT_CONFIG.reviewers).filter(([name, { command }]) => Object.hasOwn(changes, name) || onPath(command[0])),
  );
  for (const [name, reviewer] of Object.entries(changes)) {
    if (reviewer === null) {
      delete reviewers[name];
      continue;
    }
    const at = 'reviewers.' + name;
    if (!isObject(reviewer)) refuse(at, 'must be an object, or null to take the reviewer out');
    for (const [key, value] of Object.entries(reviewer)) {
      const rule = own(REVIEWER_KEYS, key);
      if (!rule) refuse(at + '.' + key, 'is an unknown key');
      if (!rule[0](value)) refuse(at + '.' + key, 'must be ' + rule[1]);
    }
    reviewers[name] = { ...own(reviewers, name), ...reviewer };
  }
  return { ...DEFAULT_CONFIG, ...config, reviewers };
}

const KNOWN_FLAGS = ['--reviewers', '--rounds', '--model', '--effort', '--policy'];

const splitPair = (flag, value) => {
  const at = value.indexOf('=');
  if (at < 1 || at === value.length - 1) throw new Error(flag + ' takes name=value, not "' + value + '"');
  return [value.slice(0, at), value.slice(at + 1)];
};

const parseRounds = (value) => {
  if (!/^[1-9]\d*$/.test(value)) throw new Error('--rounds takes an integer of at least 1, not "' + value + '"');
  return Number(value);
};

export function parseStartArgs(argv) {
  const request = { rounds: { byName: {} }, model: {}, effort: {} };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--severity-rule' || arg === '--no-severity-rule') {
      request.severityRule = arg === '--severity-rule';
      continue;
    }
    if (!arg.startsWith('--')) {
      if (request.document !== undefined) throw new Error('unexpected argument "' + arg + '": a start takes one document');
      request.document = arg;
      continue;
    }
    if (!KNOWN_FLAGS.includes(arg)) throw new Error('unknown flag ' + arg);
    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(arg + ' needs a value');
    if (arg === '--reviewers') {
      request.reviewers = value.split(',').map((name) => name.trim());
    } else if (arg === '--policy') {
      if (!POLICIES.includes(value)) throw new Error('--policy takes ' + POLICIES.join(' or ') + ', not "' + value + '"');
      request.policy = value;
    } else if (arg === '--rounds') {
      if (/^\d+$/.test(value)) {
        request.rounds.all = parseRounds(value);
      } else {
        const [name, rounds] = splitPair(arg, value);
        request.rounds.byName[name] = parseRounds(rounds);
      }
    } else {
      const [name, setting] = splitPair(arg, value);
      request[arg.slice(2)][name] = setting;
    }
  }
  if (request.document === undefined) throw new Error('a start needs the document to review');
  return request;
}

const HARNESS_BY_PROGRAM = { claude: 'claude', codex: 'codex', agy: 'agy', grok: 'grok', agent: 'grok', 'cursor-agent': 'grok' };

export const harnessOf = (program) => own(HARNESS_BY_PROGRAM, basename(program)) ?? null;

const REVIEW_DIRS = { 'brainstorm.md': 'review-brainstorm', 'spec.md': 'review-spec', '00.plan.md': 'review-plan' };
const PLAN_TASK_FILE = /^\d\d\..+\.md$/;
const FIRST_PLAN_TASK_FILE = /^01\..+\.md$/;
const REPORT = /^\d{4}-\d{2}-\d{2}-(?:senior-review|[a-z]+-hunter-audit)-.+\.md$/;

export function reviewDirOf(document, siblings) {
  const file = basename(document);
  let dir = own(REVIEW_DIRS, file);
  if (!dir && PLAN_TASK_FILE.test(file) && siblings.has('00.plan.md')) {
    throw new Error(file + ' is a task file of a plan with an index: review 00.plan.md, since feedback-give reviews the whole plan from its index');
  }
  if (!dir && FIRST_PLAN_TASK_FILE.test(file)) dir = 'review-plan';
  if (!dir && REPORT.test(file)) dir = 'review-' + file.replace(/\.md$/, '');
  if (!dir) throw new Error(file + ' is not a document the feedback skills review: use brainstorm.md, spec.md, 00.plan.md, a senior-review report or a hunter audit');
  return join(dirname(document), dir);
}

const checkReviewerNames = (names) => {
  const seen = new Set();
  for (const name of names) {
    if (!NAME_PATTERN.test(name)) throw new Error('reviewer name "' + name + '" is not valid: use lowercase letters, digits and -, starting with a letter');
    if (RESERVED_NAMES.includes(name)) throw new Error('reviewer name "' + name + '" is reserved');
    if (name.startsWith('response-')) throw new Error('reviewer name "' + name + '" is reserved: response- starts the file names of the author\'s answers');
    if (seen.has(name)) throw new Error('reviewer "' + name + '" is named twice');
    seen.add(name);
  }
};

const lastOf = (events, event) => events.findLast((e) => e.event === event);
const sameMembers = (a, b) => a.length === b.length && a.every((item) => b.includes(item));

// The latest round of the ledger or of a round.started, and whether a restart can still change who is in it.
function roundOf(ledger, trace) {
  const round = Math.max(0, ...ledger.map((l) => l.round), ...trace.filter((e) => e.event === 'round.started').map((e) => e.round));
  const addressed = ledger.some((l) => l.round === round && l.kind === 'feedback addressed');
  const authorDispatched = trace.some((e) => e.event === 'dispatch' && e.agent === 'author' && e.round === round);
  const started = trace.findLast((e) => e.event === 'round.started' && e.round === round);
  return { round, joinable: round > 0 && !addressed && !authorDispatched, started };
}

const loopFinished = (trace) => {
  const startedAt = trace.findLastIndex((e) => e.event === 'loop.started');
  const stopped = lastOf(trace, 'loop.stopped');
  return startedAt >= 0 && stopped !== undefined && trace.lastIndexOf(stopped) > startedAt && stopped.reason === 'no reviewer left';
};

const lastNewLoopIndex = (trace) => Math.max(0, trace.findLastIndex((e) => e.event === 'loop.started' && e.newLoop));

// The trace since the latest new loop, and the round that loop began at.
const loopTraceOf = (loop, trace) => {
  const loopTrace = trace.slice(lastNewLoopIndex(trace));
  return { loopTrace, firstRoundOfLoop: (loopTrace[0]?.event === 'loop.started' ? loopTrace[0] : loop).continuesAt };
};

const leftSinceLatestLoop = (trace) =>
  new Set(trace.slice(trace.findLastIndex((e) => e.event === 'loop.started') + 1).filter((e) => e.event === 'reviewer.left').map((e) => e.agent));

export function planStart({ request, config, trace, ledger, siblings, onPath, processLive }) {
  const reviewDir = reviewDirOf(request.document, siblings);

  const latestIndex = trace.findLastIndex((e) => e.event === 'loop.started');
  const finished = loopFinished(trace);
  const continuing = latestIndex >= 0 && !finished;
  const loopTrace = continuing ? trace.slice(lastNewLoopIndex(trace)) : [];

  const departed = new Set();
  for (const e of loopTrace) {
    if (e.event === 'loop.started') e.reviewers.forEach((r) => departed.delete(r.name));
    if (e.event === 'reviewer.left') departed.add(e.agent);
  }
  const active = continuing ? trace[latestIndex].reviewers.filter((r) => !departed.has(r.name)) : [];
  const priorEntry = (name) => loopTrace.findLast((e) => e.event === 'loop.started' && e.reviewers.some((r) => r.name === name))?.reviewers.find((r) => r.name === name);

  const { round, joinable, started } = roundOf(ledger, trace);
  const joinRound = joinable ? round : round + 1;

  const named = request.reviewers !== undefined;
  const broughtBack = Object.keys(request.rounds.byName).filter((name) => departed.has(name));
  let names;
  if (named) {
    names = request.reviewers;
  } else if (continuing) {
    names = [...active.map((r) => r.name), ...broughtBack];
  } else {
    names = Object.keys(config.reviewers);
  }
  checkReviewerNames(names);

  const reviewers = names.map((name) => {
    const prior = continuing ? priorEntry(name) : undefined;
    // A request can name a default reviewer that the config leaves out.
    const fromConfig = own(config.reviewers, name) ?? own(DEFAULT_CONFIG.reviewers, name) ?? {};
    const command = prior?.command ?? fromConfig.command;
    if (!command) throw new Error('reviewer "' + name + '" has no command: add reviewers.' + name + '.command to the config');
    const harness = harnessOf(command[0]);
    if (!harness) throw new Error('the program of reviewer "' + name + '", ' + command[0] + ', is no known harness (claude, codex, agy, grok)');
    if (!onPath(command[0])) throw new Error('the program of reviewer "' + name + '", ' + command[0] + ', is not on PATH');

    const model = own(request.model, name) ?? prior?.model ?? fromConfig.model;
    const effort = own(request.effort, name) ?? prior?.effort ?? fromConfig.effort;
    const kept = active.find((r) => r.name === name);
    const requestedRounds = own(request.rounds.byName, name) ?? request.rounds.all;
    const firstRound = kept ? kept.firstRound : joinRound;
    let lastRound = joinRound + (requestedRounds ?? fromConfig.rounds ?? config.rounds) - 1;
    if (kept && requestedRounds === undefined) ({ lastRound } = kept);
    return { name, command, harness, ...(model && { model }), ...(effort && { effort }), firstRound, lastRound };
  });

  for (const name of continuing ? names.filter((n) => departed.has(n)) : []) {
    if (own(request.rounds.byName, name) === undefined) {
      throw new Error('reviewer "' + name + '" left the loop: add --rounds ' + name + '=N to bring it back');
    }
  }
  for (const [flag, byName] of [['--rounds', request.rounds.byName], ['--model', request.model], ['--effort', request.effort]]) {
    for (const name of Object.keys(byName)) {
      if (!names.includes(name)) throw new Error(flag + ' names "' + name + '", which is not in the roster (' + (names.join(', ') || 'empty') + ')');
    }
  }
  if (reviewers.length === 0 && (!continuing || named)) {
    const defaultPrograms = Object.values(DEFAULT_CONFIG.reviewers).map(({ command }) => command[0]);
    throw new Error('no reviewer to run: name one with --reviewers, list one in the config, or install one of ' + defaultPrograms.join(', '));
  }

  const hasEvent = (event, session) => trace.some((e) => e.event === event && e.session === session);
  const launched = loopTrace.filter((e) => e.event === 'session.launched' && !hasEvent('session.exited', e.session) && !hasEvent('session.dropped', e.session));
  const dropped = joinable && started
    ? launched.filter((s) => started.reviewers.includes(s.agent) && !names.includes(s.agent) && !departed.has(s.agent))
    : [];
  const ended = launched.filter((s) => !dropped.includes(s) && !processLive({ pid: s.pid, start: s.start }));

  const roundStarted = joinable && reviewers.length > 0 && !(started && sameMembers(started.reviewers, names))
    ? { round, reviewers: names }
    : undefined;

  return {
    document: request.document,
    reviewDir,
    newLoop: !continuing,
    severityRule: request.severityRule ?? (continuing ? trace[latestIndex].severityRule : config.severityRule),
    policy: request.policy ?? (continuing ? trace[latestIndex].policy : config.policy),
    continuesAt: joinRound,
    reviewers,
    ...(roundStarted && { roundStarted }),
    ended: ended.map(({ agent, session }) => ({ agent, session })),
    drop: dropped.map(({ agent, session }) => ({ agent, session })),
    unknownLedgerNames: [...new Set(ledger.map((l) => l.who))].filter((who) => who !== 'author' && !names.includes(who) && !departed.has(who)),
  };
}

// Launch and dispatch

const longModelFlags = ({ model, effort }) => [...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])];
const MODEL_FLAGS = {
  claude: longModelFlags,
  agy: longModelFlags,
  codex: ({ model, effort }) => [...(model ? ['-m', model] : []), ...(effort ? ['-c', 'model_reasoning_effort="' + effort + '"'] : [])],
  grok: () => [],
};

export function launchCommand(reviewer, prompt, session) {
  const [program, ...args] = reviewer.command.map((part) => (part === PROMPT_PLACEHOLDER ? prompt : part));
  const env = { REVIEW_LOOP_SESSION: session };
  if (reviewer.harness === 'grok') {
    env.GROK_CONFIG = JSON.stringify({
      // An open sidebar moves the input box away from the left edge, where inputBox looks for it.
      features: { sidebar: false },
      ...((reviewer.model || reviewer.effort) && {
        models: {
          ...(reviewer.model && { default: reviewer.model }),
          ...(reviewer.effort && { default_reasoning_effort: reviewer.effort }),
        },
      }),
    });
  }
  return { argv: [program, ...MODEL_FLAGS[reviewer.harness](reviewer), ...args], env };
}

export function reviewerDispatch(harness, document, round, name) {
  const target = '`' + document + '`';
  const identity = 'Round ' + round + '. Your reviewer name is `' + name + '`.';
  if (harness === 'agy') return '/feedback-give ' + target + ' ' + identity;
  return 'Use the feedback-give skill on ' + target + '. ' + identity;
}

export function authorDispatch(document, files, policy) {
  return 'Use the feedback-get skill on `' + document + '`. Answer only these reviews: ' + files.join(', ') + '. Decision policy: ' + policy + '.';
}

// Next step

const reviewFileOf = (round, name) => 'round-' + round + '-' + name + '.md';
const responseFileOf = (round, name) => 'round-' + round + '-response-' + name + '.md';
const isReviewFile = (file) => /^round-\d+-(?!response-).+\.md$/.test(file);

const unansweredReviews = (files) =>
  [...files].filter(isReviewFile).filter((file) => {
    const [, number, name] = /^round-(\d+)-(.+)\.md$/.exec(file);
    return !files.has(responseFileOf(number, name));
  }).sort();

// A dispatch is open until a turn of its agent and round completes.
const openDispatchOf = (trace, agent, round) => {
  const index = trace.findLastIndex((e) => e.event === 'dispatch' && e.agent === agent && e.round === round);
  const answered = trace.findLastIndex((e) => e.event === 'turn.completed' && e.agent === agent && e.round === round);
  return index > answered ? trace[index] : undefined;
};

const SEVERITIES_THAT_LEAVE = ['low', 'none'];
const SEVERITIES_ABOVE_LOW = ['critical', 'high', 'medium'];

// The reviewers that took part in the loop and whose last review in it has open points above low.
export function openPointsOf({ loop, ledger, trace, severity }) {
  const { loopTrace, firstRoundOfLoop } = loopTraceOf(loop, trace);
  const names = new Set(loopTrace.filter((e) => e.event === 'loop.started').flatMap((e) => e.reviewers.map((r) => r.name)));
  return [...names].filter((name) => {
    const rounds = ledger.filter((l) => l.kind === 'reviewed' && l.who === name && l.round >= firstRoundOfLoop).map((l) => l.round);
    return rounds.length > 0 && SEVERITIES_ABOVE_LOW.includes(severity(name, Math.max(...rounds)));
  });
}

export function nextSteps({ loop, ledger, committed, trace, files, live, severity }) {
  const latestIndex = trace.findLastIndex((e) => e.event === 'loop.started');
  const { loopTrace, firstRoundOfLoop } = loopTraceOf(loop, trace);
  const left = leftSinceLatestLoop(trace);
  const active = loop.reviewers.filter((r) => !left.has(r.name));
  const { round, started } = roundOf(ledger, trace);
  const roundLines = ledger.filter((l) => l.round === round);

  // Sessions of this loop: a launched one, or one a reviewer's dispatch names. A session is live only after tmux launched it.
  const agentOfSession = new Map();
  for (const e of loopTrace) {
    if (e.event === 'session.launched' || (e.event === 'dispatch' && e.agent !== 'author')) agentOfSession.set(e.session, e.agent);
  }
  const launchedSessions = new Set(loopTrace.filter((e) => e.event === 'session.launched').map((e) => e.session));
  const droppedSessions = new Set(trace.filter((e) => e.event === 'session.dropped').map((e) => e.session));
  const exitIndex = (session) => trace.findLastIndex((e) => e.event === 'session.exited' && e.session === session);
  const isLive = (session) => launchedSessions.has(session) && live(session);

  const exitedSteps = [];
  const exitedNow = new Set();
  for (const [session, agent] of agentOfSession) {
    if (droppedSessions.has(session) || exitIndex(session) >= 0 || isLive(session)) continue;
    exitedSteps.push({ kind: 'exited', agent, session });
    exitedNow.add(session);
  }
  const exitedDuringThisDriver = (session) => exitIndex(session) > latestIndex || exitedNow.has(session);

  const done = new Set(trace.filter((e) => e.event === 'turn.completed').map((e) => e.agent + '|' + e.round));
  const addressedLine = (lines) => lines.some((l) => l.kind === 'feedback addressed' && l.who === 'author');
  const addressedLineCommitted = (lineRound) => committed === null || addressedLine(committed.filter((c) => c.round === lineRound));
  const completeSteps = [];
  for (const line of ledger) {
    const isAuthor = line.kind === 'feedback addressed' && line.who === 'author';
    if (line.round < firstRoundOfLoop || (line.kind !== 'reviewed' && !isAuthor)) continue;
    if (done.has(line.who + '|' + line.round) || (isAuthor && !addressedLineCommitted(line.round))) continue;
    done.add(line.who + '|' + line.round);
    completeSteps.push({ kind: 'complete', agent: line.who, round: line.round, files: line.files });
  }

  const openDispatch = (agent) => openDispatchOf(trace, agent, round);

  const reviewerStep = (name) => {
    const file = reviewFileOf(round, name);
    const present = files.has(file) ? [file] : [];
    const blocked = { kind: 'blocked', round, why: file + ' has no ledger line and no live turn of ' + name + ' is writing it', present, missing: [] };
    const open = openDispatch(name);
    if (open) {
      if (isLive(open.session)) return { kind: 'wait', agent: name, round, why: 'turn', ...(present.length > 0 && { present }) };
      if (present.length > 0) return blocked;
      return exitedDuringThisDriver(open.session)
        ? { kind: 'wait', agent: name, round, why: 'exited' }
        : { kind: 'launch', agent: name, round };
    }
    if (present.length > 0) return blocked;
    const session = [...agentOfSession].findLast(([, agent]) => agent === name)?.[0];
    if (session === undefined || (exitIndex(session) >= 0 && exitIndex(session) < latestIndex)) return { kind: 'launch', agent: name, round };
    if (isLive(session)) return { kind: 'type', agent: name, round, session };
    return { kind: 'wait', agent: name, round, why: 'exited' };
  };

  const startNextRound = () => {
    const steps = [];
    const staying = [];
    for (const r of active) {
      // A review of a round before the reviewer's first belongs to an earlier stay: it says nothing about this one.
      const openSeverity = r.firstRound <= round ? severity(r.name, round) : null;
      // lastRound >= firstRound, so a reviewer never leaves on a round before its first.
      if (r.lastRound <= round) steps.push({ kind: 'leave', agent: r.name, round, reason: 'rounds', openSeverity });
      else if (loop.severityRule && SEVERITIES_THAT_LEAVE.includes(openSeverity)) steps.push({ kind: 'leave', agent: r.name, round, reason: 'severity', openSeverity });
      else staying.push(r);
    }
    if (staying.length > 0) return [...steps, { kind: 'start-round', round: round + 1, reviewers: staying.map((r) => r.name) }];
    return [...steps, { kind: 'stop', reason: 'no reviewer left', unanswered: unansweredReviews(files), openPoints: openPointsOf({ loop, ledger, trace, severity }) }];
  };

  const planStep = (roundNames) => {
    const prefix = 'round-' + round + '-response-';
    const present = [...files].filter((file) => file.startsWith(prefix)).sort();
    const missing = roundNames.map((name) => responseFileOf(round, name)).filter((file) => !files.has(file));
    const author = loop.author;
    if (!live(author.session)) {
      if (exitIndex(author.session) < 0) exitedSteps.push({ kind: 'exited', agent: 'author', session: author.session });
      return { kind: 'wait', agent: 'author', round, why: 'exited', present, missing };
    }
    if (openDispatch('author')) {
      return { kind: 'wait', agent: 'author', round, why: 'turn', ...(present.length > 0 && { present, missing }) };
    }
    if (present.length > 0) {
      return { kind: 'blocked', round, why: 'the author\'s answer stopped part-way: a response file exists and its ledger line does not', present, missing };
    }
    const reviewFiles = roundNames.flatMap((name) => roundLines.find((l) => l.kind === 'reviewed' && l.who === name).files);
    return { kind: 'dispatch-author', round, files: reviewFiles };
  };

  const roundSteps = () => {
    const addressed = addressedLine(roundLines);
    if (addressed && !addressedLineCommitted(round)) {
      return [{ kind: 'wait', agent: 'author', round, why: 'commit' }];
    }
    if (round === 0 || addressed) return startNextRound();

    const roundNames = started ? started.reviewers : active.map((r) => r.name);
    const hasReviewed = (name) => roundLines.some((l) => l.kind === 'reviewed' && l.who === name);
    const steps = roundNames.filter((name) => !hasReviewed(name)).map(reviewerStep);
    const ownFile = new RegExp('^round-' + round + '-(.+)\\.md$');
    const unowned = [...files].filter((file) => {
      const name = isReviewFile(file) ? ownFile.exec(file)?.[1] : undefined;
      return name !== undefined && !roundNames.includes(name) && !hasReviewed(name);
    }).sort();
    if (unowned.length > 0) {
      steps.push({ kind: 'blocked', round, why: unowned.join(', ') + ' has no ledger line and no reviewer of round ' + round + ' owns it', present: unowned, missing: [] });
    }
    return steps.length > 0 ? steps : [planStep(roundNames)];
  };

  const rest = roundSteps();
  return [...exitedSteps, ...completeSteps, ...rest];
}

// Token use

const NO_TOKENS = { newInput: 0, cachedInput: 0, output: 0 };
const combine = (a, b, operation) => Object.fromEntries(Object.keys(NO_TOKENS).map((kind) => [kind, operation(a[kind], b[kind])]));
const sumTokens = (list) => list.reduce((a, b) => combine(a, b, (x, y) => x + y), NO_TOKENS);
const subtractTokens = (a, b) => combine(a, b, (x, y) => x - y);

// What a reviewer used in a round: the running total of each conversation that took the round's dispatch, less its total at
// the end of the reviewer's round before. tokens is null when no conversation took it, or when a total before is unknown.
export function usageOf({ trace, agent, round, conversationsWith, totalOf }) {
  const dispatches = trace.filter((e) => e.event === 'dispatch' && e.agent === agent);
  const [{ harness, t: since }] = dispatches;
  const conversationsOf = (sent) => conversationsWith(harness, sent.map((e) => e.text), since);
  const earlier = dispatches.filter((e) => e.round < round);
  const usedEarlier = conversationsOf(earlier);
  const roundBefore = trace.find((e) => e.event === 'usage' && e.agent === agent && e.round === earlier.at(-1)?.round);
  const conversations = conversationsOf(dispatches.filter((e) => e.round === round));
  const totals = Object.fromEntries(conversations.map((id) => [id, totalOf(harness, id)]));
  const totalsBefore = conversations.map((id) => roundBefore?.totals[id] ?? (usedEarlier.includes(id) ? null : NO_TOKENS));
  const known = conversations.length > 0 && !totalsBefore.includes(null);
  return { tokens: known ? subtractTokens(sumTokens(Object.values(totals)), sumTokens(totalsBefore)) : null, totals };
}

// Input box

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;:]*m/g, '');
// Each harness's own hint style. Any other text in the box is a draft.
const HINT = {
  claude: (s) => s.dim || s.fg === '38;5;240', // dim in the dark theme, palette 240 in the light theme
  codex: (s) => s.dim,
  grok: (s) => s.ital, // the suggested next prompt is italic
  agy: (s) => s.fg === '90',
};

// The line's text without the harness's hint style, still holding the harness's own border cells.
function textOutsideHint(line, harness) {
  const style = { dim: false, ital: false, fg: '39' };
  let out = '';
  for (const part of line.split(/(\x1b\[[0-9;:]*m)/)) {
    const sgr = part.match(/^\x1b\[([0-9;:]*)m$/);
    if (!sgr) {
      if (!HINT[harness](style)) out += part;
      continue;
    }
    const codes = sgr[1] === '' ? ['0'] : sgr[1].split(';');
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i];
      if (code === '38') {
        const extra = codes[i + 1] === '2' ? 4 : 2;
        style.fg = codes.slice(i, i + 1 + extra).join(';');
        i += extra;
        continue;
      }
      if (code === '48' || code === '58') {
        i += codes[i + 1] === '2' ? 4 : 2;
        continue;
      }
      if (code === '0') {
        style.dim = style.ital = false;
        style.fg = '39';
      } else if (code === '2') style.dim = true;
      else if (code === '22') style.dim = false;
      else if (code === '3') style.ital = true;
      else if (code === '23') style.ital = false;
      else if (/^(3[0-7]|39|9[0-7])$/.test(code)) style.fg = code;
    }
  }
  return out;
}

// Grok Build draws its box between two | border cells; a | the user types stays text.
const withoutBorderCells = (text, harness) => (harness === 'grok' ? text.replace(/^\s*│/, '').replace(/│\s*$/, '') : text);

const NO_BOX = { found: false, empty: false };
const RULE = /─{20,}/;
const INPUT_GLYPH = { claude: /^❯ ?/, grok: /^ {1,2}│ ❯ ?/, agy: /^> ?/ };
const FIRST_LINE_GLYPH = /^\s*[❯›>] ?/;

const boxIsEmpty = (body, harness, firstLineGlyph) => body.map((l, n) => {
  const t = withoutBorderCells(stripAnsi(textOutsideHint(l, harness)), harness);
  return n === 0 ? t.replace(firstLineGlyph, '') : t;
}).join('\n').trim() === '';

// Claude Code, Grok Build and agy put a rule line above the input line.
function ruleAnchoredBox(harness, ansi) {
  const lines = ansi.split('\n');
  for (let i = lines.length - 1; i > 0; i--) {
    if (!INPUT_GLYPH[harness].test(stripAnsi(lines[i])) || !RULE.test(stripAnsi(lines[i - 1]))) continue;
    // Only the lowest such line can be the box, and only when a rule closes it with no blank line between:
    // a past turn higher up on a dialog screen is not an input box.
    const body = [lines[i]];
    let j = i + 1;
    for (; j < lines.length && !RULE.test(stripAnsi(lines[j])); j++) body.push(lines[j]);
    const closed = j < lines.length && body.every((l) => withoutBorderCells(stripAnsi(l), harness).trim() !== '');
    if (!closed) return NO_BOX;
    return { found: true, empty: boxIsEmpty(body, harness, FIRST_LINE_GLYPH) };
  }
  return NO_BOX;
}

// Codex's composer has no rule in the light theme: it is the last "›" line with Codex's footer within 4 lines below.
function codexBox(ansi) {
  const lines = ansi.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!/^› ?/.test(stripAnsi(lines[i]))) continue;
    if (!lines.slice(i + 1, i + 5).map(stripAnsi).some((l) => /for shortcuts/.test(l))) return NO_BOX;
    const body = [lines[i]];
    for (let j = i + 1; j < lines.length && stripAnsi(lines[j]).trim() !== '' && !RULE.test(stripAnsi(lines[j])) && !/ · /.test(stripAnsi(lines[j])); j++) {
      body.push(lines[j]);
    }
    return { found: true, empty: boxIsEmpty(body, 'codex', /^› ?/) };
  }
  return NO_BOX;
}

// Grok Build at 10 rows draws its box as one line during a turn and before its first turn: busy, not a dialog.
const GROK_ONE_LINE_BOX = /^ │─❯ ─/m;

export function inputBox(harness, ansi) {
  const box = harness === 'codex' ? codexBox(ansi) : ruleAnchoredBox(harness, ansi);
  if (!box.found && harness === 'grok' && GROK_ONE_LINE_BOX.test(stripAnsi(ansi))) return { ...box, oneLine: true };
  return box;
}

// A quiet agent may need the user and has not finished: its screen has not changed for a while, or it shows a dialog
// where its input box should be. A dialog test for Codex and agy would warn during work (Codex hides its input box's footer
// while it works), so only a still screen warns for them.
const QUIET_LIMIT_SECONDS = 60;
// Covers a harness's first frames and its redraw after a resize.
const NO_BOX_GRACE_SECONDS = 3;
const HARNESSES_WITH_BOX_WHILE_WORKING = ['claude', 'grok'];

export function isQuiet({ harness, box, stillSeconds, noBoxSeconds }) {
  if (stillSeconds >= QUIET_LIMIT_SECONDS) return true;
  const shouldShowBox = HARNESSES_WITH_BOX_WHILE_WORKING.includes(harness) && !box.oneLine;
  return shouldShowBox && !box.found && noBoxSeconds >= NO_BOX_GRACE_SECONDS;
}

// /proc/<pid>/stat: the second field is the command name in parentheses and may hold spaces or ")".
export function procStat(text) {
  const rest = text.slice(text.lastIndexOf(')') + 2).split(' '); // rest[0] is field 3
  return { state: rest[0], ppid: +rest[1], pgrp: +rest[2], tpgid: +rest[5], start: rest[19] };
}

// Runtime

class Refusal extends Error {}
class TmuxError extends Error {}

const TRACE_FILE = 'trace.jsonl';
const LOG_FILE = 'trace.log';
const LEDGER_FILE = 'ledger.md';
const readLedger = (dir) => parseLedger(readTextOrNull(join(dir, LEDGER_FILE)) ?? '');
const SESSION_VARIABLE = 'REVIEW_LOOP_SESSION';
const TICK_MS = 1000;
const POLL_MS = 100;
const ACKNOWLEDGE_MS = 5000;
const DRIVER_PANE_ROWS = 3;
const MIN_REVIEWER_ROWS = 10;
const FIRST_REVIEWER_WIDTH = '60%';
const QUIET_STYLE = 'bg=colour52';
const COMMAND_NOTICE_MS = 10000;

const sha1 = (text) => createHash('sha1').update(text).digest('hex');
const shellQuote = (text) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(text) ? text : "'" + text.replaceAll("'", "'\\''") + "'");
const configPath = () => join(homedir(), '.config', 'review-loop', 'config.json');

// Every child process of the driver runs in a process group of its own, so neither the terminal's Ctrl-C nor the
// hangup of a closed pane reaches a call in flight.
function run(argv, { input } = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(argv[0], argv.slice(1), { detached: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => resolveRun({ code: 127, stdout, stderr: error.message }));
    child.on('close', (code) => resolveRun({ code: code ?? 1, stdout, stderr }));
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

async function tmux(args, options) {
  const { code, stdout, stderr } = await run(['tmux', ...args], options);
  if (code !== 0) throw new TmuxError(stderr.trim() || stdout.trim() || 'tmux ' + args[0] + ' failed');
  return stdout;
}

const onPath = (program) =>
  (program.includes('/') ? [program] : (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, program))).some((file) => {
    try {
      accessSync(file, constants.X_OK);
      return statSync(file).isFile();
    } catch {
      return false;
    }
  });

// /proc

function statOf(pid) {
  const text = readProc(pid, 'stat');
  return text === null ? null : procStat(text);
}
function readProc(pid, file) {
  try {
    return readFileSync('/proc/' + pid + '/' + file, 'utf8');
  } catch {
    return null;
  }
}
const processLive = ({ pid, start }) => {
  const stat = statOf(pid);
  return stat !== null && stat.state !== 'Z' && stat.state !== 'X' && stat.start === start;
};
const holdsPane = (pid) => {
  const stat = statOf(pid);
  return stat !== null && stat.state !== 'T' && stat.pgrp === stat.tpgid;
};
const allPids = () => readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map(Number).filter((pid) => pid !== process.pid);
const environOf = (pid) => (readProc(pid, 'environ') ?? '').split('\0');
const cmdlineOf = (pid) => (readProc(pid, 'cmdline') ?? '').split('\0').slice(0, -1);
const markOf = (session) => SESSION_VARIABLE + '=' + session;
const sessionMarks = () => new Set(allPids().flatMap(environOf).filter((entry) => entry.startsWith(SESSION_VARIABLE + '=')));
const markedPids = (session) => allPids().filter((pid) => environOf(pid).includes(markOf(session)));
// ponytail: SIGTERM only; add SIGKILL when a harness ignores it
const terminate = (session) => {
  for (const pid of markedPids(session)) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // the process ended meanwhile
    }
  }
};

function findAuthor() {
  for (let pid = process.pid; pid > 1; ) {
    const stat = statOf(pid);
    if (stat === null) return null;
    if ((readProc(pid, 'comm') ?? '').trim() === 'claude') return { pid, start: stat.start };
    pid = stat.ppid;
  }
  return null;
}

// The lock: one running loop for each review subfolder, held by a name in the abstract socket namespace.
const lockPathOf = (document, reviewDir) => join(realpathSync(dirname(document)), basename(reviewDir));
const lockName = (lockPath) => '\0review-loop-' + sha1(lockPath);
const lockHeld = (lockPath) =>
  new Promise((resolveHeld) => {
    const socket = net.connect({ path: lockName(lockPath) });
    socket.on('connect', () => {
      socket.destroy();
      resolveHeld(true);
    });
    socket.on('error', () => resolveHeld(false));
  });
const takeLock = (lockPath) =>
  new Promise((resolveLock, rejectLock) => {
    const server = net.createServer((socket) => socket.destroy());
    server.on('error', (error) => (error.code === 'EADDRINUSE' ? resolveLock(null) : rejectLock(error)));
    server.listen({ path: lockName(lockPath) }, () => resolveLock(server));
  });

function planFromDisk(request) {
  const siblings = new Set(readdirSync(dirname(request.document)));
  const dir = reviewDirOf(request.document, siblings);
  return planStart({
    request,
    config: loadConfig(configPath(), onPath),
    trace: parseTrace(readTextOrNull(join(dir, TRACE_FILE)) ?? ''),
    ledger: readLedger(dir),
    siblings,
    onPath,
    processLive,
  });
}

function readTraceOrEmpty(file) {
  try {
    return parseTrace(readTextOrNull(file) ?? '');
  } catch {
    return [];
  }
}

// start

async function start(argv) {
  if (!onPath('tmux')) throw new Refusal('tmux is not installed: install tmux, e.g. `sudo apt install tmux`');
  const author = findAuthor();
  if (author === null) throw new Refusal('the author must be Claude Code: no process above this command is named claude');
  const parsed = parseStartArgs(argv);
  const document = resolve(parsed.document);
  if (!existsSync(document) || !statSync(document).isFile()) throw new Refusal(parsed.document + ' does not exist');
  const request = { ...parsed, document };
  const plan = planFromDisk(request);
  if (await lockHeld(lockPathOf(document, plan.reviewDir))) throw new Refusal('another loop runs on ' + document);
  if (!process.env.TMUX) {
    const onlyInsideTmux = 'review-loop runs only inside tmux.';
    const claudeSessionId = process.env.CLAUDE_CODE_SESSION_ID;
    if (!claudeSessionId) throw new Refusal(onlyInsideTmux + ' Start Claude Code in a tmux pane and run /review-loop there.');
    const sameRequest = '/review-loop ' + argv.map(shellQuote).join(' ');
    throw new Refusal(
      onlyInsideTmux + ' Quit this conversation first, because two Claude Code processes must not write to one conversation. Then run:\n' +
      ['tmux', 'new-session', '-c', process.cwd(), 'claude', '--resume', claudeSessionId, sameRequest].map(shellQuote).join(' '),
    );
  }
  await openDriver(request, plan, author);
}

async function openDriver(request, plan, author) {
  const token = randomBytes(8).toString('hex');
  const authorPane = process.env.TMUX_PANE;
  const drive = JSON.stringify({ request, authorPane, author, token });
  const driverPane = (await tmux([
    'split-window', '-v', '-f', '-l', String(DRIVER_PANE_ROWS), '-d', '-t', authorPane, '-P', '-F', '#{pane_id}',
    '--', ...withoutToolEnv([process.execPath, fileURLToPath(import.meta.url), 'drive', drive]),
  ])).trim();
  const traceFile = join(plan.reviewDir, TRACE_FILE);
  const paneLastLine = async () => lastNonBlankLine((await run(['tmux', 'capture-pane', '-p', '-t', driverPane])).stdout);
  const deadline = Date.now() + ACKNOWLEDGE_MS;
  while (Date.now() < deadline) {
    const paneEnded = (await run(['tmux', 'display-message', '-p', '-t', driverPane, '#{pane_dead}'])).stdout.trim() !== '0';
    const started = readTraceOrEmpty(traceFile).findLast((e) => e.event === 'loop.started' && e.driver?.token === token);
    if (started) {
      const unknown = plan.unknownLedgerNames.length > 0 ? '; the ledger names ' + plan.unknownLedgerNames.join(', ') + ', not in this loop' : '';
      process.stdout.write('loop running in pane ' + driverPane + ': ' + loopSummaryOf(started) + unknown + '\n');
      return;
    }
    if (paneEnded) throw new Refusal(await paneLastLine());
    await sleep(POLL_MS);
  }
  process.stdout.write((await paneLastLine()) + '\n');
}

// Token counts, read from the files that each harness keeps for itself. No harness promises their format, so a reader takes
// it as measured and throws, or finds no number, where it changed.

const inHome = (...parts) => join(homedir(), ...parts);
const jsonLines = (file) => readFileSync(file, 'utf8').split('\n').map(parseObject).filter(Boolean);
const databaseRows = (file, query) => {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    return database.prepare(query).all();
  } finally {
    database.close();
  }
};

function protobufVarint(bytes, start) {
  let value = 0;
  let scale = 1;
  let at = start;
  for (; bytes[at] >= 128; at++) {
    value += (bytes[at] - 128) * scale;
    scale *= 128;
  }
  return [value + bytes[at] * scale, at + 1];
}

const PROTOBUF_NUMBER = 0;
const PROTOBUF_BYTES = 2;
const PROTOBUF_FIXED_LENGTHS = { 1: 8, 5: 4 };

// The first value at a path of field numbers: a number, or the bytes of a text or a message. A field that is 0 is absent.
function protobufField(bytes, [wanted, ...rest]) {
  for (let at = 0; at < bytes.length; ) {
    const [key, afterKey] = protobufVarint(bytes, at);
    const wireType = key % 8;
    let value;
    if (wireType === PROTOBUF_NUMBER) {
      [value, at] = protobufVarint(bytes, afterKey);
    } else {
      let start = afterKey;
      let length = PROTOBUF_FIXED_LENGTHS[wireType];
      if (wireType === PROTOBUF_BYTES) [length, start] = protobufVarint(bytes, afterKey);
      at = start + length;
      value = bytes.subarray(start, at);
    }
    if (Math.floor(key / 8) === wanted) return rest.length > 0 ? protobufField(value, rest) : value;
  }
  return undefined;
}

const AGY_CONVERSATIONS = ['.gemini', 'antigravity-cli', 'conversations'];
const AGY_PROMPT_STEP = 14;

// prompts lists what the user or the driver sent, with its conversation. usage lists records that add up to the running
// total of a conversation. cachedInput is what the harness read from its cache; newInput includes what it wrote to it.
const TOKEN_READERS = {
  claude: {
    prompts: () => jsonLines(inHome('.claude', 'history.jsonl')).map((p) => ({ conversation: p.sessionId, text: p.display, seconds: p.timestamp / 1000 })),
    usage(id) {
      const projects = inHome('.claude', 'projects');
      const messages = globSync('*/' + id + '{.jsonl,/subagents/**/*.jsonl}', { cwd: projects })
        .flatMap((file) => jsonLines(join(projects, file))).filter((line) => line.type === 'assistant').map((line) => line.message);
      // A message can fill several lines, and each repeats the usage of the whole message.
      const usageByMessage = new Map(messages.map((message) => [message.id, message.usage]));
      return [...usageByMessage.values()].map((u) => ({
        newInput: u.input_tokens + u.cache_creation_input_tokens, cachedInput: u.cache_read_input_tokens, output: u.output_tokens,
      }));
    },
  },
  codex: {
    prompts: () => jsonLines(inHome('.codex', 'history.jsonl')).map((p) => ({ conversation: p.session_id, text: p.text, seconds: p.ts })),
    // A sub-session, such as an approval review, has a file of its own that names the conversation and starts after it.
    usage(id) {
      const sessions = inHome('.codex', 'sessions');
      const files = readdirSync(sessions, { recursive: true }).filter((file) => file.endsWith('.jsonl'));
      const startOf = (file) => basename(file).slice(0, 'rollout-2026-12-22T08-25-09'.length);
      const start = startOf(files.find((file) => file.endsWith(id + '.jsonl')));
      return files.filter((file) => startOf(file) >= start)
        .map((file) => jsonLines(join(sessions, file))).filter(([meta]) => meta.payload.session_id === id)
        .map((lines) => lines.findLast((line) => line.payload?.type === 'token_count' && line.payload.info).payload.info.total_token_usage)
        .map((u) => ({ newInput: u.input_tokens - u.cached_input_tokens, cachedInput: u.cached_input_tokens, output: u.output_tokens }));
    },
  },
  grok: {
    prompts() {
      const sessions = inHome('.grok', 'sessions');
      return globSync('*/prompt_history.jsonl', { cwd: sessions }).flatMap((file) => jsonLines(join(sessions, file)))
        .map((p) => ({ conversation: p.session_id, text: p.prompt, seconds: Date.parse(p.timestamp) / 1000 }));
    },
    usage(id) {
      const { session: u } = JSON.parse(readFileSync(inHome('.grok', 'agent-host', 'sessions', id, 'usage.json'), 'utf8'));
      return [{ newInput: u.inputTokens - u.cachedReadTokens, cachedInput: u.cachedReadTokens, output: u.outputTokens }];
    },
  },
  agy: {
    // The prompt history of agy leaves out the first prompt of a session, so this reads the databases written since then.
    prompts(sinceSeconds) {
      const folder = inHome(...AGY_CONVERSATIONS);
      return readdirSync(folder).filter((file) => file.endsWith('.db') && statSync(join(folder, file)).mtimeMs / 1000 >= sinceSeconds)
        .flatMap((file) => databaseRows(join(folder, file), 'SELECT step_payload FROM steps WHERE step_type = ' + AGY_PROMPT_STEP).map((row) => ({
          conversation: basename(file, '.db'),
          text: String(Buffer.from(protobufField(row.step_payload, [19, 2]) ?? [])),
          seconds: protobufField(row.step_payload, [5, 1, 1]),
        })));
    },
    usage(id) {
      return databaseRows(inHome(...AGY_CONVERSATIONS, id + '.db'), 'SELECT data FROM gen_metadata').map(({ data }) => {
        const count = (field) => protobufField(data, [1, 4, field]) ?? 0;
        return { newInput: count(2), cachedInput: count(5), output: count(3) };
      });
    },
  },
};

const conversationsWith = (harness, texts, since) => {
  // Codex keeps the time of a prompt in whole seconds.
  const sinceSeconds = Math.floor(Date.parse(since) / 1000);
  const prompts = TOKEN_READERS[harness].prompts(sinceSeconds);
  return [...new Set(prompts.filter((p) => texts.includes(p.text) && p.seconds >= sinceSeconds).map((p) => p.conversation))];
};

const totalOf = (harness, id) => {
  const total = sumTokens(TOKEN_READERS[harness].usage(id));
  // A review has output, so a total without any comes from a format the reader does not know.
  if (!Object.values(total).every(Number.isInteger) || total.output === 0) throw new Error('no token counts for ' + harness + ' ' + id);
  return total;
};

// The driver's state

let traceFile = null;
let logFile = null;
const events = [];
const queue = [];
let pauseRequested = false;
// notes hold the state that one agent's last step left (a waiting reason or a tmux error); notice is the latest notice of the tick.
// command is the latest answer to a typed command and stays for COMMAND_NOTICE_MS; quiet holds the seconds that each quiet agent's screen has been still.
const strip = { agents: [], notes: new Map(), notice: '', command: null, quiet: new Map() };
// The quiet watch of each agent whose open turn the driver waits for.
const quietWatch = new Map();
// The window of each reviewer that the grid could not hold, by agent name.
const windows = new Map();

function trace(event, fields) {
  const entry = { t: new Date().toISOString(), event, ...fields };
  // The log line goes first, so that each event a reader finds in the trace already has its line in the log.
  // sv-SE writes local time in ISO order: 2026-12-21 10:07:40.
  appendFileSync(logFile, new Date(entry.t).toLocaleString('sv-SE') + '  ' + eventInWords(entry, events) + '\n');
  appendFileSync(traceFile, JSON.stringify(entry) + '\n');
  events.push(entry);
}

function drawStrip() {
  const width = (process.stdout.columns ?? 120) - 1;
  const first = strip.agents.join(' | ');
  const second = strip.command !== null && Date.now() < strip.command.until ? strip.command.text : strip.notice;
  process.stdout.write('\x1b7\x1b[1;1H\x1b[2K' + first.slice(0, width) + '\x1b[2;1H\x1b[2K' + second.slice(0, width) + '\x1b8');
}

const notify = (text) => {
  strip.command = { text, until: Date.now() + COMMAND_NOTICE_MS };
};

// Clears the pane and writes the lines from row 1, so that a 3-row pane shows them. A trailing newline would scroll a 3-line report.
const report = (lines) => process.stdout.write('\x1b[2J\x1b[1;1H' + lines.join('\r\n'));

export async function typeInto(pane, text) {
  const buffer = 'review-loop-' + pane;
  await tmux(['load-buffer', '-b', buffer, '-'], { input: text });
  // The paste and its Enter are one tmux call, so a key typed through a client cannot land between them.
  await tmux(['paste-buffer', '-p', '-d', '-b', buffer, '-t', pane, ';', 'send-keys', '-t', pane, 'Enter']);
}

const latestLoop = () => lastOf(events, 'loop.started');
const currentLoopEvents = () => events.slice(lastNewLoopIndex(events));
const sessionsOf = (agent) => events.filter((e) => e.event === 'session.launched' && e.agent === agent);

function traceUsage(round) {
  const loopTrace = currentLoopEvents();
  const reviewers = loopTrace.filter((e) => e.event === 'dispatch' && e.round === round && e.agent !== 'author').map((e) => e.agent);
  for (const agent of new Set(reviewers)) {
    let usage;
    try {
      usage = usageOf({ trace: loopTrace, agent, round, conversationsWith, totalOf });
    } catch {
      usage = { tokens: null, totals: {} };
    }
    trace('usage', { agent, round, ...usage });
  }
}

const listPanes = async () => (await tmux(['list-panes', '-a', '-F', '#{pane_id} #{pane_pid}'])).trim().split('\n').map((line) => {
  const [id, pid] = line.split(' ');
  return { id, pid: Number(pid) };
});

// tmux gives the rows of a closed pane to the pane below it, which is the newer driver's.
const closeDriverPanes = (panes, newerPane) =>
  tmux([...panes.flatMap((pane) => ['kill-pane', '-t', pane, ';']), 'resize-pane', '-t', newerPane, '-y', String(DRIVER_PANE_ROWS)]).catch(() => {});

// A pane id can name another pane once the tmux server has restarted, so the token in its command tells a driver's pane.
async function panesOfEndedDrivers() {
  const tokens = events.filter((e) => e.event === 'loop.started').map((e) => e.driver.token);
  const deadPanes = (await tmux(['list-panes', '-a', '-f', '#{pane_dead}', '-F', '#{pane_id} #{pane_start_command}'])).split('\n');
  return deadPanes.filter((line) => tokens.some((token) => line.includes(token))).map((line) => line.split(' ')[0]);
}

async function paneOf(agent, authorPane) {
  if (agent === 'author') return authorPane;
  const pid = sessionsOf(agent).at(-1)?.pid;
  return (await listPanes()).find((pane) => pane.pid === pid)?.id ?? null;
}

const traceLaunched = ({ agent, session, command, pid }, reviewer) => trace('session.launched', {
  agent, session, command, ...(reviewer?.model && { model: reviewer.model }), ...(reviewer?.effort && { effort: reviewer.effort }),
  pid, start: statOf(pid)?.start ?? null,
});

// Launches the trace names only by their dispatch: a launch that a killed driver left open.
const unsettledLaunches = () => {
  const settled = new Set(events.filter((e) => e.event === 'session.launched' || e.event === 'session.exited').map((e) => e.session));
  return events.filter((e) => e.event === 'dispatch' && e.agent !== 'author' && !settled.has(e.session));
};

async function adoptPane({ agent, session }) {
  for (const { pid } of await listPanes()) {
    if (!environOf(pid).includes(markOf(session))) continue;
    traceLaunched({ agent, session, command: cmdlineOf(pid), pid }, latestLoop()?.reviewers.find((r) => r.name === agent));
    return true;
  }
  return false;
}

// Looks at the panes, then at the launcher, then at the panes again: only the last listing decides "not launched".
async function settleLaunches() {
  for (const launch of unsettledLaunches()) {
    for (;;) {
      if (pauseRequested) throw new Refusal('paused before the loop started');
      if (await adoptPane(launch)) break;
      const launcherRuns = allPids().some((pid) => cmdlineOf(pid).includes(markOf(launch.session)));
      if (!launcherRuns) {
        await adoptPane(launch);
        break;
      }
      strip.notice = 'waiting for the launch of ' + launch.agent + ' (' + launch.session + ') in flight';
      drawStrip();
      await sleep(POLL_MS);
    }
  }
}

const pendingDrops = () => events.filter((e) => e.event === 'session.dropped' && !events.some((x) => x.event === 'session.exited' && x.session === e.session));

async function findNestedRepository(reviewDir) {
  const top = await run(['git', '-C', reviewDir, 'rev-parse', '--show-toplevel']);
  if (top.code !== 0) return null;
  const root = top.stdout.trim();
  if ((await run(['git', '-C', join(root, '..'), 'rev-parse', '--show-toplevel'])).code !== 0) return null;
  return { root, ledgerPath: relative(root, join(realpathSync(reviewDir), LEDGER_FILE)) };
}

const committedLedger = async (nested) => {
  if (nested === null) return null;
  const shown = await run(['git', '-C', nested.root, 'show', 'HEAD:' + nested.ledgerPath]);
  return shown.code === 0 ? parseLedger(shown.stdout) : [];
};

// Layout: a grid of reviewer panes of at least MIN_REVIEWER_ROWS rows to the right of the author, then a window for each
// reviewer that does not fit.
async function placeReviewer(agent, authorPane) {
  const listing = await tmux(['list-panes', '-t', authorPane, '-F', '#{pane_id} #{pane_left} #{pane_top} #{pane_height}']);
  const panes = listing.trim().split('\n').map((line) => {
    const [id, left, top, height] = line.split(' ');
    return { id, left: Number(left), top: Number(top), height: Number(height) };
  });
  const author = panes.find((pane) => pane.id === authorPane);
  if (!author) throw new TmuxError('the author pane ' + authorPane + ' is gone');
  const column = panes.filter((pane) => pane.left > author.left).sort((a, b) => a.top - b.top);
  const count = column.length + 1;
  const height = column.length === 0 ? author.height : column.at(-1).top + column.at(-1).height - column[0].top;
  if (height < (MIN_REVIEWER_ROWS + 1) * count - 1) {
    const sessionId = (await tmux(['display-message', '-p', '-t', authorPane, '#{session_id}'])).trim();
    return { args: ['new-window', '-d', '-t', sessionId + ':', '-n', agent], window: agent };
  }
  if (column.length === 0) return { args: ['split-window', '-d', '-h', '-l', FIRST_REVIEWER_WIDTH, '-t', authorPane] };
  return { args: ['split-window', '-d', '-v', '-t', column.at(-1).id], resize: { panes: column.map((pane) => pane.id), rows: Math.floor((height - column.length) / count) } };
}

async function launchReviewer(step, authorPane) {
  const loop = latestLoop();
  const reviewer = loop.reviewers.find((r) => r.name === step.agent);
  const { harness } = reviewer;
  const session = step.agent + '-' + randomUUID().slice(0, 8);
  const text = reviewerDispatch(harness, loop.document, step.round, step.agent);
  const { argv, env } = launchCommand(reviewer, text, session);
  trace('dispatch', { agent: step.agent, round: step.round, session, harness, text });
  let pane;
  let pid;
  try {
    const placement = await placeReviewer(step.agent, authorPane);
    const created = (await tmux([
      ...placement.args, '-c', process.cwd(), '-P', '-F', '#{pane_id} #{pane_pid}',
      ...Object.entries(env).flatMap(([name, value]) => ['-e', name + '=' + value]),
      '--', ...withoutToolEnv(argv),
    ])).trim().split(' ');
    [pane, pid] = [created[0], Number(created[1])];
    if (placement.window) windows.set(step.agent, placement.window);
    else windows.delete(step.agent);
    if (placement.resize) {
      for (const id of [...placement.resize.panes, pane]) await tmux(['resize-pane', '-t', id, '-y', String(placement.resize.rows)]).catch(() => {});
    }
  } catch (error) {
    strip.notes.set(step.agent, 'launch failed: ' + error.message);
    return;
  }
  strip.notes.delete(step.agent);
  try {
    await tmux(['set-option', '-p', '-t', pane, 'remain-on-exit', 'on']);
  } catch {
    strip.notice = step.agent + ' exited at once';
  }
  traceLaunched({ agent: step.agent, session, command: argv, pid }, reviewer);
}

// Types a dispatch into the agent's pane when its input box is empty; otherwise marks the agent on the strip.
async function typeDispatch({ agent, round, session, harness, text, pid }, authorPane) {
  const pane = await paneOf(agent, authorPane);
  const note = (why) => strip.notes.set(agent, 'waiting: ' + why);
  if (pane === null) return note('no pane');
  if (!holdsPane(pid)) return note('suspended');
  const box = inputBox(harness, (await tmux(['capture-pane', '-p', '-e', '-t', pane])));
  if (!box.found) return note('no input box');
  if (!box.empty) return note('draft or dialog');
  strip.notes.delete(agent);
  trace('dispatch', { agent, round, session, harness, text });
  await typeInto(pane, text);
}

// The tint is the pane's window-style, not select-pane -P, which also makes the pane active. The user's own style is put back
// when the spell ends.
async function clearTint({ pane, savedStyle }) {
  if (savedStyle === undefined) return;
  try {
    await tmux(savedStyle === '' ? ['set-option', '-p', '-u', '-t', pane, 'window-style'] : ['set-option', '-p', '-t', pane, 'window-style', savedStyle]);
  } catch (error) {
    if (!(error instanceof TmuxError)) throw error;
    // The pane is gone, and its tint with it.
  }
}

async function endQuiet(agent) {
  const record = quietWatch.get(agent);
  if (record === undefined) return;
  quietWatch.delete(agent);
  strip.quiet.delete(agent);
  await clearTint(record);
}

async function beginQuiet(agent, record, stillSeconds) {
  try {
    record.savedStyle = (await tmux(['show-options', '-p', '-v', '-t', record.pane, 'window-style'])).trim();
    await tmux(['set-option', '-p', '-t', record.pane, 'window-style', QUIET_STYLE]);
  } catch (error) {
    if (!(error instanceof TmuxError)) throw error;
    // The pane is gone: the quiet line, the bell and the strip's mark stand.
  }
  trace('quiet', { agent, seconds: Math.floor(stillSeconds) });
  process.stdout.write('\x07');
}

async function watchAgent(agent, loop, authorPane) {
  const pane = await paneOf(agent, authorPane);
  if (quietWatch.get(agent)?.pane !== pane) await endQuiet(agent);
  if (pane === null) return;
  const harness = agent === 'author' ? 'claude' : loop.reviewers.find((r) => r.name === agent).harness;
  const screen = await tmux(['capture-pane', '-p', '-e', '-t', pane]);
  const now = Date.now();
  const record = quietWatch.get(agent) ?? { pane, screen, changedAt: now, noBoxSince: null, savedStyle: undefined };
  quietWatch.set(agent, record);
  if (screen !== record.screen) Object.assign(record, { screen, changedAt: now });
  const box = inputBox(harness, screen);
  record.noBoxSince = box.found ? null : (record.noBoxSince ?? now);
  const stillSeconds = (now - record.changedAt) / 1000;
  const noBoxSeconds = record.noBoxSince === null ? 0 : (now - record.noBoxSince) / 1000;
  if (!isQuiet({ harness, box, stillSeconds, noBoxSeconds })) {
    if (strip.quiet.has(agent)) {
      strip.quiet.delete(agent);
      await clearTint(record);
      record.savedStyle = undefined;
    }
    return;
  }
  const beginsSpell = !strip.quiet.has(agent);
  strip.quiet.set(agent, Math.floor(stillSeconds));
  if (beginsSpell) await beginQuiet(agent, record, stillSeconds);
}

// Watches each agent whose open turn the driver waits for: a quiet one gets one trace line, a bell, a mark and a tint.
async function watchQuiet(watched, loop, authorPane) {
  for (const agent of [...quietWatch.keys()].filter((name) => !watched.has(name))) await endQuiet(agent);
  await Promise.all([...watched].map(async (agent) => {
    try {
      await watchAgent(agent, loop, authorPane);
    } catch (error) {
      if (!(error instanceof TmuxError)) throw error;
      // The pane went away between the listing and the capture: the next tick sees the session's end.
    }
  }));
}

// A command typed in the driver's pane: `<agent> <text>`, `<agent> Escape` or `again <agent>`. It skips the input box check,
// since the user decided to type it.
async function runCommand(line, loop, authorPane) {
  const [, word, rest = ''] = /^\s*(\S+)(?:\s(.*))?$/s.exec(line);
  const isAgain = word === 'again';
  const agent = isAgain ? rest.trim() : word;
  const refuse = (why) => notify('refused: ' + why);
  if (!['author', ...loop.reviewers.map((r) => r.name)].includes(agent)) return refuse('no agent named "' + agent + '"');
  if (!isAgain && rest.trim() === '') return refuse('nothing to type for ' + agent);
  const session = agent === 'author' ? loop.author : currentLoopEvents().findLast((e) => e.event === 'session.launched' && e.agent === agent);
  if (!session || !processLive(session)) return refuse(agent + ' has no live session');
  const pane = await paneOf(agent, authorPane);
  if (pane === null || !holdsPane(session.pid)) return refuse(agent + ' does not hold its pane');
  if (!isAgain) {
    const isEscape = rest === 'Escape';
    if (isEscape) await tmux(['send-keys', '-t', pane, 'Escape']);
    else await typeInto(pane, rest);
    trace('sent', { agent, ...(isEscape ? { key: rest } : { text: rest }) });
    return notify('sent to ' + agent);
  }
  const lastDispatch = events.findLast((e) => e.event === 'dispatch' && e.agent === agent);
  const open = lastDispatch && openDispatchOf(events, agent, lastDispatch.round);
  if (!open) return refuse(agent + ' has no open dispatch');
  trace('dispatch', { agent, round: open.round, session: session.session, harness: open.harness, text: open.text, again: true });
  // A dispatch never starts with a screen that is already counted as still.
  const watch = quietWatch.get(agent);
  if (watch) Object.assign(watch, { changedAt: Date.now(), noBoxSince: null });
  await typeInto(pane, open.text);
  return notify('typed the dispatch of round ' + open.round + ' to ' + agent + ' again');
}

const describeState = (agent, left) => {
  if (left.has(agent)) return 'left';
  const note = strip.notes.get(agent);
  if (note) return note;
  if (strip.quiet.has(agent)) return 'QUIET ' + minutesSeconds(strip.quiet.get(agent));
  const last = events.findLast((e) => e.agent === agent && ['dispatch', 'turn.completed', 'session.exited', 'session.launched'].includes(e.event));
  const time = last ? new Date(last.t) : null;
  if (last?.event === 'dispatch') {
    const seconds = Math.floor((Date.now() - time.getTime()) / 1000);
    return 'working ' + minutesSeconds(seconds);
  }
  if (last?.event === 'turn.completed') return 'done ' + time.toTimeString().slice(0, 5);
  if (last?.event === 'session.exited') return 'exited';
  return last ? 'launched' : 'waiting';
};

function refreshAgents(loop) {
  const left = leftSinceLatestLoop(events);
  const roundInProgress = lastOf(events, 'round.started')?.round ?? 0;
  const describe = (agent, rounds = '') => agent + rounds + ': ' + describeState(agent, left) + (windows.has(agent) ? ' [window ' + windows.get(agent) + ']' : '');
  const reviewers = loop.reviewers.map(({ name, firstRound, lastRound }) => {
    // A reviewer can join at the round after the one in progress.
    const round = Math.max(firstRound, roundInProgress);
    return describe(name, left.has(name) ? '' : ' ' + round + '/' + lastRound);
  });
  strip.agents = [...reviewers, describe('author')];
}

const answerFilesNotice = (present, missing = []) => 'present: ' + (present.join(', ') || 'none') + (missing.length > 0 ? '; missing: ' + missing.join(', ') : '');

function waitNotice({ agent, round, why, present, missing }) {
  if (why === 'commit') return "waiting for the author's commit of round " + round;
  if (why === 'exited' && agent === 'author') return 'the author exited. ' + answerFilesNotice(present, missing);
  if (why === 'exited') return agent + ' exited: waiting for the restart';
  if (present) return answerFilesNotice(present, missing);
  return null;
}

const stopReport = (reason, unanswered, openPoints, document) => [
  reason === 'paused' ? 'Paused. Type /review-loop ' + document + " in the author's pane to continue." : 'Loop ended: ' + reason + '.',
  ...(openPoints.length > 0 ? ['Reviewers whose last review has open points above low: ' + openPoints.join(', ') + '.'] : []),
  ...(unanswered.length > 0 ? ['Reviews without a response: ' + unanswered.join(', ') + '.'] : []),
];

// drive

async function drive(json) {
  const { request, authorPane, author, token } = JSON.parse(json);
  const { document } = request;
  const pane = process.env.TMUX_PANE;
  process.stdout.on('error', () => {});
  process.stdin.on('error', () => {});
  // The pane's input is in raw mode, so readline sees Ctrl-C and Ctrl-Z as keys and catches them itself. It reads through a
  // stream with no terminal of its own: on a closed pane its own reset of the terminal's mode would throw EIO. A closed
  // command line (Ctrl-D, or the pane's input ending) can no longer take Ctrl-C, so it pauses the loop.
  process.stdin.setRawMode(true);
  const keys = new PassThrough();
  process.stdin.pipe(keys);
  const commandLine = createInterface({ input: keys, output: process.stdout, terminal: true, prompt: '> ' });
  commandLine.on('SIGINT', () => {
    pauseRequested = true;
  });
  commandLine.on('SIGTSTP', () => {});
  commandLine.on('close', () => {
    pauseRequested = true;
  });
  commandLine.on('line', (line) => {
    if (line.trim() !== '') queue.push({ kind: 'command', line });
    // readline scrolls the 3-row pane when it starts a new line: draw the strip again, then the prompt on row 3.
    process.stdout.write('\x1b[2J\x1b[3;1H');
    drawStrip();
    commandLine.prompt();
  });
  process.on('SIGHUP', () => {
    pauseRequested = true;
  });
  await tmux(['set-option', '-p', '-t', pane, 'remain-on-exit', 'on']);
  await tmux(['set-option', '-p', '-t', pane, 'remain-on-exit-format', '']);

  const reviewDir = reviewDirOf(document, new Set(readdirSync(dirname(document))));
  const lockPath = lockPathOf(document, reviewDir);
  const lock = await takeLock(lockPath);
  if (!lock) throw new Refusal('another loop runs on ' + document);
  mkdirSync(reviewDir, { recursive: true });
  traceFile = join(reviewDir, TRACE_FILE);
  logFile = join(reviewDir, LOG_FILE);
  const bytes = existsSync(traceFile) ? readFileSync(traceFile) : Buffer.alloc(0);
  const wholeLines = bytes.subarray(0, bytes.lastIndexOf(10) + 1);
  if (wholeLines.length < bytes.length) truncateSync(traceFile, wholeLines.length);
  events.push(...parseTrace(wholeLines.toString('utf8')));

  const [socket, session] = (await tmux(['display-message', '-p', '-t', pane, '#{socket_path}\t#{session_name}'])).replace(/\n$/, '').split('\t');
  const previous = latestLoop();
  if (previous && previous.driver.socket !== socket && !loopFinished(events)) {
    const live = currentLoopEvents().some((e) => e.event === 'session.launched' && processLive(e)) || unsettledLaunches().length > 0;
    if (live) throw new Refusal("the loop's panes run on tmux server " + previous.driver.socket + '; start it from a pane of that server');
  }
  report(['']);
  process.stdout.write('\x1b[3;1H');
  await settleLaunches();
  // The prompt comes after the launches settle: `start` reads the pane's last line while a launch is in flight.
  commandLine.prompt();

  const plan = planFromDisk(request);
  for (const { agent, session } of plan.ended) {
    trace('session.exited', { agent, session, byDriver: false });
    terminate(session);
  }
  const authorSession = 'author-' + author.pid + '-' + author.start;
  trace('loop.started', {
    document: plan.document,
    newLoop: plan.newLoop,
    severityRule: plan.severityRule,
    policy: plan.policy,
    continuesAt: plan.continuesAt,
    reviewers: plan.reviewers,
    author: { session: authorSession, pid: author.pid, start: author.start },
    driver: { pid: process.pid, start: statOf(process.pid).start, pane, token, socket, session },
  });
  await closeDriverPanes(await panesOfEndedDrivers(), pane);
  for (const { agent, session } of plan.drop) trace('session.dropped', { agent, session });
  if (plan.roundStarted) trace('round.started', plan.roundStarted);
  for (const { session } of pendingDrops()) terminate(session);
  const nested = await findNestedRepository(reviewDir);

  const finish = async (reason, unanswered, openPoints) => {
    commandLine.close();
    for (const agent of [...quietWatch.keys()]) await endQuiet(agent);
    trace('loop.stopped', { reason, unanswered, openPoints });
    return stopReport(reason, unanswered, openPoints, document);
  };

  // Reviewers of this loop or of an earlier one that still run after the last round. A pause keeps them for the restart.
  const closeReviewersIfAsked = async () => {
    const running = events.filter((e) => e.event === 'session.launched' && processLive(e));
    if (running.length === 0) return;
    const count = running.length === 1 ? '1 reviewer still runs' : running.length + ' reviewers still run';
    report(['No review rounds left, but ' + count + ': ' + running.map((e) => e.agent).join(', ') + '.', 'Close them and their panes? y closes them, n or Enter keeps them.']);
    process.stdout.write('\x07');
    const yes = await new Promise((resolveAnswer) => {
      const noKeys = ['n', 'N', '\r', '\x1b', '\x03', '\x04'];
      const onKey = (chunk) => {
        const key = chunk.toString();
        if (key === 'y' || key === 'Y') answer(true);
        else if (noKeys.includes(key)) answer(false);
      };
      const onHangUp = () => answer(false);
      const answer = (value) => {
        keys.off('data', onKey);
        process.off('SIGHUP', onHangUp);
        resolveAnswer(value);
      };
      keys.on('data', onKey);
      process.on('SIGHUP', onHangUp);
      // The closed command line paused the stream.
      keys.resume();
    });
    if (!yes) return;
    const panes = await listPanes();
    for (const reviewer of running.filter(processLive)) {
      const pane = panes.find((p) => p.pid === reviewer.pid)?.id;
      if (pane) await tmux(['kill-pane', '-t', pane]).catch(() => {});
      terminate(reviewer.session);
      trace('session.exited', { agent: reviewer.agent, session: reviewer.session, byDriver: true });
    }
  };

  // The agents whose open turn the tick waits for: the quiet watch looks at these.
  const watched = new Set();
  const apply = async (step, loop, runningDrops) => {
    switch (step.kind) {
      case 'exited':
        trace('session.exited', { agent: step.agent, session: step.session, byDriver: false });
        if (step.agent !== 'author') terminate(step.session);
        process.stdout.write('\x07');
        break;
      case 'complete':
        trace('turn.completed', { agent: step.agent, round: step.round, files: step.files });
        // A harness writes the last counts of a turn after the reviewer's ledger line. The author's turn gives it the time.
        if (step.agent === 'author') traceUsage(step.round);
        break;
      case 'leave':
        trace('reviewer.left', { agent: step.agent, round: step.round, reason: step.reason, openSeverity: step.openSeverity });
        break;
      case 'start-round':
        trace('round.started', { round: step.round, reviewers: step.reviewers });
        break;
      case 'launch':
        await launchReviewer(step, authorPane);
        break;
      case 'type': {
        const { harness } = loop.reviewers.find((r) => r.name === step.agent);
        const { pid } = sessionsOf(step.agent).findLast((e) => e.session === step.session);
        await typeDispatch({ agent: step.agent, round: step.round, session: step.session, harness, text: reviewerDispatch(harness, loop.document, step.round, step.agent), pid }, authorPane);
        break;
      }
      case 'dispatch-author': {
        if (runningDrops.length > 0) {
          strip.notice = 'the author waits for ' + runningDrops.map((d) => d.agent + ' ' + d.session).join(', ') + ' to end';
          break;
        }
        await typeDispatch({ agent: 'author', round: step.round, session: loop.author.session, harness: 'claude', text: authorDispatch(loop.document, step.files, loop.policy), pid: loop.author.pid }, authorPane);
        break;
      }
      case 'command':
        try {
          await runCommand(step.line, loop, authorPane);
        } catch (error) {
          if (!(error instanceof TmuxError)) throw error;
          notify('tmux error: ' + error.message);
        }
        break;
      case 'wait':
        if (step.why === 'turn' || step.why === 'commit') watched.add(step.agent);
        strip.notice = waitNotice(step) ?? strip.notice;
        break;
      case 'blocked':
        strip.notice = step.why + (step.present.length > 0 ? ' (' + step.present.join(', ') + ')' : '');
        break;
      case 'stop': {
        const lines = await finish(step.reason, step.unanswered, step.openPoints);
        // A new loop may start while the question waits: it launches reviewers of its own and never reads these.
        lock.close();
        await closeReviewersIfAsked();
        const newest = lastOf(readTraceOrEmpty(traceFile), 'loop.started')?.driver;
        const newerDriverHere = newest && newest.token !== token && newest.socket === socket;
        if (newerDriverHere) await closeDriverPanes([pane], newest.pane);
        else report(lines);
        return 'stop';
      }
      default:
        throw new Error('unknown step ' + step.kind);
    }
    return undefined;
  };

  const severityIn = (ledger) => (name, round) => {
    const line = ledger.findLast((l) => l.kind === 'reviewed' && l.who === name && l.round === round);
    return line ? openSeverity(readTextOrNull(join(reviewDir, line.files[0])) ?? '') : null;
  };

  const pause = async () => {
    const ledger = readLedger(reviewDir);
    const openPoints = openPointsOf({ loop: latestLoop(), ledger, trace: events, severity: severityIn(ledger) });
    report(await finish('paused', unansweredReviews(new Set(readdirSync(reviewDir))), openPoints));
  };

  for (;;) {
    if (pauseRequested) return pause();
    const unexitedDrops = pendingDrops();
    const marks = unexitedDrops.length > 0 ? sessionMarks() : new Set();
    const runningDrops = [];
    for (const dropped of unexitedDrops) {
      if (marks.has(markOf(dropped.session))) runningDrops.push(dropped);
      else trace('session.exited', { agent: dropped.agent, session: dropped.session, byDriver: true });
    }
    const files = new Set(readdirSync(reviewDir));
    const ledger = readLedger(reviewDir);
    const committed = await committedLedger(nested);
    const loop = latestLoop();
    const processes = new Map();
    for (const e of events) if (e.event === 'session.launched') processes.set(e.session, { pid: e.pid, start: e.start });
    for (const e of events) if (e.event === 'loop.started') processes.set(e.author.session, e.author);
    const live = (session) => processes.has(session) && processLive(processes.get(session));
    const severity = severityIn(ledger);
    strip.notice = '';
    watched.clear();
    for (const step of [...queue.splice(0), ...nextSteps({ loop, ledger, committed, trace: events, files, live, severity })]) {
      if (pauseRequested) return pause();
      try {
        if ((await apply(step, loop, runningDrops)) === 'stop') return undefined;
      } catch (error) {
        if (!(error instanceof TmuxError)) throw error;
        strip.notes.set(step.agent ?? 'author', 'tmux error: ' + error.message);
      }
    }
    await watchQuiet(watched, loop, authorPane);
    refreshAgents(loop);
    drawStrip();
    for (let waited = 0; waited < TICK_MS && !pauseRequested; waited += POLL_MS) await sleep(POLL_MS);
  }
}

async function main(argv) {
  const [command, ...rest] = argv;
  let status = 0;
  try {
    if (command === 'start') await start(rest);
    else if (command === 'drive') await drive(rest[0]);
    else if (command === 'config') process.stdout.write(JSON.stringify(loadConfig(configPath(), onPath), null, 2) + '\n');
    else throw new Refusal('usage: review-loop.mjs start <document> [flags] | review-loop.mjs config');
  } catch (error) {
    status = 1;
    if (command === 'drive') report([error.message]);
    else process.stderr.write(error.message + '\n');
  }
  process.exit(status);
}

// Node gives import.meta.url with symlinks resolved, and argv[1] as typed: compare the real paths.
const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await main(process.argv.slice(2));
