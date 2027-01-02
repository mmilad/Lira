import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkNocheckRatchet, listNocheckFiles} from '../../tools/ts-nocheck-ratchet.mts';

test('authored @ts-nocheck files match the recorded ratchet baseline', () => {
  const result = checkNocheckRatchet();
  assert.equal(result.count, listNocheckFiles().length);
  assert.equal(result.files.length, result.count);
  if (result.previous !== null) assert.ok(result.count <= result.previous);
});

test('ratchet refuses a new @ts-nocheck file and a stale recorded count', () => {
  const root = mkdtempSync(join(tmpdir(), 'lira-nocheck-'));
  try {
    mkdirSync(join(root, 'docs/planning'), {recursive: true});
    mkdirSync(join(root, 'tools'), {recursive: true});
    writeFileSync(join(root, 'docs/planning/ts-nocheck-baseline.json'), JSON.stringify({count: 0, files: []}));
    writeFileSync(join(root, 'tools/sample.mts'), '// @ts-nocheck\nexport const n = 1;\n');
    assert.throws(() => checkNocheckRatchet(root), /differ from the recorded baseline/);
    writeFileSync(join(root, 'docs/planning/ts-nocheck-baseline.json'), JSON.stringify({count: 1, files: ['tools/sample.mts']}));
    assert.equal(checkNocheckRatchet(root).count, 1);
    writeFileSync(join(root, 'tools/sample.mts'), 'export const n = 1;\n');
    assert.throws(() => checkNocheckRatchet(root), /differ from the recorded baseline/);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
