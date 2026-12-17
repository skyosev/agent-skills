// Stands in for one harness session (claude, codex, agy or grok) with no model, so the loop runs in a private tmux
// server. The test's wrapper scripts set FAKE_HARNESS and run this file with the real program's argv.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewDirOf } from '../scripts/review-loop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const harness = process.env.FAKE_HARNESS;
const session = process.env.REVIEW_LOOP_SESSION ?? 'planner';
const agent = session === 'planner' ? 'planner' : session.replace(/-[0-9a-f]{8}$/, '');
const delayMs = Number(process.env.FAKE_DELAY_MS ?? 300);
const commitDelayMs = Number(process.env.FAKE_COMMIT_DELAY_MS ?? 0);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (entry) => appendFileSync(process.env.FAKE_LOG, JSON.stringify({ t: new Date().toISOString(), pane: process.env.TMUX_PANE ?? '', tmux: process.env.TMUX ?? '', ...entry }) + '\n');
const shellQuote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";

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
      if (process.env.FAKE_PLANNER_EXIT_AFTER_FIRST === '1') process.exit(0);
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
    else if (!['--fork-session', '-i'].includes(args[i])) rest.push(args[i]);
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
