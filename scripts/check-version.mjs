// Every pull request must raise the version shown in the app.
// Run in CI on branches: compares package.json here with the one on main.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function isNewer(here, there) {
  const [a, b] = [here, there].map((v) => v.split('.').map(Number));
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  git('fetch', '--quiet', '--depth=1', 'origin', 'main');
  // Price updates land on main by themselves and are not a change to the app.
  const changed = git('diff', '--name-only', 'FETCH_HEAD', '--', '.', ':!public/prices.json').trim();
  const here = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const there = JSON.parse(git('show', 'FETCH_HEAD:package.json')).version;
  if (changed && !isNewer(here, there)) {
    console.error(`Raise the version: this is ${here} and main is ${there}. Run: npm version minor --no-git-tag-version`);
    process.exit(1);
  }
  console.log(changed ? `Version ${there} -> ${here}` : 'No change to the app');
}
