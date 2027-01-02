// Internal native row context, proof and replay.
import { ts } from "./platform.mts";
import { librarySources } from "./compiler.mjs";
import { ROOT, key, kindOf, checkFiles, checkCompiler, projectCompiler, projectDiagnostics } from "./native-project-host.mts";

// LIRA-270, internal precursor only. No public reader, writer or JSON mode
// consumes this evidence. A context digest identifies input, not attestation.
const contextDomain = "lira-native-project-context", contextVersion = "1";
const contextFieldLimit = 16 * 1024 * 1024, contextTotalLimit = 64 * 1024 * 1024, contextFileLimit = 4096;
export function contextError(message: any): any { throw Error(message); }
// An own-descriptor snapshot; never invoke an ordinary accessor. Proxies
// can trap descriptor/prototype operations, so no claim of side-effect-free
// inspection or universal proxy detection is made. Exceptions refuse.
export function dataRecord(value: any): any {
  if (!value || typeof value !== "object" || Array.isArray(value)) contextError("Expected plain data record");
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) contextError("Expected plain data record");
  const descriptors = Object.getOwnPropertyDescriptors(value), result = Object.create(null);
  for (const name of Reflect.ownKeys(descriptors)) {
    const d = (descriptors as any)[name];
    if (typeof name !== "string" || !d.enumerable || !Object.hasOwn(d, "value")) contextError("Expected own enumerable string data fields");
    (result as any)[name] = d.value;
  }
  return result;
}
export function dataLibList(value: any): any {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) contextError("Expected plain library array");
  const descriptors = Object.getOwnPropertyDescriptors(value), length = descriptors.length?.value;
  if (!Number.isSafeInteger(length) || length < 1 || length > contextFileLimit || Reflect.ownKeys(descriptors).length !== length + 1) contextError("Invalid library array");
  const list = [];
  for (let i=0; i<length; i++) {
    const d = descriptors[String(i)];
    if (!d?.enumerable || !Object.hasOwn(d, "value") || typeof d.value !== "string") contextError("Expected own library data items");
    list.push(d.value);
  }
  return Object.freeze(list);
}
export function freezeData(value: any): any {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const v of Object.values(value)) freezeData(v);
    Object.freeze(value);
  }
  return value;
}
export function immutableContext(input: any): any {
  // All caller reads finish before the first await. Both hash and compiler
  // consume the same copied, frozen primitive text/configuration snapshot.
  const request = dataRecord(input);
  for (const name of Object.keys(request)) if (!["files","entry","unitPath","compiler"].includes(name)) contextError("Unsupported private context field");
  if (typeof request.entry !== "string" || typeof request.unitPath !== "string") contextError("Explicit entry and unitPath required");
  const files = dataRecord(request.files), rawCompiler = dataRecord(request.compiler);
  if (Object.keys(files).length > contextFileLimit) contextError("Too many context files");
  for (const text of Object.values(files)) if (typeof text !== "string") contextError("Expected context source text");
  for (const [name,value] of Object.entries(rawCompiler)) {
    if (name === "lib") rawCompiler.lib = dataLibList(value);
    else if (typeof value !== "string" && typeof value !== "boolean") contextError("Expected scalar compiler field");
  }
  const libs = Object.freeze(librarySources());
  const issues: any[] = [], accepted = checkFiles(files, issues), compiler = checkCompiler(rawCompiler, issues, libs);
  if (issues.length || !compiler) contextError("Invalid supplied project admission: " + issues.map((i: any) => i.code).join(", "));
  const kinds = new Map(accepted.map((f: any) => [f, kindOf(f)])), tsFiles = accepted.filter((f: any) => kinds.get(f) === "ts");
  for (const file of [request.entry,request.unitPath]) {
    if (!tsFiles.includes(file) || /\.d\.m?ts$/.test(file)) contextError("Entry and unit must be admitted non-declaration TypeScript roots");
  }
  if (ts.version !== "5.9.3") contextError("Unexpected compiler version");
  return { files: Object.freeze(files), entry: request.entry, unitPath: request.unitPath,
    accepted: Object.freeze(accepted), kinds, tsFiles: Object.freeze(tsFiles), compiler: freezeData(compiler), libs };
}
// Count before allocating UTF-8 bytes for either context frames or a
// bounded canonical candidate. Strings must be losslessly representable.
export function contextUtf8Length(field: any): any {
  if(typeof field!=="string"||!(field as any).isWellFormed())contextError("Context requires well-formed Unicode");
  if(field.length>contextFieldLimit)contextError("Context field too large");
  let n=0;
  for(let i=0;i<field.length;i++){
    const c=field.charCodeAt(i);
    if(c<=0x7f)n+=1;
    else if(c<=0x7ff)n+=2;
    else if(c>=0xd800&&c<=0xdbff){n+=4;i++;}
    else n+=3;
    if(n>contextFieldLimit)contextError("Context field too large");
  }
  return n;
}
export function encodeContext(snapshot: any): any {
  const { files, entry, unitPath, accepted, kinds, tsFiles, compiler, libs } = snapshot;
  const {settings:q}=compiler;
  // Fixed version-one length framing, exact UTF-8 of well-formed JS strings.
  // Selected lib option order stays as normalized by the actual compiler.
  const fields = [contextDomain,contextVersion,ts.version,"legacy",unitPath,"entry-present",entry,
    q.module,q.moduleResolution,q.target,String(q.strict),String(q.verbatimModuleSyntax),String(q.allowImportingTsExtensions),
    "noEmit=true","skipLibCheck=true","types=[]","allowJs=false","libReplacement=false",String(q.lib.length),...q.lib,
    String(tsFiles.length),...tsFiles,String(accepted.length),...accepted.flatMap((f: any) =>[f,kinds.get(f),files[f]]),
    String(Object.keys(libs).length),...Object.keys(libs).sort().flatMap((k: any) =>[k,libs[k]])];
  // Count exact UTF-8 bytes before allocating any encoded field or
  // aggregate. A UTF-16 length guard alone would allow an oversized BMP
  // string to allocate up to three times the allowed bytes.
  const lengths = [];
  let size = 0;
  for (const field of fields) {
    const n=contextUtf8Length(field);
    if(n>contextTotalLimit-size-4)contextError("Context encoding too large");
    lengths.push(n);size+=4+n;
  }
  const encoder=new TextEncoder(),out=new Uint8Array(size),view=new DataView(out.buffer);let offset=0;
  for(const [i,field]of fields.entries()){
    const n=lengths[i];view.setUint32(offset,n);offset+=4;
    const {read,written}=encoder.encodeInto(field,out.subarray(offset,offset+n));
    if(read!==field.length||written!==n)contextError("Context encoding length changed");
    offset+=n;
  }
  if(offset!==size)contextError("Context framing length changed");
  return out;
}
const rowSpan = (n: any) => ({file:key(n.getSourceFile().fileName), start:n.getStart(), end:n.end});
export function finiteRowEvidence(snapshot: any, program: any, checker: any): any {
  // A deliberately finite two-source dependency/capture proof, not a
  // generalized project checker or closure analysis. Never inspect a name
  // alone as authority; check actual Selected declarations in this program.
  const {unitPath,entry,tsFiles,accepted,kinds,compiler} = snapshot;
  if (unitPath !== entry || tsFiles.length < 1 || tsFiles.length > 2 || accepted.length !== tsFiles.length ||
      tsFiles.some((f: any) =>/\.d\.m?ts$/.test(f)) || !compiler.settings.strict) return null;
  const peerPath=tsFiles.find((f: any) =>f!==unitPath), file=program.getSourceFile(ROOT+unitPath),
    peer=peerPath===undefined?null:program.getSourceFile(ROOT+peerPath);
  if(!file||file.statements.length!==2||peerPath!==undefined&&(!peer||peer.statements.length!==1)) return null;
  const [imp,owner]=file.statements,iface=peer?.statements[0];
  const ident=(n: any) =>!!n&&ts.isIdentifier(n), numberType=(n: any) =>!!n&&n.kind===ts.SyntaxKind.NumberKeyword,
    typeOf=(n: any) =>checker.getTypeAtLocation(n), number=(n: any) =>!!n&&typeOf(n).flags===ts.TypeFlags.Number;
  const selected=(n: any,d: any,flags: any)=> {
    if(!ident(n)||!d||!ident(d.name))return false;
    const s=checker.getSymbolAtLocation(n);
    return !!s&&s.declarations?.length===1&&s.declarations[0]===d&&checker.getSymbolAtLocation(d.name)===s&&
      checker.resolveName(n.text,n,flags,false)===s&&(flags!==ts.SymbolFlags.Value||s.valueDeclaration===d);
  };
  const onlyExport=(n: any) =>n.modifiers?.length===1&&n.modifiers[0].kind===ts.SyntaxKind.ExportKeyword;
  const required=(p: any,owner: any)=>!!p&&p.parent===owner&&ident(p.name)&&!p.dotDotDotToken&&!p.questionToken&&!p.initializer&&!p.modifiers?.length&&selected(p.name,p,ts.SymbolFlags.Value);
  if(!ts.isImportDeclaration(imp)||!ts.isStringLiteral(imp.moduleSpecifier)||!imp.moduleSpecifier.text.startsWith("./")||
      imp.attributes||imp.modifiers?.length||!imp.importClause?.isTypeOnly||imp.importClause.name||
      !imp.importClause.namedBindings||!ts.isNamedImports(imp.importClause.namedBindings)||imp.importClause.namedBindings.elements.length!==1||
      imp.importClause.namedBindings.elements.hasTrailingComma||
      (peer&&(!ts.isInterfaceDeclaration(iface)||!onlyExport(iface)||iface.parent!==peer||iface.typeParameters?.length||
        iface.heritageClauses?.length||iface.members.length!==1||!selected(iface.name,iface,ts.SymbolFlags.Type)))||
      !ts.isFunctionDeclaration(owner)||owner.parent!==file||!onlyExport(owner)||!owner.name||!selected(owner.name,owner,ts.SymbolFlags.Value)||
      owner.asteriskToken||owner.typeParameters?.length||owner.parameters.length!==1||owner.parameters.hasTrailingComma||
      !numberType(owner.type)||!owner.body||owner.body.parent!==owner||owner.body.statements.length!==2) return null;
  const binding=imp.importClause.namedBindings.elements[0],member=iface?.members[0],outer=owner.parameters[0];
  if(!ident(binding.name)||binding.propertyName||binding.isTypeOnly||
      (peer&&(!ts.isPropertySignature(member)||member.parent!==iface||!ident(member.name)||member.questionToken||member.modifiers?.length||!member.type))||
      !required(outer,owner)||
      !outer.type||!ts.isTypeReferenceNode(outer.type)||outer.type.typeArguments||!ident(outer.type.typeName))return null;
  const alias=checker.getSymbolAtLocation(binding.name), moduleSymbol=checker.getSymbolAtLocation(imp.moduleSpecifier);
  const target=alias&&(alias.flags&ts.SymbolFlags.Alias)?checker.getAliasedSymbol(alias):null;
  const resolvedModule=!!peer&&moduleSymbol?.declarations?.length===1&&moduleSymbol.declarations[0]===peer;
  const importedInterface=!!iface&&target===checker.getSymbolAtLocation(iface.name)&&target?.declarations?.length===1&&target.declarations[0]===iface;
  const ownAlias=!!alias&&alias.declarations?.length===1&&alias.declarations[0]===binding&&checker.getSymbolAtLocation(outer.type.typeName)===alias&&checker.resolveName(outer.type.typeName.text,outer.type,ts.SymbolFlags.Type,false)===alias;
  if(!ownAlias)return null;
  const [helper,ret]=owner.body.statements;
  if(!ts.isFunctionDeclaration(helper)||helper.parent!==owner.body||!helper.name||!selected(helper.name,helper,ts.SymbolFlags.Value)||
      helper.modifiers?.length||helper.asteriskToken||helper.typeParameters?.length||helper.parameters.length!==1||
      helper.parameters.hasTrailingComma||!numberType(helper.type)||!helper.body||helper.body.parent!==helper||helper.body.statements.length!==1||
      !ts.isReturnStatement(ret)||ret.parent!==owner.body||!ret.expression||!ts.isCallExpression(ret.expression))return null;
  const param=helper.parameters[0], hr=helper.body.statements[0],call=ret.expression, sig=checker.getResolvedSignature(call);
  if(!required(param,helper)||!numberType(param.type)||!ts.isReturnStatement(hr)||hr.parent!==helper.body||!hr.expression||
      !ts.isBinaryExpression(hr.expression)||call.parent!==ret||call.questionDotToken||ts.isOptionalChain(call)||call.typeArguments||
      call.arguments.length!==1||call.arguments.hasTrailingComma||!selected(call.expression,helper,ts.SymbolFlags.Value)||
      !ts.isNumericLiteral(call.arguments[0])||call.arguments[0].getText(file)!=="1"||sig?.declaration!==helper||
      sig.parameters.length!==1||sig.parameters[0].valueDeclaration!==param||sig.typeParameters?.length||
      checker.getTypeOfSymbolAtLocation(sig.parameters[0],call).flags!==ts.TypeFlags.Number||
      checker.getReturnTypeOfSignature(sig).flags!==ts.TypeFlags.Number) return null;
  const binary=hr.expression, access=binary.left;
  if(binary.parent!==hr||binary.operatorToken.kind!==ts.SyntaxKind.PlusToken||!ts.isPropertyAccessExpression(access)||
      access.parent!==binary||access.questionDotToken||ts.isOptionalChain(access)||!selected(access.expression,outer,ts.SymbolFlags.Value)||
      !ident(access.name)||member&&access.name.text!==member.name.text||!selected(binary.right,param,ts.SymbolFlags.Value)||
      !number(param.name)||!number(binary.right))return null;
  const ms=checker.getSymbolAtLocation(access.name);
  const selectedMember=!!member&&!!ms&&ms===checker.getSymbolAtLocation(member.name)&&ms.declarations?.length===1&&ms.declarations[0]===member;
  const observations={ import:rowSpan(imp), alias:rowSpan(binding.name), interface:iface?rowSpan(iface):null, member:member?rowSpan(member):null,
    owner:rowSpan(owner), outerFormal:rowSpan(outer), capturedReference:rowSpan(access.expression),
    helper:rowSpan(helper), helperFormal:rowSpan(param), memberAccess:rowSpan(access), call:rowSpan(call),
    selectedModule:resolvedModule?key(peer.fileName):null, importedInterface:!!importedInterface, selectedMember,
    memberType:checker.typeToString(typeOf(access)), binaryType:checker.typeToString(typeOf(binary)),
    helperSignature:checker.signatureToString(sig) };
  // No body/signature inference or semantic claim on diagnosed/recovered
  // inputs; the caller checks whole-program diagnostics before granting proof.
  const proven=!!resolvedModule&&!!importedInterface&&selectedMember&&numberType(member.type)&&
    typeOf(outer.name)===checker.getDeclaredTypeOfSymbol(target)&&number(access)&&number(binary)&&number(call);
  return { observations, proven };
}
export function validExpectedDigest(expectedDigest: any): any{
  if(expectedDigest!==undefined&&(typeof expectedDigest!=="string"||!(/^[0-9a-f]{64}$/).test(expectedDigest)))contextError("Invalid expected context digest");
}
export async function contextDigest(bytes: any): Promise<any>{
  if(typeof globalThis.crypto?.subtle?.digest!=="function")contextError("WebCrypto SHA-256 unavailable");
  return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes)),(b: any) =>b.toString(16).padStart(2,"0")).join("");
}
export async function proveRowSnapshot(snapshot: any,expectedDigest?: any): Promise<any>{
  const digest=await contextDigest(encodeContext(snapshot));
  if(expectedDigest!==undefined&&expectedDigest!==digest)return freezeData({status:"refused",reason:"context-mismatch",digest});
  const {program,checker}=projectCompiler(snapshot.accepted,snapshot.kinds,snapshot.files,snapshot.tsFiles,snapshot.compiler,snapshot.libs);
  const diagnostics=projectDiagnostics(program,snapshot.tsFiles), evidence=finiteRowEvidence(snapshot,program,checker);
  if(diagnostics.length||!evidence?.proven)return freezeData({status:"refused",reason:diagnostics.length?"diagnosed-context":"unproved-row-shape",digest,diagnostics,observations:evidence?.observations??null});
  return freezeData({status:"proved",digest,diagnostics,observations:evidence.observations});
}
// Internal module export for the bounded precursor test/host only. Not
// exported by any public package entry, and never an IR or checked token.
export async function proveInternalRowDependency(input: any,expectedDigest: any): Promise<any>{
  try{
    validExpectedDigest(expectedDigest);
    return await proveRowSnapshot(immutableContext(input),expectedDigest);
  }catch{
    // Do not inspect a thrown hostile object or invoke its message/prototype traps.
    return freezeData({status:"refused",reason:"invalid-context"});
  }
}

