// Stands in for one harness session (claude, codex, agy or grok) with no model, so the loop runs in a private tmux
// server. The test's wrapper scripts set FAKE_HARNESS and run this file with the real program's argv.
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { reviewDirOf } from '../scripts/review-loop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const harness = process.env.FAKE_HARNESS;
const session = process.env.REVIEW_LOOP_SESSION ?? 'author';
const agent = session === 'author' ? 'author' : session.replace(/-[0-9a-f]{8}$/, '');
const delayMs = Number(process.env.FAKE_DELAY_MS ?? 300);
const commitDelayMs = Number(process.env.FAKE_COMMIT_DELAY_MS ?? 0);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (entry) => appendFileSync(process.env.FAKE_LOG, JSON.stringify({ t: new Date().toISOString(), pane: process.env.TMUX_PANE ?? '', tmux: process.env.TMUX ?? '', ...entry }) + '\n');
const shellQuote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";

// The prompt history and the token counts of this session, in the files and the format of the real program.
// FAKE_TOKENS_<agent>=none writes neither; =prompts writes the prompt history alone.
const conversation = randomUUID();
const used = [];

const turnTokens = (round) => ({ newInput: 132000 * round, cachedInput: 2000000 * round, output: 15000 * round });
const appendJson = (file, ...entries) => {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, entries.map((entry) => JSON.stringify(entry) + '\n').join(''));
};
const varint = (number) => (number < 128 ? [number] : [(number % 128) + 128, ...varint(Math.floor(number / 128))]);
// A protobuf message leaves out a number that is 0.
const protobuf = (fields) => Buffer.concat(fields.map(([number, value]) => {
  if (value === 0) return Buffer.alloc(0);
  if (typeof value === 'number') return Buffer.from([...varint(number * 8), ...varint(value)]);
  return Buffer.concat([Buffer.from([...varint(number * 8 + 2), ...varint(value.length)]), value]);
}));
const FIXED_32 = Buffer.from([7 * 8 + 5, 0, 0, 128, 63]);

const PROMPT_FILES = {
  claude: (text) => appendJson(join(homedir(), '.claude', 'history.jsonl'), { display: text, pastedContents: {}, timestamp: Date.now(), sessionId: conversation }),
  codex: (text) => appendJson(join(homedir(), '.codex', 'history.jsonl'), { session_id: conversation, ts: Math.floor(Date.now() / 1000), text }),
  grok: (text) => appendJson(join(homedir(), '.grok', 'sessions', '%2Frepo', 'prompt_history.jsonl'), { timestamp: new Date().toISOString(), session_id: conversation, prompt: text, is_bash: false }),
  agy: (text) => withAgyDatabase((db) => {
    const seconds = Math.floor(Date.now() / 1000);
    const step = [[1, 14], [5, protobuf([[1, protobuf([[1, seconds]])]])], [19, protobuf([[2, Buffer.from(text)]])]];
    db.prepare('INSERT INTO steps (step_type, step_payload) VALUES (14, ?)').run(protobuf(step));
  }),
};

function withAgyDatabase(use) {
  const folder = join(homedir(), '.gemini', 'antigravity-cli', 'conversations');
  mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(join(folder, conversation + '.db'));
  db.exec('CREATE TABLE IF NOT EXISTS steps (idx INTEGER PRIMARY KEY, step_type INTEGER, step_payload BLOB); CREATE TABLE IF NOT EXISTS gen_metadata (idx INTEGER PRIMARY KEY, data BLOB)');
  use(db);
  db.close();
}

