// Shared admission facts do not share reporting policy: the virtual
// declaration resolver visits admitted names sequentially while the native
// comparator reports full-map collisions even for otherwise refused keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProject,compareNativeImports} from '@mmilad/lira/typescript';
import {resolveProject as portableProject} from '@mmilad/lira';

const resolution='NodeNext-declarations',compiler={module:'NodeNext',moduleResolution:'NodeNext',target:'ES2022',strict:true};
const stmt='export const x=1;';
const virtual=files=>resolveProject({files,resolution}),native=(files,strict=true)=>compareNativeImports({files,compiler,...(strict?{resolution}:{})});
const facts=out=>out.issues.map(({code,file,message})=>[code,file,message]);

test('invalid and file-directory collision observations retain each original wrapper order and scope',()=>{
  const files={'x.ts':false,'X.ts/y.ts':stmt,'x.ts/z.ts':stmt};
  assert.deepEqual(facts(virtual(files)),[
    ['project-path-collision','X.ts/y.ts','X.ts is both a file and directory.'],
    ['invalid-project-path','x.ts','A project source must be a string.'],
    ['project-path-collision','x.ts/z.ts','x.ts and X.ts differ only by letter case.'],
    ['project-path-collision','x.ts/z.ts','x.ts is both a file and directory.'],
  ]);
  assert.deepEqual(facts(native(files)),[
    ['invalid-native-source','x.ts','x.ts must have a string source.'],
    ['path-collision','X.ts/y.ts','X.ts/y.ts needs X.ts as a directory, but x.ts is a file.'],
    ['path-collision','X.ts/y.ts','X.ts/y.ts is under X.ts, which differs from x.ts only by letter case.'],
    ['path-collision','x.ts/z.ts','x.ts/z.ts needs x.ts as a directory, but x.ts is a file.'],
    ['path-collision','x.ts/z.ts','x.ts/z.ts is under x.ts, which differs from X.ts only by letter case.'],
  ]);
  assert.deepEqual(facts(native(files,false)),facts(native(files)));
  for(const read of [virtual,native])assert.deepEqual(facts(read(Object.fromEntries(Object.entries(files).reverse()))),facts(read(files)));
  assert.deepEqual(virtual(files).links,[]);assert.deepEqual(native(files).bindings,[]);
});
test('NFC and malformed prefixes do not gain resolution, but native full-map collision facts remain observable',()=>{
  const files={'a./bad.ts':stmt,'A./good.ts':stmt,'a.':false};
  assert.deepEqual(facts(virtual(files)).map(([code,file])=>[code,file]),[
    ['invalid-project-path','A./good.ts'],['invalid-project-path','a.'],['invalid-project-path','a./bad.ts']
  ]);
  assert.deepEqual(facts(native(files)),[
    ['invalid-native-path','A./good.ts','"A./good.ts" has an empty, dot or trailing-dot segment.'],
    ['invalid-native-path','a.','"a." has an empty, dot or trailing-dot segment.'],
    ['invalid-native-path','a./bad.ts','"a./bad.ts" has an empty, dot or trailing-dot segment.'],
    ['path-collision','A./good.ts','A./good.ts needs A. as a directory, but a. is a file.'],
    ['path-collision','A./good.ts','A./good.ts is under A., which differs from a. only by letter case.'],
    ['path-collision','a./bad.ts','a./bad.ts needs a. as a directory, but a. is a file.'],
    ['path-collision','a./bad.ts','a./bad.ts is under a., which differs from A. only by letter case.'],
  ]);
  const decomposed='e\u0301/../a.ts',input={[decomposed]:stmt};
  assert.deepEqual(facts(native(input)),[['path-not-canonical',decomposed,JSON.stringify(decomposed)+' is not NFC-normalized.']]);
  assert.deepEqual(facts(virtual(input)),[['invalid-project-path',decomposed,'NodeNext requires canonical project-relative POSIX paths.']]);
  assert.deepEqual(native({'\u00e9.ts':stmt}).issues,[]);
});
test('package object and type admission remain distinct across declaration and legacy modes',()=>{
  const files={'app.mts':'import {read} from "./dep.mjs";export const y=read(2);','dep.d.mts':'export declare function read(x:number):number;','package.json':'{"type":"weird"}'};
  assert.deepEqual(facts(virtual(files)),[['invalid-project-package','package.json','NodeNext package metadata must be a JSON object; type, if present, must be module or commonjs.']]);
  assert.deepEqual(facts(native(files)),[['invalid-package-json','package.json','package.json type must be module or commonjs in declaration resolution mode.']]);
  assert.equal(native(files,false).status,'measured');
  assert.equal(portableProject({files,resolution}).issues[0].code,'unsupported-project-resolution');
  for(const bad of ['[]','null','"object"','{']){
    const invalid={...files,'package.json':bad};
    assert.equal(native(invalid,false).status,'refused');
    assert.deepEqual(facts(native(invalid)),[['invalid-package-json','package.json','package.json must be a JSON object.']]);
    assert.deepEqual(facts(virtual(invalid)),[['invalid-project-package','package.json','NodeNext package metadata must be a JSON object; type, if present, must be module or commonjs.']]);
  }
  for(const good of ['{}','{"type":"module"}','{"type":"commonjs"}']){
    const valid={...files,'package.json':good},result=native(valid);
    assert.equal(result.status,'measured');assert.deepEqual(result.diagnostics,[]);assert.deepEqual(result.omissions,[]);
    const [binding]=result.bindings;assert.equal(binding.status,'verified');assert.equal(binding.relation,'exact');
    assert.deepEqual(binding.matched,{file:'dep.d.mts',start:0,end:valid['dep.d.mts'].length});
    assert.equal(binding.virtual.declaration.start,binding.matched.start);assert.equal(binding.virtual.declaration.end,binding.matched.end);
  }
});
