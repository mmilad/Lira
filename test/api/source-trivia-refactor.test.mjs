// LIRA-154: compatibility of the extracted TypeScript source-trivia owner.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as importer from '../../tools/bidirectional/import.mjs';
import { sourceDirectives, directivePlan } from '../../tools/bidirectional/ts-source-trivia.mjs';
import { compileUnit } from '../../tools/bidirectional/compiler.mjs';
import { kindName } from '../../tools/bidirectional/ts-syntax-kind.mjs';
import { ts } from '../../tools/bidirectional/platform.mjs';

test('source trivia extraction preserves legacy reexports and exact UTF-16 directive ranges and owners',()=>{
  assert.deepEqual(Object.keys(importer),['directivePlan','importTypeScript','sourceDirectives']);
  assert.equal(importer.sourceDirectives,sourceDirectives);
  assert.equal(importer.directivePlan,directivePlan);
  assert.equal(kindName(ts.SyntaxKind.VariableStatement),'VariableStatement');
  const source='const astral = "😀";\r\nexport function f(){\r\n  // @ts-ignore\r\n\r\n  // comment\r\n  return missing;\r\n}\r\n//# sourceMappingURL=f.js.map';
  const {file}=compileUnit(source);
  const directives=sourceDirectives(file);
  assert.deepEqual(directives,[{directive:'ts-ignore',kind:'SingleLineCommentTrivia',start:46,end:59},{directive:'source-map',kind:'SingleLineCommentTrivia',start:99,end:128}]);
  assert.deepEqual(directives.map(d=>source.slice(d.start,d.end)),['// @ts-ignore','//# sourceMappingURL=f.js.map']);
  const plan=directivePlan(file);
  assert.deepEqual([...plan.keep],[file.statements[1]]);
  assert.deepEqual(plan.accepted,[{...directives[0],statement:1}]);
  assert.deepEqual(plan.refused,[{...directives[1],message:'A source map comment cannot be kept in its position; source directives are outside the supported TypeScript subset'}]);
  const result=importer.importTypeScript(source);
  assert.equal(result.ir,null);
  assert.deepEqual(result.errors,[{code:'unsupported',kind:'SingleLineCommentTrivia',message:plan.refused[0].message,start:99,end:128}]);
});
