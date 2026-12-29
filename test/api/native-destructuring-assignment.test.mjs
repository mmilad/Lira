import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import ts from 'typescript';
import {convert,compile,typescript} from '@mmilad/lira/typescript';
import {createLira} from '@mmilad/lira/plugin';
import {importTypeScript,importJSON,roundTrip,emit,serializeIR} from '../../tools/bidirectional/index.mjs';
import {nativeDestructuringAssignReadMode} from '../../tools/bidirectional/native-projections.mjs';
import {compileAuthored,CHECK_MODE,RUNTIME_MODES,assertRawAstEqual,assertDiagnosticIdentity,assertDeclaration,executeAuthored} from '../helpers/ts-authored-oracle.mjs';
const sources={
  "A": "export function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[y,x];return [x,y];}\n",
  "A2": "export function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[x,y];return [x,y];}\n",
  "B": "export function unpack(source:{a:number,b:number}):number[]{let a=0;let b=0;({a,b}=source);return [a,b];}\n",
  "C": "export function unpack(source:{first:number,second:number}):number[]{let x=0;let y=0;({first:x,second:y}=source);return [x,y];}\n",
  "MA": "export default function inc(x:number):number{return x+1;}\nexport function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[y,x];return [x,y];}\n",
  "AM": "export function swap(a:number,b:number):number[]{let x=a;let y=b;[x,y]=[y,x];return [x,y];}\nexport default function inc(x:number):number{return x+1;}\n",
  "KB": "function id<T>(x:T):T{return x;}\nexport const numberId=id<number>;\nexport function use(x:number):number{return numberId(x);}\nexport function unpack(source:{a:number,b:number}):number[]{let a=0;let b=0;({a,b}=source);return [a,b];}\n",
  "BK": "export function unpack(source:{a:number,b:number}):number[]{let a=0;let b=0;({a,b}=source);return [a,b];}\nfunction id<T>(x:T):T{return x;}\nexport const numberId=id<number>;\nexport function use(x:number):number{return numberId(x);}\n"
};
// Actual previous installed reader documents in both modes and mixed orders.
const archive=JSON.parse(gunzipSync(Buffer.from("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","base64")).toString());
const historical={
  "A": [
    "38780752fd1928f35c44384252f0653fd52de9408d96ce118c9feedf50569554",
    "963f91d7aaf221061a37c4d07fa3796a80dcc8935abccda4cc3f198a77675dda",
    "9496f1ef2410da2403c6cba618e7c62e7fec7eca5faab5e79b0133aa13011a41"
  ],
  "A2": [
    "c89579bc5fb8176ec7a801979dfb32575990cc6631bfabcab7801154a6ea466a",
    "4d82685207d3b851b498baf5a381c648ec183f123e86026002cd497625ceb36c",
    "f95bfdae6021df6c37462ea596980d579d6e3a3ed043945d75a08060741b531f"
  ],
  "B": [
    "2c771e835959beecbfb83cfaa34eee1f5c29014c789a0e7591ee7ba0572940ce",
    "807e9d67641f3c8a03450ce7931f543472213f82e4d9a791d920eee66c2f6ad9",
    "c8cfac77538f1a8b25d70681b68f93307dd1d864ba68f75115657aa1ae4c9827"
  ],
  "C": [
    "76866294338f4555286041156e0cead40742d2082867d073061eea611e402880",
    "f59e7584f05ea933ab441cef5c60bde8d47d2d74287763f5cd7e329bdb5220da",
    "ed5632142481d80883a284a8ebfe34e80193f9020e35741faf24df8718800dde"
  ],
  "MA": [
    "f9a779f463b119952a2504bc2f6a76ee2234030a609f525d46bc6a0b10f8c6b8",
    "2a483a3afae36a774852f2e9518ce5e149b352180031c7ae135c2ae09e8c73df",
    "e6cb5eb7cfce8d93d4e249c5146cf5bd606a6cde032f2e681c564786b4868e2e"
  ],
  "AM": [
    "e68f6df9a990f7e2d1c35776d175642b48270f6ad6e43a38f82aeab002ab99a1",
    "3932f1f9490b02b91e32d54bffbbed30a4aecce5cc7cba1b8cd90f65f7a8cd53",
    "2d4ee64363887665486a69b9112906755fec31dde05c3ef646007d91d583b6f6"
  ],
  "KB": [
    "829b403700257c82c3fef612b2ecc99a5f1b95e66c450a0549f991454fce9bae",
    "74caa7f0b278a84e9b901f09e1a4db4454e22a6132e6f34c1eed23b9a66654b0",
    "0cb53a7c18b4c90bab1240f44f4a4daf79eb3957dfb7a9099b5a841ddfa681d6"
  ],
  "BK": [
    "62b57757e03478f5927515ab9e1ee055db51f240c70817665d256bd56f1a26de",
    "6dc27c32d2e84d25c76cc3470255e267b0c6629095843be51364159659763f12",
    "63ae4cd570c47071939fde424de346f5332b2f9e3f8a736ad9b978d2f8e73c8b"
  ]
};
const sha=s=>createHash('sha256').update(s).digest('hex'),codeOf=(r,t)=>r.files.find(f=>f.target===t)?.code;
const registered=createLira({plugins:[typescript]});
const checked=source=>convert({from:'json',source},{target:['json','ts'],sourceMap:true});
const span=(u,n)=>({start:n.getStart(u.file),end:n.end});
const has=n=>!!n&&typeof n==='object'&&(n.op==='ts.destructuring_assign'||Object.values(n).some(has));
function refused(doc){
  const text=JSON.stringify(doc),r=checked(text);assert.equal(r.ok,false);assert.deepEqual(r.files,[]);
  assert.equal(importJSON(text).ir,null);assert.equal(serializeIR(doc.ir).code,null);assert.equal(emit(doc.ir,'ts').code,null);
  for(const target of ['ts','json','facts','description','ir','lira','py']){
    const c=compile(doc.ir,{target});assert.equal(c.ok,false);assert.deepEqual(c.files,[]);
    const v=convert({from:'json',source:text},{target});assert.equal(v.ok,false);assert.deepEqual(v.files,[]);
  }
}
function compiler(source){
  const u=compileAuthored(source,CHECK_MODE),f=u.file.statements.find(s=>ts.isFunctionDeclaration(s)&&['swap','unpack'].includes(s.name?.text)),
    [l0,l1,stmt,ret]=f.body.statements,ds=[l0,l1].map(s=>s.declarationList.declarations[0]),root=stmt.expression,
    e=ts.isParenthesizedExpression(root)?root.expression:root,array=ts.isArrayLiteralExpression(e.left),rhs=e.right;
  assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  const at='/body/'+u.file.statements.indexOf(f),p=at+'/body/2',links=[],paths=[[at,f],[at+'/body/0',l0],[at+'/body/1',l1],[p,stmt],[p+'/pattern',e.left],[p+'/value',rhs],[at+'/body/3',ret]];
  f.parameters.forEach((n,i)=>paths.push([at+'/params/'+i,n]));
  const add=(id,d,path,lane='identifier')=>{
    assertDeclaration(u,id,d.kind,span(u,d),{lane});
    assert.equal(u.checker.getTypeAtLocation(id).flags,ts.TypeFlags.Number);
    links.push({at:path,name:id.text,binding:at+'/body/'+ds.indexOf(d),capture:false});
    paths.push([path,id]);
  };
  ds.forEach(d=>{const s=u.checker.getSymbolAtLocation(d.name);assert.equal(s.flags,ts.SymbolFlags.BlockScopedVariable);
    assert.deepEqual(s.declarations,[d]);assert.equal(s.valueDeclaration,d);assert.ok(d.parent.flags&ts.NodeFlags.Let);assert.equal(d.parent.parent.parent,f.body);});
  if(array){
    assert.equal(e.left.elements.length,2);assert.equal(rhs.elements.length,2);
    e.left.elements.forEach((n,i)=>add(n,ds[i],p+'/pattern/targets/'+i));
    rhs.elements.forEach((n,i)=>add(n,ds.find(d=>d.name.text===n.text),p+'/value/elements/'+i));
  }else{
    assert.equal(e.left.properties.length,2);
    assertDeclaration(u,rhs,ts.SyntaxKind.Parameter,span(u,f.parameters[0]));
    links.push({at:p+'/value',name:rhs.text,binding:at+'/params/0',capture:false});
    const t=u.checker.getTypeAtLocation(rhs);
    e.left.properties.forEach((field,i)=>{
      const short=ts.isShorthandPropertyAssignment(field),n=short?field.name:field.initializer;
      if(short)assert.notEqual(u.checker.getSymbolAtLocation(n),u.checker.getShorthandAssignmentValueSymbol(field));
      const prop=u.checker.getPropertyOfType(t,field.name.text);
      assert.deepEqual(prop.declarations,[f.parameters[0].type.members[i]]);
      assert.equal(u.checker.getTypeOfSymbolAtLocation(prop,rhs).flags,ts.TypeFlags.Number);
      paths.push([p+'/pattern/fields/'+i,field]);add(n,ds[i],p+'/pattern/fields/'+i+'/target',short?'shorthand-value':'identifier');
    });
  }
  ret.expression.elements.forEach((n,i)=>add(n,ds[i],at+'/body/3/value/elements/'+i));
  return {u,f,stmt,e,array,p,links,paths:paths.map(([k,n])=>[k,span(u,n)])};
}
function runtime(source,kind){
  const a=kind==='A'||kind==='A2';
  for(const mode of RUNTIME_MODES){
    const x=executeAuthored(source,mode);
    if(a){assert.deepEqual(x.swap(4,9),kind==='A'?[9,4]:[4,9]);continue;}
    const keys=kind==='B'?['a','b']:['first','second'],log=[],input={};
    keys.forEach((k,i)=>Object.defineProperty(input,k,{get(){log.push(k);return i===0?3:8;}}));
    assert.deepEqual(x.unpack(input),[3,8]);assert.deepEqual(log,keys);
  }
}
test('native own-local destructuring assignment preserves target identity, RHS evaluation order and historical checked modes',()=>{
  for(const {kind,opts,doc,code} of archive){
    const source=sources[kind],old=importJSON(doc),modeOff={...opts,[nativeDestructuringAssignReadMode]:false};
    assert.equal(sha(doc),historical[kind][opts.sourceTrivia?1:0]);assert.equal(sha(code),historical[kind][2]);
    const prior=importTypeScript(source,'input',modeOff);assert.deepEqual(old.ir,prior.ir);assert.deepEqual(old.links,prior.links);
    const oldBack=checked(doc);assert.equal(oldBack.ok,true);assert.equal(codeOf(oldBack,'json'),doc);assert.equal(codeOf(oldBack,'ts'),code);
    const fresh=roundTrip(source,'input',opts);assert.equal(fresh.ok,true);assert.equal(fresh.code,code);
    const o=compiler(source),g=compiler(fresh.code),n=fresh.before.ir.body[o.u.file.statements.indexOf(o.f)].body[2];
    assert.equal(n.op,'ts.destructuring_assign');assert.equal(n.text,o.stmt.getText(o.u.file));
    assert.equal(n.pattern.kind,o.array?'array':'object');
    if(o.array){
      assert.deepEqual(n.pattern.targets.map(t=>t.name),['x','y']);
      assert.deepEqual(n.value.elements.map(t=>t.name),kind==='A2'?['x','y']:['y','x']);
    }else{
      const names=o.e.left.properties.map(p=>p.name.text),short=ts.isShorthandPropertyAssignment(o.e.left.properties[0]);
      assert.deepEqual(n.pattern.fields.map(f=>[f.key,f.shorthand,f.target.name]),names.map((k,i)=>[k,short,short?k:['x','y'][i]]));
      assert.deepEqual(n.value,{kind:'ref',name:'source'});
    }
    assertRawAstEqual(o.u,g.u);assertDiagnosticIdentity(o.u,g.u);assert.deepEqual(fresh.before.links,fresh.after.links);
    for(const l of o.links)assert.ok(fresh.before.links.some(x=>JSON.stringify(x)===JSON.stringify(l)));
    const assignmentLinks=fresh.before.links.filter(l=>l.at.startsWith(o.p+'/'));
    assert.equal(assignmentLinks.length,o.array?4:3);assert.ok(assignmentLinks.every(l=>!l.at.endsWith('/key')));
    const request={from:'ts',source,...opts},targets={target:['json','ts','facts','description'],sourceMap:true},out=convert(request,targets);
    assert.deepEqual(out,registered.convert(request,targets));assert.equal(out.ok,true);
    const newDoc=codeOf(out,'json');assert.deepEqual(importJSON(newDoc).ir,fresh.before.ir);assert.deepEqual(importJSON(newDoc).links,fresh.before.links);
    const back=checked(newDoc);assert.equal(back.ok,true);assert.equal(codeOf(back,'json'),newDoc);assert.equal(codeOf(back,'ts'),code);
    const actual=out.files.find(f=>f.target==='ts').map;
    for(const [path,r] of o.paths){
      const gr=g.paths.find(([p])=>p===path)[1];assert.deepEqual(actual.find(m=>m.path===path),{path,...gr,source:{path,...r}});
      for(const result of [compile(fresh.before.ir,{target:'ts',sourceMap:true}),back]){
        assert.equal(result.ok,true);const map=result.files.find(f=>f.target==='ts').map;
        assert.deepEqual(map.find(m=>m.path===path),{path,...gr});assert.ok(map.every(m=>!Object.hasOwn(m,'source')));
      }
    }
    assert.ok(!actual.some(m=>m.path.startsWith(o.p)&&m.path.endsWith('/key')));
    const events=JSON.parse(codeOf(out,'facts')).operations.filter(e=>e.at.startsWith(o.p+'/'));
    const reads=events.filter(e=>e.action==='read'),writes=events.filter(e=>e.action==='write');
    assert.equal(reads.length,o.array?2:1);assert.equal(writes.length,2);assert.deepEqual(events,[...reads,...writes]);
    assert.ok(events.every(e=>e.syntactic===true&&e.scope===o.p.split('/body/2')[0]));
    const portable=convert(request,{target:['lira','py','ts']});assert.deepEqual(portable.files.map(f=>f.target),['ts']);
    for(const target of ['lira','py'])assert.ok(portable.issues.some(x=>x.target===target&&x.keyword==='ts.destructuring_assign'&&x.path===o.p));
    if(['A','A2','B','C'].includes(kind)){
      runtime(source,kind);runtime(code,kind);
      const saved=JSON.parse(newDoc);const oldVersion=structuredClone(saved);oldVersion.version=1;assert.equal(checked(JSON.stringify(oldVersion)).ok,false);
      for(const edit of [n=>n.text=null,n=>n.text=n.text.replace(o.array?'[y,x]':'=source',o.array?'[x,x]':'=other'),
        n=>{(o.array?n.pattern.targets[0]:n.pattern.fields[0].target).name='nope';},
        n=>{(o.array?n.pattern.targets[0]:n.pattern.fields[0]).extra=true;},n=>n.extra=true,n=>n.value.unknownRange={start:1,end:2}]){
        const bad=structuredClone(saved),node=bad.ir.body[0].body[2];
        edit(node);if(JSON.stringify(node)===JSON.stringify(saved.ir.body[0].body[2]))node.text='';refused(bad);
      }
      if(kind==='A'){
        const edited=structuredClone(saved);edited.ir.body[0].body[2].value.elements.reverse();
        edited.ir.body[0].body[2].text='[x,y]=[x,y];';const result=checked(JSON.stringify(edited));assert.equal(result.ok,true);
        assert.equal(codeOf(result,'ts'),roundTrip(sources.A2,'input',opts).code);
        if(opts.sourceTrivia)assert.equal(emit(edited.ir,'ts',{source}).code,null);
      }
    }
  }
  const {A,B,C}=sources;
  const controls=[
    A.replace('let x','const x'),'import {x} from "./dep.mjs";\n'+A.replace('let x=a;',''),
    A.replace('[y,x]','["x",x]'),B.replace('a:number','a:string'),
    'export function swap(a:{x:number},b:number):number[]{let y=b;[a.x,y]=[y,a.x];return [a.x,y];}\n',
    A.replace('[x,y]=[y,x]','[x,...rest]=[y,x]').replace('let y=b;','let y=b;let rest:number[]=[];'),
    A.replace('[x,y]=[y,x]','[x=0,y]=[y,x]'),A.replace('[x,y]=[y,x]','[[x],y]=[[y],x]'),
    A.replace('[x,y]=[y,x]','[,y]=[y,x]'),A.replace('[x,y]=[y,x]','[x,x]=[y,x]'),
    'let x=0;\n'+A.replace('let x=a;',''),A.replace('let x=a;','').replace('[x,y]=[y,x]','[a,y]=[y,a]').replace('return [x,y]','return [a,y]'),
    C.replace('first:x','["first"]:x'),B.replace('({a,b}=source)','({a=0,...rest}=source)').replace('let b=0;','let b=0;let rest:{b:number}={b:0};'),
    A.replace('[x,y]=','[x,/*comment*/y]='),A.replace('let y=b;','let y=b;let z=0;').replace('[x,y]=[y,x]','[x,y,z]=[y,x,z]'),
    'export function swap(a:number,b:number,read:()=>number[]):number[]{let x=a;let y=b;[x,y]=read();return [x,y];}\n',
    B.replace('source:{a:number,b:number}','source:{a:number,b:number,c:number}'),C.replace('second:y','second:y,'),
    B.replace('({a,b}=source)','({a,b:b}=source)'),B.replace('source:{a:number,b:number}','source:{a?:number,b:number}'),
    'type Pair={a:number,b:number};\n'+B.replace('{a:number,b:number}','Pair'),
    A.replace('[x,y]=[y,x]','[x,y]=[y,y]'),A.replace('[x,y]=[y,x]','([x,y]=[y,x])'),
    A.replace('let x=a;','debugger;let x=a;'),
    A.replace('return [x,y];','debugger;return [x,y];'),
    A.replace('let y=b;','var z=1;let y=b;')
  ];
  const diagnosed=[[[2588,68,69]],[[2792,16,27],[2632,87,88]],[[2322,66,67]],[[2322,78,79]]];
  for(let i=0;i<diagnosed.length;i++){
    const u=compileAuthored(controls[i],CHECK_MODE);
    assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic.map(d=>[d.code,d.start,d.end]),diagnosed[i]);
  }
  for(const source of controls.slice(-3)){
    const u=compileAuthored(source,CHECK_MODE);assert.deepEqual(u.syntax,[]);assert.deepEqual(u.semantic,[]);
  }
  for(const source of controls)for(const opts of [{},{sourceTrivia:'preserve'}]){
    const a=roundTrip(source,'input',opts),b=roundTrip(source,'input',{...opts,[nativeDestructuringAssignReadMode]:false});
    assert.deepEqual(a,b);assert.equal(has(a.before.ir),false);
    if(a.ok)assertDiagnosticIdentity(compileAuthored(source,CHECK_MODE),compileAuthored(a.code,CHECK_MODE));
  }
});
