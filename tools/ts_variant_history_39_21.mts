// Reconstruct schema-38 through schema-20 variant history.
import { SCHEMA38_POLICY, SCHEMA37_POLICY, SCHEMA36_POLICY, SCHEMA35_POLICY, SCHEMA34_POLICY, SCHEMA33_POLICY, SCHEMA32_POLICY, SCHEMA31_POLICY, SCHEMA30_POLICY, SCHEMA29_POLICY, SCHEMA28_POLICY, SCHEMA27_POLICY, SCHEMA26_POLICY, SCHEMA25_POLICY, SCHEMA24_POLICY, SCHEMA23_POLICY, SCHEMA22_POLICY, SCHEMA21_POLICY, SCHEMA20_POLICY, SCHEMA20_HISTORY, SCHEMA21_PINS, SCHEMA21_HISTORY, SCHEMA22_PINS, SCHEMA22_HISTORY, SCHEMA23_PINS, SCHEMA23_HISTORY, SCHEMA24_PINS, SCHEMA24_HISTORY, SCHEMA25_PINS, SCHEMA25_HISTORY, SCHEMA26_PINS, SCHEMA26_HISTORY, SCHEMA27_PINS, SCHEMA27_HISTORY, SCHEMA28_PINS, SCHEMA28_HISTORY, SCHEMA29_PINS, SCHEMA29_HISTORY, SCHEMA30_PINS, SCHEMA30_HISTORY, SCHEMA31_PINS, SCHEMA31_HISTORY, SCHEMA32_PINS, SCHEMA32_HISTORY, SCHEMA33_PINS, SCHEMA33_HISTORY, SCHEMA34_PINS, SCHEMA34_HISTORY, SCHEMA35_PINS, SCHEMA35_HISTORY, SCHEMA36_PINS, SCHEMA36_HISTORY, SCHEMA37_PINS, SCHEMA37_HISTORY, SCHEMA38_PINS, SCHEMA38_HISTORY, SCHEMA39_PINS, variantDigest } from "./ts_variant_history_pins.mts";
import { reconstructedSchema39 } from "./ts_variant_history_58_40.mts";

