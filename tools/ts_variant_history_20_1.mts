// Reconstruct schema-19 through schema-1 variant history and check historical facts.
import { REGISTRY, SCHEMA19_POLICY, SCHEMA18_POLICY, SCHEMA17_POLICY, SCHEMA16_POLICY, SCHEMA15_POLICY, SCHEMA14_POLICY, SCHEMA13_POLICY, SCHEMA12_POLICY, SCHEMA11_POLICY, SCHEMA10_POLICY, SCHEMA9_POLICY, SCHEMA8_POLICY, SCHEMA7_POLICY, SCHEMA6_POLICY, SCHEMA5_POLICY, SCHEMA4_POLICY, SCHEMA3_POLICY, SCHEMA2_POLICY, PREVIOUS_POLICY, PREVIOUS_REGISTRY_COMMIT, OLD_EMITTER, SUCCESSOR_HELPERS, SCHEMA2_REGISTRY_COMMIT, SCHEMA2_RUNNER, SCHEMA2_TYPE_LEAF, CURRENT_RUNNER, CURRENT_TYPE_LEAF, OLD_CALLABLE, CURRENT_CALLABLE, SCHEMA3_HISTORY, CONSTRUCTION_EMITTER, CONSTRUCTION_RUNNER, SCHEMA4_HISTORY, SCHEMA5_HISTORY, SCHEMA6_PINS, SCHEMA6_HISTORY, SCHEMA7_PINS, SCHEMA7_HISTORY, SCHEMA8_PINS, SCHEMA8_HISTORY, SCHEMA9_PINS, SCHEMA9_HISTORY, SCHEMA10_PINS, SCHEMA10_HISTORY, SCHEMA11_PINS, SCHEMA11_HISTORY, SCHEMA12_PINS, SCHEMA12_HISTORY, SCHEMA13_PINS, SCHEMA13_HISTORY, SCHEMA14_PINS, SCHEMA14_HISTORY, SCHEMA15_PINS, SCHEMA15_HISTORY, SCHEMA16_PINS, SCHEMA16_HISTORY, SCHEMA17_PINS, SCHEMA17_HISTORY, SCHEMA18_PINS, SCHEMA18_HISTORY, SCHEMA19_PINS, SCHEMA19_HISTORY, SCHEMA20_PINS, SCHEMA20_HISTORY, SCHEMA21_HISTORY, SCHEMA22_HISTORY, SCHEMA23_HISTORY, SCHEMA24_HISTORY, SCHEMA25_HISTORY, SCHEMA26_HISTORY, SCHEMA27_HISTORY, SCHEMA28_HISTORY, SCHEMA29_HISTORY, SCHEMA30_HISTORY, SCHEMA31_HISTORY, SCHEMA32_HISTORY, SCHEMA33_HISTORY, SCHEMA34_HISTORY, SCHEMA35_HISTORY, SCHEMA36_HISTORY, SCHEMA37_HISTORY, SCHEMA38_HISTORY, SCHEMA39_HISTORY, SCHEMA40_HISTORY, SCHEMA41_HISTORY, SCHEMA42_HISTORY, SCHEMA43_HISTORY, SCHEMA44_HISTORY, SCHEMA45_HISTORY, SCHEMA46_HISTORY, SCHEMA47_HISTORY, SCHEMA48_HISTORY, SCHEMA49_HISTORY, SCHEMA50_HISTORY, SCHEMA51_HISTORY, SCHEMA52_HISTORY, SCHEMA53_HISTORY, SCHEMA54_HISTORY, SCHEMA55_HISTORY, SCHEMA56_HISTORY, SCHEMA57_HISTORY, SCHEMA58_HISTORY, SCHEMA2_HISTORY, HISTORY_PINS, variantDigest, previousPolicy } from "./ts_variant_history_pins.mts";
import { assertVariantSchema58History, assertVariantSchema57History, assertVariantSchema56History, assertVariantSchema55History, assertVariantSchema54History, assertVariantSchema53History, assertVariantSchema52History, assertVariantSchema51History, assertVariantSchema50History, assertVariantSchema49History, assertVariantSchema48History, assertVariantSchema47History, assertVariantSchema46History, assertVariantSchema45History, assertVariantSchema44History, assertVariantSchema43History, assertVariantSchema42History, assertVariantSchema41History, assertVariantSchema40History, assertVariantSchema39History } from "./ts_variant_history_58_40.mts";
import { assertVariantSchema38History, assertVariantSchema37History, assertVariantSchema36History, assertVariantSchema35History, assertVariantSchema34History, assertVariantSchema33History, assertVariantSchema32History, assertVariantSchema31History, assertVariantSchema30History, assertVariantSchema29History, assertVariantSchema28History, assertVariantSchema27History, assertVariantSchema26History, assertVariantSchema25History, assertVariantSchema24History, assertVariantSchema23History, assertVariantSchema22History, assertVariantSchema21History, reconstructedSchema20, assertVariantSchema20History } from "./ts_variant_history_39_21.mts";

