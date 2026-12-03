#!/usr/bin/env node
// Planchette promises that files never leave the browser. This check fails if a network API sneaks into
// the decoding engine or the format handlers. Used by a Kiro hook and by CI.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src/core', 'src/formats', 'src/possess', 'tools'];
const FORBIDDEN = [/\bfetch\s*\(/, /XMLHttpRequest/, /navigator\.sendBeacon/, /new\s+WebSocket/, /new\s+EventSource/, /importScripts\s*\(/];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (path.endsWith('.ts')) yield path;
  }
}

const problems = [];
for (const root of ROOTS) {
  for (const file of files(root)) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (FORBIDDEN.some((re) => re.test(line))) problems.push(`${file}:${i + 1}: ${line.trim()}`);
      });
  }
}

if (problems.length) {
  console.error('Privacy check failed – network APIs found in the decoding engine:\n' + problems.join('\n'));
  process.exit(2);
}
console.log(`Privacy check passed: no network APIs in ${ROOTS.join(', ')}.`);