// A turn is a request of the main agent and a small one of a helper, which reads nothing from the cache.
const TOKEN_FILES = {
  claude(main, helper) {
    const folder = join(homedir(), '.claude', 'projects', '-repo');
    const line = (tokens) => ({
      type: 'assistant',
      message: { id: randomUUID(), usage: { input_tokens: 2, cache_creation_input_tokens: tokens.newInput - 2, cache_read_input_tokens: tokens.cachedInput, output_tokens: tokens.output } },
    });
    const [first, second] = [line(main), line(helper)];
    // Each content block of a message gets a line, and each line repeats the usage of the message.
    appendJson(join(folder, conversation + '.jsonl'), { type: 'user', message: { content: 'x' } }, first, first);
    appendJson(join(folder, conversation, 'subagents', 'agent-1.jsonl'), second, second);
  },
  codex(main, helper) {
    const startedAt = new Date().toLocaleString('sv-SE').replace(' ', 'T').replaceAll(':', '-');
    const folder = join(homedir(), '.codex', 'sessions', '2026', '12', '17');
    mkdirSync(folder, { recursive: true });
    const append = (id, tokens) => {
      const existing = readdirSync(folder).find((name) => name.endsWith(id + '.jsonl'));
      const file = join(folder, existing ?? 'rollout-' + startedAt + '-' + id + '.jsonl');
      if (!existing) appendJson(file, { type: 'session_meta', payload: { session_id: conversation, id } });
      const total = { input_tokens: tokens.newInput + tokens.cachedInput, cached_input_tokens: tokens.cachedInput, output_tokens: tokens.output };
      appendJson(file, { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total } } }, { type: 'event_msg', payload: { type: 'token_count', info: null } });
    };
    const totalOf = (list) => list.reduce((a, b) => ({ newInput: a.newInput + b.newInput, cachedInput: a.cachedInput + b.cachedInput, output: a.output + b.output }));
    append(conversation, totalOf(used.map((turn) => turn.main)));
    append('0' + conversation.slice(1, -1) + '0', totalOf(used.map((turn) => turn.helper)));
  },
  grok() {
    const session = { inputTokens: 0, cachedReadTokens: 0, cacheCreationTokens: 0, outputTokens: 0 };
    for (const { main, helper } of used) {
      for (const tokens of [main, helper]) {
        session.inputTokens += tokens.newInput + tokens.cachedInput;
        session.cachedReadTokens += tokens.cachedInput;
        session.outputTokens += tokens.output;
      }
    }
    const folder = join(homedir(), '.grok', 'agent-host', 'sessions', conversation);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'usage.json'), JSON.stringify({ sessionId: conversation, session }));
  },
  agy: (main, helper) => withAgyDatabase((db) => {
    for (const tokens of [main, helper]) {
      const usage = protobuf([[2, tokens.newInput], [3, tokens.output], [5, tokens.cachedInput]]);
      const request = Buffer.concat([FIXED_32, protobuf([[4, usage]])]);
      db.prepare('INSERT INTO gen_metadata (data) VALUES (?)').run(protobuf([[1, request]]));
    }
  }),
};

function recordTokens(text, round) {
  const mode = process.env['FAKE_TOKENS_' + agent];
  if (mode === 'none') return;
  PROMPT_FILES[harness](text);
  if (mode === 'prompts') return;
  const turn = turnTokens(round);
  const helper = { newInput: 1000, cachedInput: 0, output: 1000 };
  const main = { ...turn, newInput: turn.newInput - helper.newInput, output: turn.output - helper.output };
  used.push({ main, helper });
  TOKEN_FILES[harness](main, helper);
}

// A detached child that writes a review later, the way a harness's background command does.
if (process.argv[2] === '--background') {
  const job = JSON.parse(process.argv[3]);
  const timer = setTimeout(() => {
    writeReview(job.document, job.round, job.name);
    process.exit(0);
  }, 5000);
  process.on('SIGTERM', () => {
    clearTimeout(timer);
    if (job.slow) setTimeout(() => process.exit(0), Number(process.env.FAKE_SLOW_CHILD_MS ?? 5000));
    else process.exit(0);
  });
} else {
  runHarness();
}