function reconstructedSchema19(current: any){
  const registry=reconstructedSchema20(current);
  if(registry.schemaVersion!==20||variantDigest(registry.previousSchema19)!==variantDigest(SCHEMA19_HISTORY))throw Error('Invalid schema-19 history identity');
  const old=structuredClone(registry);old.schemaVersion=19;delete old.previousSchema19;
  for(const {proofId,...p} of (SCHEMA19_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA20_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-20 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA19_POLICY)throw Error('Schema-19 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema19History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA19_POLICY||variantDigest(reconstructedSchema19(registry))!==variantDigest(previous))throw Error('Historical schema-19 variant policy differs');
}
function reconstructedSchema18(current: any){
  const registry=reconstructedSchema19(current);
  if(registry.schemaVersion!==19||variantDigest(registry.previousSchema18)!==variantDigest(SCHEMA18_HISTORY))throw Error('Invalid schema-18 history identity');
  const old=structuredClone(registry);old.schemaVersion=18;delete old.previousSchema18;
  for(const {proofId,...p} of (SCHEMA18_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA19_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-19 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA18_POLICY)throw Error('Schema-18 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema18History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA18_POLICY||variantDigest(reconstructedSchema18(registry))!==variantDigest(previous))throw Error('Historical schema-18 variant policy differs');
}
function reconstructedSchema17(current: any){
  const registry=reconstructedSchema18(current);
  if(registry.schemaVersion!==18||variantDigest(registry.previousSchema17)!==variantDigest(SCHEMA17_HISTORY))throw Error('Invalid schema-17 history identity');
  const old=structuredClone(registry);old.schemaVersion=17;delete old.previousSchema17;
  for(const {proofId,...p} of (SCHEMA17_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA18_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-18 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA17_POLICY)throw Error('Schema-17 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema17History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA17_POLICY||variantDigest(reconstructedSchema17(registry))!==variantDigest(previous))throw Error('Historical schema-17 variant policy differs');
}
function reconstructedSchema16(current: any){
  const registry=reconstructedSchema17(current);
  if(registry.schemaVersion!==17||variantDigest(registry.previousSchema16)!==variantDigest(SCHEMA16_HISTORY))throw Error('Invalid schema-16 history identity');
  const old=structuredClone(registry);old.schemaVersion=16;delete old.previousSchema16;
  for(const {proofId,...p} of (SCHEMA16_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA17_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-17 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA16_POLICY)throw Error('Schema-16 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema16History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA16_POLICY||variantDigest(reconstructedSchema16(registry))!==variantDigest(previous))throw Error('Historical schema-16 variant policy differs');
}
function reconstructedSchema15(current: any){
  const registry=reconstructedSchema16(current);
  if(registry.schemaVersion!==16||variantDigest(registry.previousSchema15)!==variantDigest(SCHEMA15_HISTORY))throw Error('Invalid schema-15 history identity');
  const old=structuredClone(registry);old.schemaVersion=15;delete old.previousSchema15;
  for(const {proofId,...p} of (SCHEMA15_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA16_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-16 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA15_POLICY)throw Error('Schema-15 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema15History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA15_POLICY||variantDigest(reconstructedSchema15(registry))!==variantDigest(previous))throw Error('Historical schema-15 variant policy differs');
}
function reconstructedSchema14(current: any){
  const registry=reconstructedSchema15(current);
  if(registry.schemaVersion!==15||variantDigest(registry.previousSchema14)!==variantDigest(SCHEMA14_HISTORY))throw Error('Invalid schema-14 history identity');
  const old=structuredClone(registry);old.schemaVersion=14;delete old.previousSchema14;
  for(const {proofId,...p} of (SCHEMA14_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA15_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-15 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA14_POLICY)throw Error('Schema-14 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema14History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA14_POLICY||variantDigest(reconstructedSchema14(registry))!==variantDigest(previous))throw Error('Historical schema-14 variant policy differs');
}
function reconstructedSchema13(current: any){
  const registry=reconstructedSchema14(current);
  if(registry.schemaVersion!==14||variantDigest(registry.previousSchema13)!==variantDigest(SCHEMA13_HISTORY))throw Error('Invalid schema-13 history identity');
  const old=structuredClone(registry);old.schemaVersion=13;delete old.previousSchema13;
  for(const {proofId,...p} of (SCHEMA13_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA14_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-14 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA13_POLICY)throw Error('Schema-13 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema13History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA13_POLICY||variantDigest(reconstructedSchema13(registry))!==variantDigest(previous))throw Error('Historical schema-13 variant policy differs');
}
function reconstructedSchema12(current: any){
  const registry=reconstructedSchema13(current);
  if(registry.schemaVersion!==13||variantDigest(registry.previousSchema12)!==variantDigest(SCHEMA12_HISTORY))throw Error('Invalid schema-12 history identity');
  const old=structuredClone(registry);old.schemaVersion=12;delete old.previousSchema12;
  for(const {proofId,...p} of (SCHEMA12_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA13_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-13 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA12_POLICY)throw Error('Schema-12 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema12History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA12_POLICY||variantDigest(reconstructedSchema12(registry))!==variantDigest(previous))throw Error('Historical schema-12 variant policy differs');
}
function reconstructedSchema11(current: any){
  const registry=reconstructedSchema12(current);
  if(registry.schemaVersion!==12||variantDigest(registry.previousSchema11)!==variantDigest(SCHEMA11_HISTORY))throw Error('Invalid schema-11 history identity');
  const old=structuredClone(registry);old.schemaVersion=11;delete old.previousSchema11;
  for(const {proofId,...p} of (SCHEMA11_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA12_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-12 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA11_POLICY)throw Error('Schema-11 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema11History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA11_POLICY||variantDigest(reconstructedSchema11(registry))!==variantDigest(previous))throw Error('Historical schema-11 variant policy differs');
}
function reconstructedSchema10(current: any){
  const registry=reconstructedSchema11(current);
  if(registry.schemaVersion!==11||variantDigest(registry.previousSchema10)!==variantDigest(SCHEMA10_HISTORY))throw Error('Invalid schema-10 history identity');
  const old=structuredClone(registry);old.schemaVersion=10;delete old.previousSchema10;
  for(const {proofId,...p} of (SCHEMA10_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA11_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-11 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA10_POLICY)throw Error('Schema-10 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema10History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA10_POLICY||variantDigest(reconstructedSchema10(registry))!==variantDigest(previous))throw Error('Historical schema-10 variant policy differs');
}
function reconstructedSchema9(current: any){
  const registry=reconstructedSchema10(current);
  if(registry.schemaVersion!==10||variantDigest(registry.previousSchema9)!==variantDigest(SCHEMA9_HISTORY))throw Error('Invalid schema-9 history identity');
  const old=structuredClone(registry);old.schemaVersion=9;delete old.previousSchema9;
  for(const {proofId,...p} of (SCHEMA9_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA10_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-10 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA9_POLICY)throw Error('Schema-9 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema9History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA9_POLICY||variantDigest(reconstructedSchema9(registry))!==variantDigest(previous))throw Error('Historical schema-9 variant policy differs');
}
function reconstructedSchema8(current: any){
  const registry=reconstructedSchema9(current);
  if(registry.schemaVersion!==9||variantDigest(registry.previousSchema8)!==variantDigest(SCHEMA8_HISTORY))throw Error('Invalid schema-8 history identity');
  const old=structuredClone(registry);old.schemaVersion=8;delete old.previousSchema8;
  for(const {proofId,...p} of (SCHEMA8_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA9_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-9 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA8_POLICY)throw Error('Schema-8 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema8History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA8_POLICY||variantDigest(reconstructedSchema8(registry))!==variantDigest(previous))throw Error('Historical schema-8 variant policy differs');
}
function reconstructedSchema7(current: any){
  const registry=reconstructedSchema8(current);
  if(registry.schemaVersion!==8||variantDigest(registry.previousSchema7)!==variantDigest(SCHEMA7_HISTORY))throw Error('Invalid schema-7 history identity');
  const old=structuredClone(registry);old.schemaVersion=7;delete old.previousSchema7;
  for(const {proofId,...p} of (SCHEMA7_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA8_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-8 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA7_POLICY)throw Error('Schema-7 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema7History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA7_POLICY||variantDigest(reconstructedSchema7(registry))!==variantDigest(previous))throw Error('Historical schema-7 variant policy differs');
}
function reconstructedSchema6(current: any){
  const registry=reconstructedSchema7(current);
  if(registry.schemaVersion!==7||variantDigest(registry.previousSchema6)!==variantDigest(SCHEMA6_HISTORY))throw Error('Invalid schema-6 history identity');
  const old=structuredClone(registry);old.schemaVersion=6;delete old.previousSchema6;
  for(const {proofId,...p} of (SCHEMA6_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA7_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-7 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA6_POLICY)throw Error('Schema-6 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema6History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA6_POLICY||variantDigest(reconstructedSchema6(registry))!==variantDigest(previous))throw Error('Historical schema-6 variant policy differs');
}
function reconstructedSchema5(current: any){
  const registry=reconstructedSchema6(current);
  if(registry.schemaVersion!==6||variantDigest(registry.previousSchema5)!==variantDigest(SCHEMA5_HISTORY))throw Error('Invalid schema-5 history identity');
  const old=structuredClone(registry);old.schemaVersion=5;delete old.previousSchema5;
  for(const {scope,proofId,...p} of (SCHEMA5_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA6_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-6 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA5_POLICY)throw Error('Schema-5 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema5History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA5_POLICY||variantDigest(reconstructedSchema5(registry))!==variantDigest(previous))throw Error('Historical schema-5 variant policy differs');
}
function reconstructedSchema4(current: any){
  const registry=reconstructedSchema5(current);
  if(registry.schemaVersion!==5||variantDigest(registry.previousSchema4)!==variantDigest(SCHEMA4_HISTORY))throw Error('Invalid schema-4 history identity');
  const old=structuredClone(registry);old.schemaVersion=4;delete old.previousSchema4;
  const i=old.sharedPins.findIndex((p: any) =>p.path===CONSTRUCTION_RUNNER.path),mapping=old.mappings.find((m: any) =>m.id==='trivia-line-gap'),j=mapping?.helperPins.findIndex((p: any) =>p.path===CONSTRUCTION_EMITTER.path);
  if(i<0||j===undefined||j<0||variantDigest(old.sharedPins[i])!==variantDigest(CONSTRUCTION_RUNNER)||variantDigest(mapping.helperPins[j])!==variantDigest(CONSTRUCTION_EMITTER))throw Error('Unreviewed construction helper successor');
  old.sharedPins[i]=CURRENT_RUNNER;mapping.helperPins[j]=SUCCESSOR_HELPERS[0];
  if(variantDigest(old)!==SCHEMA4_POLICY)throw Error('Schema-4 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema4History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA4_POLICY||variantDigest(reconstructedSchema4(registry))!==variantDigest(previous))throw Error('Historical schema-4 variant policy differs');
}
function reconstructedSchema3(current: any){
  const registry=reconstructedSchema4(current);
  if(registry.schemaVersion!==4||variantDigest(registry.previousSchema3)!==variantDigest(SCHEMA3_HISTORY))throw Error('Invalid schema-3 history identity');
  const old=structuredClone(registry);old.schemaVersion=3;delete old.previousSchema3;
  const mapping=old.mappings.find((m: any) =>m.id==='callable-self');
  if(!mapping||variantDigest(mapping.fixture)!==variantDigest(CURRENT_CALLABLE))throw Error('Unreviewed callable fixture successor');
  mapping.fixture=OLD_CALLABLE;
  if(variantDigest(old)!==SCHEMA3_POLICY)throw Error('Schema-3 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema3History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA3_POLICY||variantDigest(reconstructedSchema3(registry))!==variantDigest(previous))throw Error('Historical schema-3 variant policy differs');
}
function reconstructedSchema2(current: any) {
  const registry=reconstructedSchema3(current);
  if(registry.schemaVersion!==3||variantDigest(registry.previousSchema2)!==variantDigest(SCHEMA2_HISTORY))throw Error('Invalid schema-2 history identity');
  const old=structuredClone(registry);old.schemaVersion=2;delete old.previousSchema2;
  const i=old.sharedPins.findIndex((p: any) =>p.path===CURRENT_RUNNER.path),mapping=old.mappings.find((m: any) =>m.id==='trivia-line-gap'),j=mapping?.helperPins.findIndex((p: any) =>p.path===CURRENT_TYPE_LEAF.path);
  if(i<0||j===undefined||j<0||variantDigest(old.sharedPins[i])!==variantDigest(CURRENT_RUNNER)||variantDigest(mapping.helperPins[j])!==variantDigest(CURRENT_TYPE_LEAF))throw Error('Unreviewed schema-3 current helper successor');
  old.sharedPins[i]=SCHEMA2_RUNNER;mapping.helperPins[j]=SCHEMA2_TYPE_LEAF;
  if(variantDigest(old)!==SCHEMA2_POLICY)throw Error('Schema-2 variant policy cannot be reconstructed');
  return old;
}
export function reconstructedPrevious(current: any){
  const registry=reconstructedSchema2(current);
  if(registry.schemaVersion!==2||variantDigest(registry.previousPolicy)!==variantDigest(previousPolicy))throw Error('Invalid previous variant policy identity');
  const old=structuredClone(registry);old.schemaVersion=1;delete old.previousPolicy;
  const mapping=old.mappings.find((m: any) =>m.id==='trivia-line-gap'),i=mapping?.helperPins.findIndex((p: any) =>p.path===OLD_EMITTER.path);
  if(i===undefined||i<0||variantDigest(mapping.helperPins.slice(i,i+2))!==variantDigest(SUCCESSOR_HELPERS))throw Error('Unreviewed trivia helper successor');
  mapping.helperPins.splice(i,2,OLD_EMITTER);
  if(variantDigest(old)!==PREVIOUS_POLICY)throw Error('Original variant policy cannot be reconstructed');
  return old;
}
// Pure check also used with actual historical Git bytes at execution.
export function assertVariantSchema2History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA2_POLICY||variantDigest(reconstructedSchema2(registry))!==variantDigest(previous))throw Error("Historical schema-2 variant policy differs");
}
export function assertVariantSuccessorHistory(previous: any,registry: any){
  if(variantDigest(previous)!==PREVIOUS_POLICY||variantDigest(reconstructedPrevious(registry))!==variantDigest(previous))throw Error('Historical variant policy differs');
}

// Both execution surfaces use the same fixed history pins and reconstruction.
export function assertVariantHistoryFacts(facts: any,registry: any) {
  for(const p of (HISTORY_PINS as any))if(facts.file(p.originCommit,p.path)?.oid!==p.blob)throw Error('Historical variant pin differs: '+p.path);
  assertVariantSuccessorHistory(JSON.parse(facts.file(PREVIOUS_REGISTRY_COMMIT,REGISTRY).content),registry);
  assertVariantSchema2History(JSON.parse(facts.file(SCHEMA2_REGISTRY_COMMIT,REGISTRY).content),registry);
  assertVariantSchema3History(JSON.parse(facts.file(SCHEMA3_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema4History(JSON.parse(facts.file(SCHEMA4_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema5History(JSON.parse(facts.file(SCHEMA5_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema6History(JSON.parse(facts.file(SCHEMA6_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema7History(JSON.parse(facts.file(SCHEMA7_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema8History(JSON.parse(facts.file(SCHEMA8_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema9History(JSON.parse(facts.file(SCHEMA9_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema10History(JSON.parse(facts.file(SCHEMA10_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema11History(JSON.parse(facts.file(SCHEMA11_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema12History(JSON.parse(facts.file(SCHEMA12_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema13History(JSON.parse(facts.file(SCHEMA13_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema14History(JSON.parse(facts.file(SCHEMA14_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema15History(JSON.parse(facts.file(SCHEMA15_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema16History(JSON.parse(facts.file(SCHEMA16_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema17History(JSON.parse(facts.file(SCHEMA17_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema18History(JSON.parse(facts.file(SCHEMA18_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema19History(JSON.parse(facts.file(SCHEMA19_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema20History(JSON.parse(facts.file(SCHEMA20_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema21History(JSON.parse(facts.file(SCHEMA21_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema22History(JSON.parse(facts.file(SCHEMA22_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema23History(JSON.parse(facts.file(SCHEMA23_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema24History(JSON.parse(facts.file(SCHEMA24_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema25History(JSON.parse(facts.file(SCHEMA25_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema26History(JSON.parse(facts.file(SCHEMA26_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema27History(JSON.parse(facts.file(SCHEMA27_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema28History(JSON.parse(facts.file(SCHEMA28_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema29History(JSON.parse(facts.file(SCHEMA29_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema30History(JSON.parse(facts.file(SCHEMA30_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema31History(JSON.parse(facts.file(SCHEMA31_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema32History(JSON.parse(facts.file(SCHEMA32_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema33History(JSON.parse(facts.file(SCHEMA33_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema34History(JSON.parse(facts.file(SCHEMA34_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema35History(JSON.parse(facts.file(SCHEMA35_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema36History(JSON.parse(facts.file(SCHEMA36_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema37History(JSON.parse(facts.file(SCHEMA37_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema38History(JSON.parse(facts.file(SCHEMA38_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema39History(JSON.parse(facts.file(SCHEMA39_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema40History(JSON.parse(facts.file(SCHEMA40_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema41History(JSON.parse(facts.file(SCHEMA41_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema42History(JSON.parse(facts.file(SCHEMA42_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema43History(JSON.parse(facts.file(SCHEMA43_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema44History(JSON.parse(facts.file(SCHEMA44_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema45History(JSON.parse(facts.file(SCHEMA45_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema46History(JSON.parse(facts.file(SCHEMA46_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema47History(JSON.parse(facts.file(SCHEMA47_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema48History(JSON.parse(facts.file(SCHEMA48_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema49History(JSON.parse(facts.file(SCHEMA49_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema50History(JSON.parse(facts.file(SCHEMA50_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema51History(JSON.parse(facts.file(SCHEMA51_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema52History(JSON.parse(facts.file(SCHEMA52_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema53History(JSON.parse(facts.file(SCHEMA53_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema54History(JSON.parse(facts.file(SCHEMA54_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema55History(JSON.parse(facts.file(SCHEMA55_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema56History(JSON.parse(facts.file(SCHEMA56_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema57History(JSON.parse(facts.file(SCHEMA57_HISTORY.registryCommit,REGISTRY).content),registry);
  assertVariantSchema58History(JSON.parse(facts.file(SCHEMA58_HISTORY.registryCommit,REGISTRY).content),registry);
}
