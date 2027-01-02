// Counts authored files that carry a // @ts-nocheck directive.
// The recorded baseline may not grow. A removal must lower the recorded count.
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BASELINE = 'docs/planning/ts-nocheck-baseline.json';
const SKIP = new Set(['.git', 'node_modules', '.pack', 'dist']);
const EXT = new Set(['.mts', '.mjs', '.ts', '.js']);
const DIRECTIVE = /^\s*\/\/\s*@ts-nocheck(?:\s|$)/;

type Baseline = {count: number; files: string[]};

function fail(message: string): never {
  throw Error(message);
}

function walk(root: string, dir: string, found: string[]) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      walk(root, path, found);
      continue;
    }
    const ext = name.slice(name.lastIndexOf('.'));
    if (!EXT.has(ext)) continue;
    const lines = readFileSync(path, 'utf8').split(/\r?\n/);
    if (lines.some((line) => DIRECTIVE.test(line))) found.push(relative(root, path).split(sep).join('/'));
  }
}

export function listNocheckFiles(root = ROOT): string[] {
  const found: string[] = [];
  walk(root, root, found);
  return found.sort();
}

function readBaseline(root: string): Baseline {
  const parsed = JSON.parse(readFileSync(join(root, BASELINE), 'utf8')) as Baseline;
  if (!Number.isSafeInteger(parsed.count) || parsed.count < 0 || !Array.isArray(parsed.files)) fail('Invalid @ts-nocheck baseline');
  if (parsed.files.some((file) => typeof file !== 'string') || new Set(parsed.files).size !== parsed.files.length) fail('Invalid @ts-nocheck baseline file list');
  if (parsed.count !== parsed.files.length) fail('@ts-nocheck baseline count does not match its file list');
  const sorted = [...parsed.files].sort();
  if (sorted.some((file, index) => file !== parsed.files[index])) fail('@ts-nocheck baseline file list must be sorted');
  return parsed;
}

function baseCount(root: string): number | null {
  const shown = spawnSync('git', ['show', `origin/ts-source:${BASELINE}`], {cwd: root, encoding: 'utf8'});
  if (shown.status !== 0) return null;
  const parsed = JSON.parse(shown.stdout) as Baseline;
  if (!Number.isSafeInteger(parsed.count) || parsed.count < 0) fail('Invalid @ts-nocheck baseline on origin/ts-source');
  return parsed.count;
}

export function checkNocheckRatchet(root = ROOT) {
  const baseline = readBaseline(root);
  const actual = listNocheckFiles(root);
  if (actual.length !== baseline.count || actual.some((file, index) => file !== baseline.files[index])) {
    fail(`@ts-nocheck files differ from the recorded baseline: actual ${actual.length}, recorded ${baseline.count}`);
  }
  const previous = baseCount(root);
  if (previous !== null && baseline.count > previous) {
    fail(`@ts-nocheck count rose from ${previous} to ${baseline.count}`);
  }
  return {count: baseline.count, files: actual, previous};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = checkNocheckRatchet();
    console.log(`@ts-nocheck files: ${result.count}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
