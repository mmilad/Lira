// LIRA-281: exact native unknown-typed identifier catch and previous
// reader documents captured on the actual shared published baseline.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit} from '../../tools/bidirectional/index.mjs';
import {nativeUnknownCatchReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,rawAst,assertDiagnosticIdentity,exactNodeAt,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const source="function fetch(x:number):number{return x;}\nfunction recover(e:unknown):number{return 0;}\nfunction cleanup():void{}\nexport function run(x:number):number {try{return fetch(x);}catch(e:unknown){return recover(e);}finally{cleanup();}}\n";
const untyped=source.replace("catch(e:unknown)","catch(e)");
const combined=source+"export function untyped(x:number):number {try{return fetch(x);}catch(e){return recover(e);}finally{cleanup();}}\n";
const historical=[
  ["typed", "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"opaque\",\n            \"language\": \"ts\",\n            \"syntax\": \"TryStatement\",\n            \"text\": \"try{return fetch(x);}catch(e:unknown){return recover(e);}finally{cleanup();}\"\n          }\n        ]\n      }\n    ]\n  }\n}", "1881cab965b630ea3bc08b5ee181e2f9728c63b78c1c8a960a965ad1a8603eff", "1361723a90874f4e7f87bef3ea32f3e1c3cef8b126249cb812ee484c67566769"],
  ["typed", "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"opaque\",\n            \"language\": \"ts\",\n            \"syntax\": \"TryStatement\",\n            \"text\": \"try{return fetch(x);}catch(e:unknown){return recover(e);}finally{cleanup();}\"\n          }\n        ]\n      }\n    ]\n  }\n}", "2061e52102f5a91c5aacd05cd1ac272db4d4229cdf9c5a88197065cd073b5b9e", "1361723a90874f4e7f87bef3ea32f3e1c3cef8b126249cb812ee484c67566769"],
  ["untyped", "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"try\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"fetch\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ],\n            \"catch\": {\n              \"name\": \"e\",\n              \"body\": [\n                {\n                  \"op\": \"return\",\n                  \"value\": {\n                    \"kind\": \"call\",\n                    \"callee\": {\n                      \"kind\": \"ref\",\n                      \"name\": \"recover\"\n                    },\n                    \"args\": [\n                      {\n                        \"kind\": \"ref\",\n                        \"name\": \"e\"\n                      }\n                    ]\n                  }\n                }\n              ]\n            },\n            \"finally\": [\n              {\n                \"op\": \"call\",\n                \"callee\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"cleanup\"\n                },\n                \"args\": []\n              }\n            ]\n          }\n        ]\n      }\n    ]\n  }\n}", "9717c68dd6e646f905c21320621c332d611ec3109774e2ba437c6d06a63d47c0", "3962b559cfc56b40d916409661e3fc484028849a4e532539db57d688fa2b265d"],
  ["untyped", "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"try\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"fetch\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ],\n            \"catch\": {\n              \"name\": \"e\",\n              \"body\": [\n                {\n                  \"op\": \"return\",\n                  \"value\": {\n                    \"kind\": \"call\",\n                    \"callee\": {\n                      \"kind\": \"ref\",\n                      \"name\": \"recover\"\n                    },\n                    \"args\": [\n                      {\n                        \"kind\": \"ref\",\n                        \"name\": \"e\"\n                      }\n                    ]\n                  }\n                }\n              ]\n            },\n            \"finally\": [\n              {\n                \"op\": \"call\",\n                \"callee\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"cleanup\"\n                },\n                \"args\": []\n              }\n            ]\n          }\n        ]\n      }\n    ]\n  }\n}", "d7bb48ebb89e164f8c5877d00f4383b108fd26b71e9302b83dc3e1d57b260cf6", "3962b559cfc56b40d916409661e3fc484028849a4e532539db57d688fa2b265d"],
  ["combined", "{\n  \"version\": 2,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\"\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"opaque\",\n            \"language\": \"ts\",\n            \"syntax\": \"TryStatement\",\n            \"text\": \"try{return fetch(x);}catch(e:unknown){return recover(e);}finally{cleanup();}\"\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"untyped\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"try\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"fetch\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ],\n            \"catch\": {\n              \"name\": \"e\",\n              \"body\": [\n                {\n                  \"op\": \"return\",\n                  \"value\": {\n                    \"kind\": \"call\",\n                    \"callee\": {\n                      \"kind\": \"ref\",\n                      \"name\": \"recover\"\n                    },\n                    \"args\": [\n                      {\n                        \"kind\": \"ref\",\n                        \"name\": \"e\"\n                      }\n                    ]\n                  }\n                }\n              ]\n            },\n            \"finally\": [\n              {\n                \"op\": \"call\",\n                \"callee\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"cleanup\"\n                },\n                \"args\": []\n              }\n            ]\n          }\n        ]\n      }\n    ]\n  }\n}", "8da7fbff5689870accc6c85bc3dcce1a2400986409802b7ecf1864813c346539", "b9b0ce34a245e5f84957d13f44b2446f73430f435fbf570471d96bb4508eaacb"],
  ["combined", "{\n  \"version\": 3,\n  \"ir\": {\n    \"module\": {\n      \"op\": \"module\",\n      \"name\": \"input\",\n      \"sourceKind\": \"module\",\n      \"tsTrivia\": {\n        \"kind\": \"ts.trivia\",\n        \"gaps\": [],\n        \"covered\": []\n      }\n    },\n    \"body\": [\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"fetch\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"ref\",\n              \"name\": \"x\"\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"recover\",\n        \"modifiers\": {},\n        \"params\": [\n          {\n            \"name\": \"e\",\n            \"type\": {\n              \"kind\": \"ts.unknown\"\n            }\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"return\",\n            \"value\": {\n              \"kind\": \"literal\",\n              \"type\": \"number\",\n              \"value\": 0\n            }\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"cleanup\",\n        \"modifiers\": {},\n        \"params\": [],\n        \"returns\": \"void\",\n        \"body\": []\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"run\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"opaque\",\n            \"language\": \"ts\",\n            \"syntax\": \"TryStatement\",\n            \"text\": \"try{return fetch(x);}catch(e:unknown){return recover(e);}finally{cleanup();}\"\n          }\n        ]\n      },\n      {\n        \"op\": \"define\",\n        \"kind\": \"function\",\n        \"name\": \"untyped\",\n        \"modifiers\": {\n          \"export\": true\n        },\n        \"params\": [\n          {\n            \"name\": \"x\",\n            \"type\": \"number\"\n          }\n        ],\n        \"returns\": \"number\",\n        \"body\": [\n          {\n            \"op\": \"try\",\n            \"body\": [\n              {\n                \"op\": \"return\",\n                \"value\": {\n                  \"kind\": \"call\",\n                  \"callee\": {\n                    \"kind\": \"ref\",\n                    \"name\": \"fetch\"\n                  },\n                  \"args\": [\n                    {\n                      \"kind\": \"ref\",\n                      \"name\": \"x\"\n                    }\n                  ]\n                }\n              }\n            ],\n            \"catch\": {\n              \"name\": \"e\",\n              \"body\": [\n                {\n                  \"op\": \"return\",\n                  \"value\": {\n                    \"kind\": \"call\",\n                    \"callee\": {\n                      \"kind\": \"ref\",\n                      \"name\": \"recover\"\n                    },\n                    \"args\": [\n                      {\n                        \"kind\": \"ref\",\n                        \"name\": \"e\"\n                      }\n                    ]\n                  }\n                }\n              ]\n            },\n            \"finally\": [\n              {\n                \"op\": \"call\",\n                \"callee\": {\n                  \"kind\": \"ref\",\n                  \"name\": \"cleanup\"\n                },\n                \"args\": []\n              }\n            ]\n          }\n        ]\n      }\n    ]\n  }\n}", "ff8a3d287c02fdfb427cfae359c8bc94db0104f6851dd9e60b899b3423d420cd", "b9b0ce34a245e5f84957d13f44b2446f73430f435fbf570471d96bb4508eaacb"]
];
const sha=s=>createHash('sha256').update(s).digest('hex');
const checked=doc=>convert({from:'json',source:doc},{target:['json','ts'],sourceMap:true});
const codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const range=(start,end)=>({start,end});
const root='/body/3/body/0',binder=root+'/catch';
const links=[
  ['/body/0/body/0/value','x','/body/0/params/0'],
  [root+'/body/0/value/callee','fetch','/body/0'],
  [root+'/body/0/value/args/0','x','/body/3/params/0'],
  [binder+'/body/0/value/callee','recover','/body/1'],
  [binder+'/body/0/value/args/0','e',binder],
  [root+'/finally/0/callee','cleanup','/body/2'],
].map(([at,name,binding])=>({at,name,binding,capture:false}));
const scopeRanges=[
  [root,153,229,200,307],
  [binder,180,189,238,248],
  [binder+'/type',182,189,241,248],
  [root+'/body/0/value',164,172,217,225],
  [binder+'/body/0/value',198,208,263,273],
  [binder+'/body/0/value/args/0',206,207,271,272],
  [root+'/finally/0',218,228,293,303],
];
const registered=createLira({plugins:[typescript]});
function compiler(text,generated){
  const u=compileAuthored(text,CHECK_MODE);
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const spans=generated?[[200,307],[231,278],[238,248],[238,239],[241,248],[271,272]]:
    [[153,229],[174,210],[180,189],[180,181],[182,189],[206,207]];
  const [whole,clause,decl,name,annotation,use]=spans.map(([a,b])=>range(a,b));
  const tr=exactNodeAt(u,whole,ts.isTryStatement);
  const c=exactNodeAt(u,clause,ts.isCatchClause);assert.equal(tr.catchClause,c);
  const d=exactNodeAt(u,decl,ts.isVariableDeclaration);assert.equal(c.variableDeclaration,d);
  const id=exactNodeAt(u,name,ts.isIdentifier);assert.equal(d.name,id);
  assert.equal(d.type,exactNodeAt(u,annotation,n=>n.kind===ts.SyntaxKind.UnknownKeyword));
  const sym=u.checker.getSymbolAtLocation(id);assert.deepEqual(sym.declarations,[d]);assert.equal(sym.valueDeclaration,d);
  assertDeclaration(u,exactNodeAt(u,use,ts.isIdentifier),ts.SyntaxKind.VariableDeclaration,decl);
  return u;
}
const runtimeSource='export function run(work:()=>number,recover:(e:unknown)=>number,cleanup:()=>void):number {try{return work();}catch(e:unknown){return recover(e);}finally{cleanup();}}\n';
function runTrace(text,mode){
  const {run}=executeAuthored(text,mode),sentinel={},trace=[];
  const work=()=>{trace.push('work');return 7;};
  const failing=()=>{trace.push('work');throw sentinel;};
  const cleanup=()=>trace.push('finally');
  const recover=e=>{trace.push(e===sentinel?'same':'wrong');return 8;};
  const normal=run(work,recover,cleanup);const a=trace.splice(0);
  const recovered=run(failing,recover,cleanup);const b=trace.splice(0);
  let rethrow=false,override=false;
  try{run(failing,e=>{trace.push(e===sentinel?'same':'wrong');throw e;},cleanup);}catch(e){rethrow=e===sentinel;}
  const c=trace.splice(0);
  try{run(work,recover,()=>{trace.push('finally');throw sentinel;});}catch(e){override=e===sentinel;}
  return [normal,a,recovered,b,rethrow,c,override,trace];
}
const expectedTrace=[7,['work','finally'],8,['work','same','finally'],true,['work','same','finally'],true,['work','finally']];
test('one ordinary unknown-typed catch keeps native binding and local links while historical checked catches replay',()=>{
  const original=compiler(source,false);
  for(const [index,options] of [{},{sourceTrivia:'preserve'}].entries()){
    const parsed=importTypeScript(source,undefined,options),trip=roundTrip(source,undefined,options),t=parsed.ir.body[3].body[0];
    assert.equal(t.op,'try');assert.deepEqual(t.catch,{name:'e',type:{kind:'ts.unknown'},body:[{op:'return',value:{kind:'call',callee:{kind:'ref',name:'recover'},args:[{kind:'ref',name:'e'}]}}]});
    assert.deepEqual(parsed.links,links);assert.deepEqual(parsed.diagnostics,[]);assert.equal(trip.ok,true);
    assert.equal(sha(trip.code),'b70b6c7387c640560c4cbe420e95100cdc7ec37b937f3a21c47e25879994dfc1');
    assert.deepEqual(trip.after.links,links);assert.deepEqual(trip.after.ir,parsed.ir);assert.deepEqual(trip.after.diagnostics,[]);
    const regenerated=compiler(trip.code,true);
    // The full unit has a pre-existing childless cleanup Block leaf spelling
    // distinction. Keep the existing raw oracle and compare only run.
    assert.deepEqual(rawAst(original.file.statements[3],original.file),rawAst(regenerated.file.statements[3],regenerated.file));
    assert.notDeepEqual(rawAst(original.file,original.file),rawAst(regenerated.file,regenerated.file));
    assertDiagnosticIdentity(original,regenerated);
    for(const [path,a,b,c,d] of scopeRanges){assert.deepEqual(parsed.spans[path],range(a,b),path);assert.deepEqual(trip.after.spans[path],range(c,d),path);}
    assert.equal(parsed.spans[binder+'/name'],undefined);
    const targets={target:['json','ts'],sourceMap:true},request={from:'ts',source,...options};
    const out=convert(request,targets);assert.equal(out.ok,true);assert.deepEqual(out,registered.convert(request,targets));
    const doc=codeOf(out,'json');assert.equal(JSON.parse(doc).version,index+2);
    assert.deepEqual(importJSON(doc).ir,parsed.ir);assert.deepEqual(importJSON(doc).links,links);
    const replay=checked(doc);assert.equal(replay.ok,true);assert.equal(codeOf(replay,'json'),doc);assert.equal(codeOf(replay,'ts'),trip.code);
    const maps=out.files.find(f=>f.target==='ts').map;
    for(const [path,a,b,start,end] of scopeRanges.slice(0,3)){
      assert.deepEqual(maps.find(m=>m.path===path),{path,start,end,source:{path,start:a,end:b}});
      for(const result of [compile(parsed.ir,{target:'ts',sourceMap:true}),replay]){
        assert.equal(result.ok,true);const m=result.files.find(f=>f.target==='ts').map;
        assert.deepEqual(m.find(v=>v.path===path),{path,start,end});
        assert.ok(m.every(v=>!Object.hasOwn(v,'source')));assert.ok(!m.some(v=>v.path===binder+'/name'));
      }
    }
    const saved=JSON.parse(doc),edited=structuredClone(saved),ec=edited.ir.body[3].body[0].catch;
    ec.name='error';ec.body[0].value.args[0].name='error';
    const written=checked(JSON.stringify(edited));assert.equal(written.ok,true);assert.deepEqual(compileAuthored(codeOf(written,'ts'),CHECK_MODE).semantic,[]);
    if(index===1)assert.equal(emit(edited.ir,'ts',{source}).code,null);
    const bad=[d=>d.version=1,...[
      c=>c.name=null,c=>c.name='not valid',c=>c.type=null,c=>c.type={kind:'ts.any'},
      c=>c.type={kind:'ts.unknown',extra:true},c=>c.type={kind:'ts.unknown',sourceSpan:range(182,189)},
      c=>c.binding='/body/3/params/0',c=>c.sourceSpan=range(180,189),c=>c.body[0].value.args[0].binding='/body/3/params/0'
    ].map(fn=>d=>fn(d.ir.body[3].body[0].catch))];
    if(index===1)bad.push(d=>d.ir.module.tsTrivia.forged=true);
    for(const alter of bad){const forged=structuredClone(saved);alter(forged);const result=checked(JSON.stringify(forged));assert.equal(result.ok,false,JSON.stringify(forged));assert.deepEqual(result.files,[]);}
    for(const [kind,historicalDoc,hash,textHash] of historical.filter((_,i)=>i%2===index)){
      const text={typed:source,untyped,combined}[kind];assert.equal(sha(historicalDoc),hash);
      const old=importJSON(historicalDoc),prior=importTypeScript(text,undefined,{...options,[nativeUnknownCatchReadMode]:false});
      assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
      const back=checked(historicalDoc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),historicalDoc);assert.equal(sha(codeOf(back,'ts')),textHash);
      if(kind==='untyped')assert.deepEqual(roundTrip(text,undefined,options),roundTrip(text,undefined,{...options,[nativeUnknownCatchReadMode]:false}));
      if(kind==='combined'){assert.equal(old.ir.body[3].body[0].op,'opaque');assert.equal(old.ir.body[4].body[0].catch.name,'e');}
    }
    const other=source.replace('export function run','export function again').split('export function again')[1];
    const hybridSource=source+'export function again'+other;
    const hybrid=JSON.parse(codeOf(convert({from:'ts',source:hybridSource,...options},{target:'json'}),'json'));
    hybrid.ir.body[4].body[0]=importTypeScript(hybridSource,undefined,{...options,[nativeUnknownCatchReadMode]:false}).ir.body[4].body[0];
    const hybridResult=checked(JSON.stringify(hybrid));assert.equal(hybridResult.ok,false);assert.deepEqual(hybridResult.files,[]);
    const shadow=source.replace('catch(e:unknown){return recover(e);}','catch(x:unknown){return recover(x);}'),sh=roundTrip(shadow,undefined,options);
    assert.equal(sh.ok,true);assert.deepEqual(sh.before.links,links.map(l=>l.at===binder+'/body/0/value/args/0'?{...l,name:'x'}:l));
    const facts=JSON.parse(codeOf(convert({from:'ts',source:shadow,...options},{target:'facts'}),'facts'));
    assert.ok(facts.operations.some(o=>o.action==='forward'&&o.at===root+'/body/0/value/args/0'));
    assert.ok(!facts.operations.some(o=>o.action==='forward'&&o.at===binder+'/body/0/value/args/0'));
    const su=compileAuthored(shadow,CHECK_MODE),sd=su.nodes.find(ts.isCatchClause).variableDeclaration;
    const use=exactNodeAt(su,range(206,207),ts.isIdentifier);
    assertDeclaration(su,use,ts.SyntaxKind.VariableDeclaration,range(180,189));assert.equal(su.checker.getSymbolAtLocation(use).valueDeclaration,sd);
    const literal=source.replace("return recover(e);","return recover(\"/*inside*/\");"),lr=roundTrip(literal,undefined,options);
    assert.equal(lr.ok,true);assert.equal(lr.before.ir.body[3].body[0].catch.type.kind,'ts.unknown');assert.ok(lr.code.includes('"/*inside*/"'));
    const runtimeTrip=roundTrip(runtimeSource,undefined,options);assert.equal(runtimeTrip.ok,true);
    assert.equal(sha(runtimeTrip.code),index===0?'e9cda3652e0aa9757846b4303531b738a2ce0b36ca86e3a765bb36227fe3c472':'af607493ac0fc7caf3304fbe5cabf213247b36992c211611e25f911389a987e8');
    const beforeRuntime=compileAuthored(runtimeSource,CHECK_MODE),afterRuntime=compileAuthored(runtimeTrip.code,CHECK_MODE);assertDiagnosticIdentity(beforeRuntime,afterRuntime);
    for(const mode of RUNTIME_MODES){assert.deepEqual(runTrace(runtimeSource,mode),expectedTrace);assert.deepEqual(runTrace(runtimeTrip.code,mode),expectedTrace);}
  }
  const portable=convert({from:'ts',source},{target:['lira','py','ts']});
  assert.deepEqual(portable.files.map(f=>f.target),['ts']);for(const target of ['lira','py'])assert.ok(portable.issues.some(i=>i.target===target&&i.keyword==='ts.type.unknown'&&i.path===binder+'/type'));
  for(const [text,at,expected] of [
    [source.replace('catch(e:unknown)','catch(e:any)'),3,[]],
    [source.replace('catch(e:unknown){return recover(e);}','catch({message}:any){return recover(message);}'),3,[]],
    [source.replace('catch(e:unknown)','catch(e:/*comment*/unknown)'),3,[]],
    [source.replace('catch(e:unknown)','catch(/*comment*/e:unknown)'),3,[]],
    [source.replace('catch(e:unknown)','catch(e:unknown/*comment*/)'),3,[]],
    [source.replace('catch(e:unknown)','catch/*comment*/(e:unknown)'),3,[]],
    [source.replace('catch(e:unknown)','catch(e:(unknown))'),3,[]],
    [source.replace('catch(e:unknown)','catch(\\u0065:unknown)'),3,[]],
    ['type Unknown=unknown;\n'+source.replace('catch(e:unknown)','catch(e:Unknown)'),4,[]],
    [source.replace('catch(e:unknown)','catch(e:string)'),3,[[1196,182,188,'string']]],
  ]){
    const original=compileAuthored(text,CHECK_MODE);assert.deepEqual(original.syntax,[]);
    assert.deepEqual(original.semantic.map(({code,start,end,text})=>[code,start,end,text]),expected);
    for(const options of [{},{sourceTrivia:'preserve'}]){
      const fresh=roundTrip(text,undefined,options),prior=roundTrip(text,undefined,{...options,[nativeUnknownCatchReadMode]:false});
      assert.deepEqual(fresh,prior);assert.equal(fresh.ok,true);const p='/body/'+at+'/body/0',r=fresh.before.spans[p];
      assert.equal(fresh.before.ir.body[at].body[0].op,'opaque');assert.equal(fresh.before.ir.body[at].body[0].text,text.slice(r.start,r.end));
      assertDiagnosticIdentity(original,compileAuthored(fresh.code,CHECK_MODE));
    }
  }
});
