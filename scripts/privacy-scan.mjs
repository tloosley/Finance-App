// Stops private figures reaching the public repo or site.
//   node scripts/privacy-scan.mjs            tracked + staged files, history, dist/
//   node scripts/privacy-scan.mjs --url URL  also every file the live site serves
// The figures live in /private/privacy-terms.json (written by extract-setup.py), never here.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const termsFile = join(root, 'private/privacy-terms.json');
if (!existsSync(termsFile)) {
  console.error('Privacy scan: /private/privacy-terms.json is missing. Run npm run setup:extract first. Stopping.');
  process.exit(2);
}
const { terms, monthly, deal } = JSON.parse(readFileSync(termsFile, 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 29 });
const escape = (t) => t.replace(/[.\\]/g, '\\$&');
const token = (t) => new RegExp(`(?<![\\d.])${escape(t).replace(/^0/, '0?')}0*(?![\\d]|\\.\\d)`);
const all = terms.map((t) => [t, token(t)]);
// Three-digit figures collide with library code, so built files are checked for the longer ones.
const long = all.filter(([t]) => t.replace('.', '').length >= 4);
const personal = [
  ['monthly amount', new RegExp(`(?:£|monthlyGbp\\D{0,4}|monthly\\D{0,12})${escape(monthly)}(?!\\d)`, 'i')],
  ['deal split', new RegExp(`(?<![\\d.])0?${escape(deal.replace(/^0/, ''))}(?!\\d)|${Math.round(deal * 100)}\\s*/\\s*${100 - Math.round(deal * 100)}`)],
];
const hits = [];

function scan(where, text, rules) {
  text.split('\n').forEach((line, i) => {
    const plain = line.replace(/(?<=\d)[,_](?=\d{3})/g, '');
    for (const [name, rule] of rules) {
      const m = rule.exec(plain);
      if (m) hits.push(`${where}:${i + 1}  [${name}]  …${plain.slice(Math.max(0, m.index - 30), m.index + 30).trim()}…`);
    }
  });
}
const isText = (f) => /\.(ts|tsx|js|mjs|json|css|html|md|yml|yaml|svg|txt|webmanifest|py|sh|map)$/i.test(f) || !/\.\w+$/.test(f);
const isLock = (f) => f.endsWith('package-lock.json');

const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
for (const f of files) {
  if (/\.xlsx?$/i.test(f) || f.startsWith('private/') || /my-setup.*\.json$/.test(f)) hits.push(`${f}  [private file]`);
  else if (isText(f) && !isLock(f) && existsSync(join(root, f))) scan(f, readFileSync(join(root, f), 'utf8'), [...all, ...personal]);
}

const log = git('log', '-p', '--all', '--no-color', '--', '.', ':(exclude)package-lock.json')
  // Drop git's own line positions ("@@ -12,7 +12,7 @@"), which are not file content. The rest of the line is still scanned.
  .replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/gm, '@@');
scan('git history', log, [...all, ...personal]);
for (const f of git('log', '--all', '--name-only', '--format=').split('\n')) {
  if (/\.xlsx?$/i.test(f) || f.startsWith('private/') || /my-setup.*\.json$/.test(f)) hits.push(`git history: ${f}  [private file]`);
}

const built = [];
const walk = (dir) => readdirSync(dir).forEach((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) walk(p); else if (isText(n)) built.push(p);
});
if (existsSync(join(root, 'dist'))) walk(join(root, 'dist'));
for (const p of built) scan(p.slice(root.length), readFileSync(p, 'utf8'), [...long, ...personal]);

const urlAt = process.argv.indexOf('--url');
let live = 0;
if (urlAt > 0) {
  const base = process.argv[urlAt + 1];
  const names = new Set(['', 'index.html', ...built.map((p) => p.slice(join(root, 'dist/').length))]);
  for (const n of names) {
    const r = await fetch(new URL(n, base));
    if (r.ok) { live++; scan(`live ${n || '/'}`, await r.text(), [...long, ...personal]); }
  }
}
if (hits.length) {
  console.error(`Privacy scan: ${hits.length} possible private figure(s). Stopping.\n` + [...new Set(hits)].slice(0, 60).join('\n'));
  process.exit(1);
}
console.log(`Privacy scan clean: ${files.length} repo files, full git history, ${built.length} built files${urlAt > 0 ? `, ${live} live files` : ''}, ${terms.length + 2} private figures.`);