function ledgerAppend(dir, document, line) {
  execFileSync('sh', ['-c', '[ -e "$1/ledger.md" ] || echo "# Review ledger: $2" >> "$1/ledger.md"; echo "- $(date \'+%Y-%m-%d %H:%M\') · $3" >> "$1/ledger.md"', 'sh', dir, basename(document), line]);
}

const reviewDirFor = (document) => reviewDirOf(document, new Set(readdirSync(dirname(document))));

function writeReview(document, round, name) {
  const dir = reviewDirFor(document);
  const severity = process.env['FAKE_SEVERITY_' + name] ?? 'medium';
  writeFileSync(join(dir, 'round-' + round + '-' + name + '.md'), '# Round ' + round + ' review of ' + basename(document) + '\n\n**Revise.**\n\nOpen severity: ' + severity + '\n');
  ledgerAppend(dir, document, 'round ' + round + ' · ' + name + ' · reviewed · round-' + round + '-' + name + '.md');
}

function runHarness() {
  process.title = harness;
  const captureName = harness === 'claude' ? 'planner' : harness;
  const glyph = { claude: '❯', codex: '›', agy: '>', grok: '❯' }[harness];
  const inputLine = { claude: /^❯/, codex: /^›/, agy: /^>/, grok: /^ │ ❯/ }[harness];
  const capture = readFileSync(join(here, 'captures', 'empty-box-' + captureName + '.ansi.txt'), 'utf8').split('\n');
  const plain = (text) => text.replace(/\x1b\[[0-9;:]*m/g, '');
  const inputIndex = capture.findLastIndex((line) => inputLine.test(plain(line)));
  const dialogCapture = readFileSync(join(here, 'captures', 'p3-permission-planner.ansi.txt'), 'utf8').split('\n');
  let buffer = '';
  // A dialog replaces the input box until the user types "y".
  let dialogAnswered = null;

  // Line wrap is off, so a 91-column capture does not wrap in a 90-column pane.
  const draw = () => {
    const rows = process.stdout.rows || 24;
    const screen = dialogAnswered ? dialogCapture : capture;
    const first = Math.max(0, screen.length - rows);
    let out = '\x1b[?7l\x1b[2J\x1b[H';
    let column = 1;
    screen.slice(first).forEach((raw, i) => {
      let line = raw;
      if (!dialogAnswered && first + i === inputIndex) {
        const head = raw.slice(0, raw.indexOf(glyph) + glyph.length);
        line = buffer === '' ? raw : head + '\x1b[0m ' + buffer;
        column = plain(head).length + 2 + buffer.length;
      }
      out += '\x1b[' + (i + 1) + ';1H' + line + '\x1b[0m\x1b[K';
    });
    process.stdout.write(out + '\x1b[' + (dialogAnswered ? screen.length - first : inputIndex - first + 1) + ';' + column + 'H');
  };

  const askDialog = () => {
    if (process.env['FAKE_DIALOG_' + agent] !== '1') return Promise.resolve();
    return new Promise((resolve) => {
      dialogAnswered = resolve;
      draw();
    });
  };

  const runShell = (command) => {
    const child = spawn('sh', ['-c', command], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => log({ kind: 'run', command, code, stdout, stderr }));
  };

  const answerFeedbackGive = async (text) => {
    const [, document, round, name] = /\x60([^\x60]+)\x60\.? Round (\d+)\. Your reviewer name is \x60([^\x60]+)\x60\./.exec(text);
    recordTokens(text, Number(round));
    if (process.env['FAKE_BACKGROUND_' + agent] === '1') {
      const job = { document, round, name, slow: process.env['FAKE_SLOW_CHILD_' + agent] === '1' };
      spawn(process.execPath, [fileURLToPath(import.meta.url), '--background', JSON.stringify(job)], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    await askDialog();
    await sleep(delayMs);
    writeReview(document, round, name);
  };

  const answerFeedbackGet = async (text) => {
    const document = /feedback-get skill on \x60([^\x60]+)\x60/.exec(text)[1];
    const reviews = text.match(/round-\d+-[a-z0-9-]+\.md/g);
    const round = /^round-(\d+)-/.exec(reviews[0])[1];
    const dir = reviewDirFor(document);
    const sessionFolder = dirname(dir);
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
    let root = null;
    try {
      root = git('-C', sessionFolder, 'rev-parse', '--show-toplevel').trim();
      git('-C', root + '/..', 'rev-parse', '--show-toplevel');
    } catch {
      root = null;
    }
    const topic = basename(sessionFolder).replace(/^\d{4}-\d\d-\d\d-/, '');
    const commit = (message) => {
      if (root === null || git('-C', root, 'status', '--porcelain', '--', sessionFolder).trim() === '') return;
      git('-C', root, 'add', '-A', '--', sessionFolder);
      git('-C', root, 'commit', '-q', '-m', message, '--', sessionFolder);
    };
    commit(topic + ': round ' + round + ' reviews');
    const responses = [];
    for (const review of reviews) {
      await sleep(delayMs);
      const response = review.replace(/^round-(\d+)-/, 'round-$1-response-');
      writeFileSync(join(dir, response), '# Round ' + round + ' response\n\n**Accepted.**\n');
      responses.push(response);
      if (process.env.FAKE_AUTHOR_EXIT_AFTER_FIRST === '1') process.exit(0);
    }
    ledgerAppend(dir, document, 'round ' + round + ' · author · feedback addressed · ' + responses.join(', '));
    await sleep(commitDelayMs);
    await askDialog();
    commit(topic + ': round ' + round + ' responses');
  };

  const handle = async (text) => {
    log({ session, pid: process.pid, text });
    if (text.startsWith('!')) {
      runShell(text.slice(1));
    } else if (text.startsWith('/review-loop ')) {
      runShell(shellQuote(process.execPath) + ' ' + shellQuote(join(here, '..', 'scripts', 'review-loop.mjs')) + ' start ' + text.slice('/review-loop '.length));
    } else if (/feedback-give/.test(text)) {
      await answerFeedbackGive(text);
    } else if (/feedback-get/.test(text)) {
      await answerFeedbackGet(text);
    }
    draw();
  };

  const args = process.argv.slice(2);
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (['--resume', '--model', '--effort', '-m', '-c'].includes(args[i])) i++;
    else if (args[i] !== '-i') rest.push(args[i]);
  }
  log({ session, pid: process.pid, argv: args });

  const slowExit = process.env['FAKE_SLOW_EXIT_' + agent] === '1';
  let exitTimer;
  process.on('SIGTERM', () => {
    if (!slowExit) process.exit(0);
    exitTimer ??= setTimeout(() => process.exit(3), Number(process.env.FAKE_SLOW_EXIT_MS ?? 3000));
  });
  process.stdout.on('resize', draw);
  process.on('SIGCONT', () => {
    // The shell resets the terminal while this process is stopped.
    process.stdin.setRawMode(true);
    draw();
  });

  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  process.stdin.on('end', () => process.exit(0));
  process.stdin.on('data', (chunk) => {
    for (const key of chunk) {
      if (dialogAnswered) {
        if (key === 'y') {
          dialogAnswered();
          dialogAnswered = null;
        }
        continue;
      }
      if (key === '\r' || key === '\n') {
        const text = buffer;
        buffer = '';
        if (text !== '') handle(text);
      } else if (key === '\x15') {
        buffer = '';
      } else if (key === '\x7f') {
        buffer = buffer.slice(0, -1);
      } else if (key === '\x1b') {
        log({ session, pid: process.pid, key: 'Escape' });
      } else if (key === '\x1a') {
        process.stdin.setRawMode(false);
        process.kill(process.pid, 'SIGTSTP');
      } else if (key >= ' ') {
        buffer += key;
      }
    }
    draw();
  });
  draw();
  if (rest.length > 0) handle(rest.at(-1));
}
