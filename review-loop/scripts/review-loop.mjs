// review-loop driver: every decision of the loop as a function of text, file names and injected process checks.
// No export writes a file, runs a process or reads the clock, and none changes its inputs.
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const DEFAULT_COMMANDS = {
  codex: ['codex', '{prompt}'],
  gemini: ['agy', '-i', '{prompt}'],
  grok: ['grok', '{prompt}'],
  claude: ['claude', '{prompt}'],
};
const DEFAULT_PROGRAMS = Object.values(DEFAULT_COMMANDS).map((command) => command[0]);
const DEFAULT_ROUNDS = 3;
const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const RESERVED_NAMES = ['planner', 'again'];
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

export function loadConfig(path, read = readTextOrNull) {
  const text = read(path);
  if (text === null) return {};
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
  for (const key of Object.keys(config)) if (key !== 'reviewers') refuse(key, 'is an unknown key');
  if (config.reviewers !== undefined && !isObject(config.reviewers)) refuse('reviewers', 'must be an object');
  for (const [name, reviewer] of Object.entries(config.reviewers ?? {})) {
    const at = 'reviewers.' + name;
    if (!isObject(reviewer)) refuse(at, 'must be an object');
    for (const [key, value] of Object.entries(reviewer)) {
      const rule = own(REVIEWER_KEYS, key);
      if (!rule) refuse(at + '.' + key, 'is an unknown key');
      if (!rule[0](value)) refuse(at + '.' + key, 'must be ' + rule[1]);
    }
  }
  return config;
}

const KNOWN_FLAGS = ['--reviewers', '--rounds', '--model', '--effort'];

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

export function reviewDirOf(document, siblings) {
  const file = basename(document);
  let dir = own(REVIEW_DIRS, file);
  if (!dir && PLAN_TASK_FILE.test(file) && siblings.has('00.plan.md')) {
    throw new Error(file + ' is a task file of a plan with an index: review 00.plan.md, since feedback-give reviews the whole plan from its index');
  }
  if (!dir && FIRST_PLAN_TASK_FILE.test(file)) dir = 'review-plan';
  if (!dir) throw new Error(file + ' is not a document the feedback skills review: use brainstorm.md, spec.md or 00.plan.md');
  return join(dirname(document), dir);
}