function reconstructedSchema38(current: any){
  const registry=reconstructedSchema39(current);
  if(registry.schemaVersion!==39||variantDigest(registry.previousSchema38)!==variantDigest(SCHEMA38_HISTORY))throw Error('Invalid schema-38 history identity');
  const old=structuredClone(registry);old.schemaVersion=38;delete old.previousSchema38;
  for(const {proofId,...p} of (SCHEMA38_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA39_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-39 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA38_POLICY)throw Error('Schema-38 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema38History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA38_POLICY||variantDigest(reconstructedSchema38(registry))!==variantDigest(previous))throw Error('Historical schema-38 variant policy differs');
}
function reconstructedSchema37(current: any){
  const registry=reconstructedSchema38(current);
  if(registry.schemaVersion!==38||variantDigest(registry.previousSchema37)!==variantDigest(SCHEMA37_HISTORY))throw Error('Invalid schema-37 history identity');
  const old=structuredClone(registry);old.schemaVersion=37;delete old.previousSchema37;
  for(const {proofId,...p} of (SCHEMA37_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA38_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-38 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA37_POLICY)throw Error('Schema-37 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema37History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA37_POLICY||variantDigest(reconstructedSchema37(registry))!==variantDigest(previous))throw Error('Historical schema-37 variant policy differs');
}
function reconstructedSchema36(current: any){
  const registry=reconstructedSchema37(current);
  if(registry.schemaVersion!==37||variantDigest(registry.previousSchema36)!==variantDigest(SCHEMA36_HISTORY))throw Error('Invalid schema-36 history identity');
  const old=structuredClone(registry);old.schemaVersion=36;delete old.previousSchema36;
  for(const {proofId,...p} of (SCHEMA36_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA37_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-37 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA36_POLICY)throw Error('Schema-36 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema36History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA36_POLICY||variantDigest(reconstructedSchema36(registry))!==variantDigest(previous))throw Error('Historical schema-36 variant policy differs');
}
function reconstructedSchema35(current: any){
  const registry=reconstructedSchema36(current);
  if(registry.schemaVersion!==36||variantDigest(registry.previousSchema35)!==variantDigest(SCHEMA35_HISTORY))throw Error('Invalid schema-35 history identity');
  const old=structuredClone(registry);old.schemaVersion=35;delete old.previousSchema35;
  for(const {proofId,...p} of (SCHEMA35_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA36_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-36 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA35_POLICY)throw Error('Schema-35 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema35History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA35_POLICY||variantDigest(reconstructedSchema35(registry))!==variantDigest(previous))throw Error('Historical schema-35 variant policy differs');
}
function reconstructedSchema34(current: any){
  const registry=reconstructedSchema35(current);
  if(registry.schemaVersion!==35||variantDigest(registry.previousSchema34)!==variantDigest(SCHEMA34_HISTORY))throw Error('Invalid schema-34 history identity');
  const old=structuredClone(registry);old.schemaVersion=34;delete old.previousSchema34;
  for(const {proofId,...p} of (SCHEMA34_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA35_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-35 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA34_POLICY)throw Error('Schema-34 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema34History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA34_POLICY||variantDigest(reconstructedSchema34(registry))!==variantDigest(previous))throw Error('Historical schema-34 variant policy differs');
}
function reconstructedSchema33(current: any){
  const registry=reconstructedSchema34(current);
  if(registry.schemaVersion!==34||variantDigest(registry.previousSchema33)!==variantDigest(SCHEMA33_HISTORY))throw Error('Invalid schema-33 history identity');
  const old=structuredClone(registry);old.schemaVersion=33;delete old.previousSchema33;
  for(const {proofId,...p} of (SCHEMA33_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA34_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-34 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA33_POLICY)throw Error('Schema-33 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema33History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA33_POLICY||variantDigest(reconstructedSchema33(registry))!==variantDigest(previous))throw Error('Historical schema-33 variant policy differs');
}
function reconstructedSchema32(current: any){
  const registry=reconstructedSchema33(current);
  if(registry.schemaVersion!==33||variantDigest(registry.previousSchema32)!==variantDigest(SCHEMA32_HISTORY))throw Error('Invalid schema-32 history identity');
  const old=structuredClone(registry);old.schemaVersion=32;delete old.previousSchema32;
  for(const {proofId,...p} of (SCHEMA32_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA33_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-33 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA32_POLICY)throw Error('Schema-32 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema32History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA32_POLICY||variantDigest(reconstructedSchema32(registry))!==variantDigest(previous))throw Error('Historical schema-32 variant policy differs');
}
function reconstructedSchema31(current: any){
  const registry=reconstructedSchema32(current);
  if(registry.schemaVersion!==32||variantDigest(registry.previousSchema31)!==variantDigest(SCHEMA31_HISTORY))throw Error('Invalid schema-31 history identity');
  const old=structuredClone(registry);old.schemaVersion=31;delete old.previousSchema31;
  for(const {proofId,...p} of (SCHEMA31_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA32_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-32 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA31_POLICY)throw Error('Schema-31 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema31History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA31_POLICY||variantDigest(reconstructedSchema31(registry))!==variantDigest(previous))throw Error('Historical schema-31 variant policy differs');
}
function reconstructedSchema30(current: any){
  const registry=reconstructedSchema31(current);
  if(registry.schemaVersion!==31||variantDigest(registry.previousSchema30)!==variantDigest(SCHEMA30_HISTORY))throw Error('Invalid schema-30 history identity');
  const old=structuredClone(registry);old.schemaVersion=30;delete old.previousSchema30;
  for(const {proofId,...p} of (SCHEMA30_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA31_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-31 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA30_POLICY)throw Error('Schema-30 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema30History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA30_POLICY||variantDigest(reconstructedSchema30(registry))!==variantDigest(previous))throw Error('Historical schema-30 variant policy differs');
}
function reconstructedSchema29(current: any){
  const registry=reconstructedSchema30(current);
  if(registry.schemaVersion!==30||variantDigest(registry.previousSchema29)!==variantDigest(SCHEMA29_HISTORY))throw Error('Invalid schema-29 history identity');
  const old=structuredClone(registry);old.schemaVersion=29;delete old.previousSchema29;
  for(const {proofId,...p} of (SCHEMA29_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA30_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-30 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA29_POLICY)throw Error('Schema-29 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema29History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA29_POLICY||variantDigest(reconstructedSchema29(registry))!==variantDigest(previous))throw Error('Historical schema-29 variant policy differs');
}
function reconstructedSchema28(current: any){
  const registry=reconstructedSchema29(current);
  if(registry.schemaVersion!==29||variantDigest(registry.previousSchema28)!==variantDigest(SCHEMA28_HISTORY))throw Error('Invalid schema-28 history identity');
  const old=structuredClone(registry);old.schemaVersion=28;delete old.previousSchema28;
  for(const {proofId,...p} of (SCHEMA28_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA29_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-29 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA28_POLICY)throw Error('Schema-28 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema28History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA28_POLICY||variantDigest(reconstructedSchema28(registry))!==variantDigest(previous))throw Error('Historical schema-28 variant policy differs');
}
function reconstructedSchema27(current: any){
  const registry=reconstructedSchema28(current);
  if(registry.schemaVersion!==28||variantDigest(registry.previousSchema27)!==variantDigest(SCHEMA27_HISTORY))throw Error('Invalid schema-27 history identity');
  const old=structuredClone(registry);old.schemaVersion=27;delete old.previousSchema27;
  for(const {proofId,...p} of (SCHEMA27_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA28_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-28 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA27_POLICY)throw Error('Schema-27 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema27History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA27_POLICY||variantDigest(reconstructedSchema27(registry))!==variantDigest(previous))throw Error('Historical schema-27 variant policy differs');
}
function reconstructedSchema26(current: any){
  const registry=reconstructedSchema27(current);
  if(registry.schemaVersion!==27||variantDigest(registry.previousSchema26)!==variantDigest(SCHEMA26_HISTORY))throw Error('Invalid schema-26 history identity');
  const old=structuredClone(registry);old.schemaVersion=26;delete old.previousSchema26;
  for(const {proofId,...p} of (SCHEMA26_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA27_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-27 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA26_POLICY)throw Error('Schema-26 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema26History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA26_POLICY||variantDigest(reconstructedSchema26(registry))!==variantDigest(previous))throw Error('Historical schema-26 variant policy differs');
}
function reconstructedSchema25(current: any){
  const registry=reconstructedSchema26(current);
  if(registry.schemaVersion!==26||variantDigest(registry.previousSchema25)!==variantDigest(SCHEMA25_HISTORY))throw Error('Invalid schema-25 history identity');
  const old=structuredClone(registry);old.schemaVersion=25;delete old.previousSchema25;
  for(const {proofId,...p} of (SCHEMA25_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA26_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-26 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA25_POLICY)throw Error('Schema-25 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema25History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA25_POLICY||variantDigest(reconstructedSchema25(registry))!==variantDigest(previous))throw Error('Historical schema-25 variant policy differs');
}
function reconstructedSchema24(current: any){
  const registry=reconstructedSchema25(current);
  if(registry.schemaVersion!==25||variantDigest(registry.previousSchema24)!==variantDigest(SCHEMA24_HISTORY))throw Error('Invalid schema-24 history identity');
  const old=structuredClone(registry);old.schemaVersion=24;delete old.previousSchema24;
  for(const {proofId,...p} of (SCHEMA24_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA25_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-25 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA24_POLICY)throw Error('Schema-24 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema24History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA24_POLICY||variantDigest(reconstructedSchema24(registry))!==variantDigest(previous))throw Error('Historical schema-24 variant policy differs');
}
function reconstructedSchema23(current: any){
  const registry=reconstructedSchema24(current);
  if(registry.schemaVersion!==24||variantDigest(registry.previousSchema23)!==variantDigest(SCHEMA23_HISTORY))throw Error('Invalid schema-23 history identity');
  const old=structuredClone(registry);old.schemaVersion=23;delete old.previousSchema23;
  for(const {proofId,...p} of (SCHEMA23_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA24_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-24 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA23_POLICY)throw Error('Schema-23 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema23History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA23_POLICY||variantDigest(reconstructedSchema23(registry))!==variantDigest(previous))throw Error('Historical schema-23 variant policy differs');
}
function reconstructedSchema22(current: any){
  const registry=reconstructedSchema23(current);
  if(registry.schemaVersion!==23||variantDigest(registry.previousSchema22)!==variantDigest(SCHEMA22_HISTORY))throw Error('Invalid schema-22 history identity');
  const old=structuredClone(registry);old.schemaVersion=22;delete old.previousSchema22;
  for(const {proofId,...p} of (SCHEMA22_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA23_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-23 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA22_POLICY)throw Error('Schema-22 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema22History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA22_POLICY||variantDigest(reconstructedSchema22(registry))!==variantDigest(previous))throw Error('Historical schema-22 variant policy differs');
}
function reconstructedSchema21(current: any){
  const registry=reconstructedSchema22(current);
  if(registry.schemaVersion!==22||variantDigest(registry.previousSchema21)!==variantDigest(SCHEMA21_HISTORY))throw Error('Invalid schema-21 history identity');
  const old=structuredClone(registry);old.schemaVersion=21;delete old.previousSchema21;
  for(const {proofId,...p} of (SCHEMA21_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA22_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-22 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA21_POLICY)throw Error('Schema-21 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema21History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA21_POLICY||variantDigest(reconstructedSchema21(registry))!==variantDigest(previous))throw Error('Historical schema-21 variant policy differs');
}
export function reconstructedSchema20(current: any){
  const registry=reconstructedSchema21(current);
  if(registry.schemaVersion!==21||variantDigest(registry.previousSchema20)!==variantDigest(SCHEMA20_HISTORY))throw Error('Invalid schema-20 history identity');
  const old=structuredClone(registry);old.schemaVersion=20;delete old.previousSchema20;
  for(const {proofId,...p} of (SCHEMA20_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA21_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-21 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA20_POLICY)throw Error('Schema-20 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema20History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA20_POLICY||variantDigest(reconstructedSchema20(registry))!==variantDigest(previous))throw Error('Historical schema-20 variant policy differs');
}