// LIRA-271: the exact canonical unit substitution only. The existing
// standalone checked writer is the sole source of candidate bytes and maps;
// it is not promoted to a project-aware reader. No metadata or report replay.
export async function proveInternalRowCandidate(input: any,expectedDigest: any,suppliedCandidate?: any): Promise<any>{
  try{
    validExpectedDigest(expectedDigest);
    if(suppliedCandidate!==undefined)contextUtf8Length(suppliedCandidate);
    const snapshot=Object.freeze(immutableContext(input)); // no caller reads after this
    const original=await proveRowSnapshot(snapshot,expectedDigest);
    if(original.status!=="proved")return original;
    const source=snapshot.files[snapshot.unitPath];
    // Internal services only; no extra registration of a public lifecycle,
    // target, profile or writer, no new module loader on the ordinary path.
    const [analysis,{createDispatcher},{typescriptLanguage},{triviaAstShape},{equalData},{compileUnit,fingerprint}]=await Promise.all([
      import("./index.mts"),import("../../api/conversion.mts"),import("../../api/languages.mts"),import("./ts-trivia-preserve.mts"),import("./equal.mts"),import("./compiler.mjs")]) as any;
    const refused=(reason: any) =>freezeData({status:"refused",reason,originalDigest:original.digest});
    const {roundTrip,serializeIR,importJSON,emit,operations}=analysis;
    const strict={sourceTrivia:"preserve"},trip=roundTrip(source,undefined,strict);
    if(!trip.ok||!trip.before.ir||!trip.after.ir||
        !equalData(trip.before.ir,trip.after.ir)||!equalData(trip.before.links,trip.after.links)||
        !equalData(operations(trip.before.ir),operations(trip.after.ir))||
        !equalData(fingerprint(trip.before.diagnostics),fingerprint(trip.after.diagnostics))||
        !equalData(triviaAstShape(compileUnit(source).file),triviaAstShape(compileUnit(trip.code).file)))return refused("canonical-unit-refused");
    const code=trip.code,byteLength=contextUtf8Length(code);
    if(suppliedCandidate!==undefined&&suppliedCandidate!==code)return refused("candidate-mismatch");
    const doc=serializeIR(trip.before.ir),replay=doc.code&&importJSON(doc.code);
    if(!replay?.ir||!equalData(replay.ir,trip.before.ir)||serializeIR(trip.after.ir).code!==doc.code||
        emit(replay.ir,"ts").code!==code||roundTrip(code,undefined,strict).code!==code)return refused("canonical-unit-refused");
    const dispatcher=createDispatcher([typescriptLanguage(analysis)],{jsonReader:"ts"});
    const backed=dispatcher.generate(dispatcher.parse({from:"ts",source,...strict}),{target:"ts",sourceMap:true});
    const free=dispatcher.generate(dispatcher.validate(trip.before.ir),{target:"ts",sourceMap:true});
    const mapped=backed.files?.[0],generated=free.files?.[0];
    if(!backed.ok||!free.ok||backed.files.length!==1||free.files.length!==1||
        mapped?.target!=="ts"||generated?.target!=="ts"||mapped.code!==code||generated.code!==code||
        !equalData(backed.ir,trip.before.ir)||!equalData(free.ir,trip.before.ir)||
        !equalData(backed.links,trip.before.links)||!equalData(free.links,trip.before.links)||
        !Array.isArray(mapped.map)||!Array.isArray(generated.map)||mapped.map.length!==Object.keys(trip.before.spans).length||
        mapped.map.length!==Object.keys(trip.after.spans).length||mapped.map.length!==generated.map.length)return refused("canonical-map-refused");
    const paths=new Map();
    for(const [i,m]of mapped.map.entries()){
      const {source:origin,...range}=m,originalSpan=trip.before.spans[m.path],generatedSpan=trip.after.spans[m.path];
      if(paths.has(m.path)||!originalSpan||!generatedSpan||!equalData(origin,{path:m.path,...originalSpan})||
        !equalData(range,{path:m.path,...generatedSpan})||!equalData(range,generated.map[i]))return refused("canonical-map-refused");
      paths.set(m.path,m);
    }
    // Derive only the selected unit text; all accepted paths, kinds, options,
    // entry, roots and actual library bytes are the very same snapshot.
    const files=Object.assign(Object.create(null),snapshot.files);
    files[snapshot.unitPath]=code;
    const derived=Object.freeze({...snapshot,files:Object.freeze(files)});
    const candidate=await proveRowSnapshot(derived);
    if(candidate.status!=="proved")return refused("candidate-context-refused");
    const o=original.observations,c=candidate.observations;
    // Both programs independently proved actual selected identities. Compare
    // role facts, not symbol objects or absolute source offsets across them.
    for(const k of ["selectedModule","importedInterface","selectedMember","memberType","binaryType","helperSignature","interface","member"]){
      if(!equalData(o[k],c[k]))return refused("candidate-evidence-mismatch");
    }
    for(const [role,path]of Object.entries({import:"/body/0",alias:"/body/0/items/0",owner:"/body/1",outerFormal:"/body/1/params/0",
      helper:"/body/1/body/0",helperFormal:"/body/1/body/0/params/0",memberAccess:"/body/1/body/0/body/0/value/left",call:"/body/1/body/1/value"})){
      const m=paths.get(path);
      if(!m||!equalData(o[role],{file:snapshot.unitPath,start:m.source.start,end:m.source.end})||
         !equalData(c[role],{file:snapshot.unitPath,start:m.start,end:m.end}))return refused("candidate-evidence-mismatch");
    }
    // The compiler capture is an observed subrange of member access; no
    // extra scalar capture map path exists or is invented.
    const captureInside=(x: any)=>x.capturedReference.file===snapshot.unitPath&&x.capturedReference.start===x.memberAccess.start&&x.capturedReference.end<=x.memberAccess.end;
    if(!captureInside(o)||!captureInside(c)||source.slice(o.capturedReference.start,o.capturedReference.end)!==code.slice(c.capturedReference.start,c.capturedReference.end))return refused("candidate-evidence-mismatch");
    // Encoding allocation only after the byte count and full derived context
    // preflight succeeded, using the same lossless UTF-8 discipline.
    const bytes=new Uint8Array(byteLength),written=new TextEncoder().encodeInto(code,bytes);
    if(written.read!==code.length||written.written!==byteLength)return refused("candidate-evidence-mismatch");
    const textDigest=await contextDigest(bytes);
    return freezeData({status:"proved",original,candidate:{...candidate,source:code,textDigest},
      sourceBackedMap:mapped.map,sourceFreeMap:generated.map,
      standalone:{links:trip.before.links.length,operations:operations(trip.before.ir).length,diagnosticFingerprint:fingerprint(trip.before.diagnostics)}});
  }catch{return freezeData({status:"refused",reason:"invalid-context"});}
}