const checkReviewerNames = (names) => {
  const seen = new Set();
  for (const name of names) {
    if (!NAME_PATTERN.test(name)) throw new Error('reviewer name "' + name + '" is not valid: use lowercase letters, digits and -, starting with a letter');
    if (RESERVED_NAMES.includes(name)) throw new Error('reviewer name "' + name + '" is reserved');
    if (name.startsWith('response-')) throw new Error('reviewer name "' + name + '" is reserved: response- starts the file names of the planner\'s answers');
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
  const plannerDispatched = trace.some((e) => e.event === 'dispatch' && e.agent === 'planner' && e.round === round);
  const started = trace.findLast((e) => e.event === 'round.started' && e.round === round);
  return { round, joinable: round > 0 && !addressed && !plannerDispatched, started };
}

const lastNewLoopIndex = (trace) => Math.max(0, trace.findLastIndex((e) => e.event === 'loop.started' && e.newLoop));

export function planStart({ request, config, trace, ledger, siblings, onPath, processLive }) {
  const reviewDir = reviewDirOf(request.document, siblings);

  const latestIndex = trace.findLastIndex((e) => e.event === 'loop.started');
  const latestStopped = trace.findLast((e) => e.event === 'loop.stopped');
  const finished = latestIndex >= 0 && trace.lastIndexOf(latestStopped) > latestIndex && latestStopped.reason === 'no reviewer left';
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
  let skipMissingPrograms = false;
  if (named) {
    names = request.reviewers;
  } else if (continuing) {
    names = [...active.map((r) => r.name), ...broughtBack];
  } else if (Object.keys(config.reviewers ?? {}).length > 0) {
    names = Object.keys(config.reviewers);
  } else {
    names = Object.keys(DEFAULT_COMMANDS);
    skipMissingPrograms = true;
  }
  checkReviewerNames(names);
  if (skipMissingPrograms) names = names.filter((name) => onPath(DEFAULT_COMMANDS[name][0]));

  const reviewers = names.map((name) => {
    const prior = continuing ? priorEntry(name) : undefined;
    const fromConfig = own(config.reviewers ?? {}, name) ?? {};
    const command = prior?.command ?? fromConfig.command ?? own(DEFAULT_COMMANDS, name);
    if (!command) throw new Error('reviewer "' + name + '" has no command: add reviewers.' + name + '.command to the config');
    const harness = harnessOf(command[0]);
    if (!harness) throw new Error('the program of reviewer "' + name + '", ' + command[0] + ', is no known harness (claude, codex, agy, grok)');
    if (!onPath(command[0])) throw new Error('the program of reviewer "' + name + '", ' + command[0] + ', is not on PATH');

    const model = own(request.model, name) ?? prior?.model ?? fromConfig.model;
    const effort = own(request.effort, name) ?? prior?.effort ?? fromConfig.effort;
    const kept = active.find((r) => r.name === name);
    const requestedRounds = own(request.rounds.byName, name) ?? request.rounds.all;
    const firstRound = kept ? kept.firstRound : joinRound;
    let lastRound = joinRound + (requestedRounds ?? fromConfig.rounds ?? DEFAULT_ROUNDS) - 1;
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
    throw new Error('no reviewer to run: name one with --reviewers, list one in the config, or install one of ' + DEFAULT_PROGRAMS.join(', '));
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
  if (reviewer.harness === 'grok' && (reviewer.model || reviewer.effort)) {
    env.GROK_CONFIG = JSON.stringify({
      models: {
        ...(reviewer.model && { default: reviewer.model }),
        ...(reviewer.effort && { default_reasoning_effort: reviewer.effort }),
      },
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

export function plannerDispatch(document, files) {
  return 'Use the feedback-get skill on `' + document + '`. Answer only these reviews: ' + files.join(', ') + '.';
}

// Next step

const reviewFileOf = (round, name) => 'round-' + round + '-' + name + '.md';
const responseFileOf = (round, name) => 'round-' + round + '-response-' + name + '.md';
const isReviewFile = (file) => /^round-\d+-(?!response-).+\.md$/.test(file);

export function nextSteps({ loop, ledger, committed, trace, files, live }) {
  const latestIndex = trace.findLastIndex((e) => e.event === 'loop.started');
  const loopTrace = trace.slice(lastNewLoopIndex(trace));
  const firstRoundOfLoop = (loopTrace[0]?.event === 'loop.started' ? loopTrace[0] : loop).continuesAt;
  const leftSince = new Set(trace.slice(latestIndex + 1).filter((e) => e.event === 'reviewer.left').map((e) => e.agent));
  const active = loop.reviewers.filter((r) => !leftSince.has(r.name));
  const { round, started } = roundOf(ledger, trace);
  const roundLines = ledger.filter((l) => l.round === round);

  // Sessions of this loop: a launched one, or one a reviewer's dispatch names. A session is live only after tmux launched it.
  const agentOfSession = new Map();
  for (const e of loopTrace) {
    if (e.event === 'session.launched' || (e.event === 'dispatch' && e.agent !== 'planner')) agentOfSession.set(e.session, e.agent);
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
  const completeSteps = [];
  for (const line of ledger) {
    const isPlanner = line.kind === 'feedback addressed' && line.who === 'author';
    if (line.round < firstRoundOfLoop || (line.kind !== 'reviewed' && !isPlanner)) continue;
    const agent = isPlanner ? 'planner' : line.who;
    const committedLine = committed === null || addressedLine(committed.filter((c) => c.round === line.round));
    if (done.has(agent + '|' + line.round) || (isPlanner && !committedLine)) continue;
    done.add(agent + '|' + line.round);
    completeSteps.push({ kind: 'complete', agent, round: line.round, files: line.files });
  }

  const openDispatch = (agent) => {
    const index = trace.findLastIndex((e) => e.event === 'dispatch' && e.agent === agent && e.round === round);
    const answered = trace.findLastIndex((e) => e.event === 'turn.completed' && e.agent === agent && e.round === round);
    return index > answered ? trace[index] : undefined;
  };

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
    // lastRound >= firstRound, so a reviewer never leaves on a round before its first.
    const leaving = active.filter((r) => r.lastRound <= round);
    const staying = active.filter((r) => !leaving.includes(r));
    const steps = leaving.map((r) => ({ kind: 'leave', agent: r.name, round, reason: 'rounds' }));
    if (staying.length > 0) return [...steps, { kind: 'start-round', round: round + 1, reviewers: staying.map((r) => r.name) }];
    const unanswered = [...files].filter(isReviewFile).filter((file) => {
      const [, number, name] = /^round-(\d+)-(.+)\.md$/.exec(file);
      return !files.has(responseFileOf(number, name));
    }).sort();
    return [...steps, { kind: 'stop', reason: 'no reviewer left', unanswered }];
  };

  const planStep = (roundNames) => {
    const prefix = 'round-' + round + '-response-';
    const present = [...files].filter((file) => file.startsWith(prefix)).sort();
    const missing = roundNames.map((name) => responseFileOf(round, name)).filter((file) => !files.has(file));
    const planner = loop.planner;
    if (!live(planner.session)) {
      if (exitIndex(planner.session) < 0) exitedSteps.push({ kind: 'exited', agent: 'planner', session: planner.session });
      return { kind: 'wait', agent: 'planner', round, why: 'exited' };
    }
    if (openDispatch('planner')) {
      return { kind: 'wait', agent: 'planner', round, why: 'turn', ...(present.length > 0 && { present, missing }) };
    }
    if (present.length > 0) {
      return { kind: 'blocked', round, why: 'the planner\'s answer stopped part-way: a response file exists and its ledger line does not', present, missing };
    }
    const reviewFiles = roundNames.flatMap((name) => roundLines.find((l) => l.kind === 'reviewed' && l.who === name).files);
    return { kind: 'dispatch-planner', round, files: reviewFiles };
  };

  const roundSteps = () => {
    const addressed = addressedLine(roundLines);
    if (addressed && committed !== null && !addressedLine(committed.filter((c) => c.round === round))) {
      return [{ kind: 'wait', agent: 'planner', round, why: 'commit' }];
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
const INPUT_GLYPH = { claude: /^❯ ?/, grok: /^ │ ❯ ?/, agy: /^> ?/ };
const FIRST_LINE_GLYPH = /^\s*[❯›>] ?/;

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
    const text = body.map((l, n) => {
      const t = withoutBorderCells(stripAnsi(textOutsideHint(l, harness)), harness);
      return n === 0 ? t.replace(FIRST_LINE_GLYPH, '') : t;
    }).join('\n');
    return { found: true, empty: text.trim() === '' };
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
    const text = body.map((l, n) => {
      const t = stripAnsi(textOutsideHint(l, 'codex'));
      return n === 0 ? t.replace(/^› ?/, '') : t;
    }).join('\n');
    return { found: true, empty: text.trim() === '' };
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

// /proc/<pid>/stat: the second field is the command name in parentheses and may hold spaces or ")".
export function procStat(text) {
  const rest = text.slice(text.lastIndexOf(')') + 2).split(' '); // rest[0] is field 3
  return { state: rest[0], ppid: +rest[1], pgrp: +rest[2], tpgid: +rest[5], start: rest[19] };
}