// LIRA-272: strict private replay metadata is only an identity assertion,
// not a saved proof, public exchange document or source-backed provenance.
const rowReplayVersion = "row-candidate-replay-v1";
export function rowReplayMetadata(metadata: any): any{
  const copy=dataRecord(metadata),fields=["version","originalDigest","candidateDigest","candidateTextDigest"];
  if(Object.keys(copy).length!==fields.length||!fields.every((f: any) =>Object.hasOwn(copy,f))||copy.version!==rowReplayVersion)
    contextError("Invalid replay metadata shape");
  for(const name of fields.slice(1))if(typeof copy[name]!=="string"||!(/^[0-9a-f]{64}$/).test(copy[name]))
    contextError("Invalid replay metadata digest");
  return Object.freeze(copy);
}
export async function replayInternalRowCandidate(input: any,metadata: any): Promise<any>{
  try{
    if(arguments.length!==2)contextError("Expected input and replay metadata");
    const copied=rowReplayMetadata(metadata);
    // The existing private candidate operation synchronously snapshots the
    // original input before its first await. Starting it here means neither
    // caller object is read again after asynchronous processing begins.
    const pending=proveInternalRowCandidate(input,copied.originalDigest);
    const proof=await pending;
    if(proof.status!=="proved")return freezeData({status:"refused",reason:proof.reason});
    if(proof.original.digest!==copied.originalDigest||proof.candidate.digest!==copied.candidateDigest||
       proof.candidate.textDigest!==copied.candidateTextDigest)return freezeData({status:"refused",reason:"candidate-mismatch"});
    // Project generated-only ranges from the checked substitution proof.
    // No original observations, map, source-backed report or checked token
    // crosses this private replay boundary.
    const map=proof.sourceFreeMap;
    if(!Array.isArray(map)||map.some((m: any) =>Object.hasOwn(m,"source")))return freezeData({status:"refused",reason:"canonical-map-refused"});
    return freezeData({status:"proved",version:rowReplayVersion,originalDigest:proof.original.digest,
      candidateDigest:proof.candidate.digest,candidateTextDigest:proof.candidate.textDigest,
      code:proof.candidate.source,sourceFreeMap:map});
  }catch{return freezeData({status:"refused",reason:"invalid-metadata"});}
}
