// Reconstruct schema-58 through schema-39 variant history.
import { SCHEMA58_POLICY, SCHEMA57_POLICY, SCHEMA56_POLICY, SCHEMA55_POLICY, SCHEMA54_POLICY, SCHEMA53_POLICY, SCHEMA52_POLICY, SCHEMA51_POLICY, SCHEMA50_POLICY, SCHEMA49_POLICY, SCHEMA48_POLICY, SCHEMA47_POLICY, SCHEMA46_POLICY, SCHEMA45_POLICY, SCHEMA44_POLICY, SCHEMA43_POLICY, SCHEMA42_POLICY, SCHEMA41_POLICY, SCHEMA40_POLICY, SCHEMA39_POLICY, SCHEMA39_HISTORY, SCHEMA40_PINS, SCHEMA40_HISTORY, SCHEMA41_PINS, SCHEMA41_HISTORY, SCHEMA42_PINS, SCHEMA42_HISTORY, SCHEMA43_PINS, SCHEMA43_HISTORY, SCHEMA44_PINS, SCHEMA44_HISTORY, SCHEMA45_PINS, SCHEMA45_HISTORY, SCHEMA46_PINS, SCHEMA46_HISTORY, SCHEMA47_PINS, SCHEMA47_HISTORY, SCHEMA48_PINS, SCHEMA48_HISTORY, SCHEMA49_PINS, SCHEMA49_HISTORY, SCHEMA50_PINS, SCHEMA50_HISTORY, SCHEMA51_PINS, SCHEMA51_HISTORY, SCHEMA52_PINS, SCHEMA52_HISTORY, SCHEMA53_PINS, SCHEMA53_HISTORY, SCHEMA54_PINS, SCHEMA54_HISTORY, SCHEMA55_PINS, SCHEMA55_HISTORY, SCHEMA56_PINS, SCHEMA56_HISTORY, SCHEMA57_PINS, SCHEMA57_HISTORY, SCHEMA58_PINS, SCHEMA59_PINS, SCHEMA58_HISTORY, variantDigest } from "./ts_variant_history_pins.mts";

function reconstructedSchema58(registry: any){
  if(registry.schemaVersion!==59||variantDigest(registry.previousSchema58)!==variantDigest(SCHEMA58_HISTORY))throw Error('Invalid schema-58 history identity');
  const old=structuredClone(registry);old.schemaVersion=58;delete old.previousSchema58;
  for(const {scope,proofId,...p} of (SCHEMA58_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const successorPath=p.path==='api/typescript.mjs'?'api/typescript.mts':p.path==='api/index.mjs'?'api/index.mts':p.path;
    const i=pins?.findIndex((x: any) =>x.path===successorPath),next=SCHEMA59_PINS.find((x: any) =>x.path===successorPath);
    if(i===undefined||i<0||!next||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-59 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA58_POLICY)throw Error('Schema-58 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema58History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA58_POLICY||variantDigest(reconstructedSchema58(registry))!==variantDigest(previous))throw Error('Historical schema-58 variant policy differs');
}
function reconstructedSchema57(current: any){
  const registry=reconstructedSchema58(current);
  if(registry.schemaVersion!==58||variantDigest(registry.previousSchema57)!==variantDigest(SCHEMA57_HISTORY))throw Error('Invalid schema-57 history identity');
  const old=structuredClone(registry);old.schemaVersion=57;delete old.previousSchema57;
  for(const {scope,proofId,...p} of (SCHEMA57_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA58_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-58 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA57_POLICY)throw Error('Schema-57 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema57History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA57_POLICY||variantDigest(reconstructedSchema57(registry))!==variantDigest(previous))throw Error('Historical schema-57 variant policy differs');
}
function reconstructedSchema56(current: any){
  const registry=reconstructedSchema57(current);
  if(registry.schemaVersion!==57||variantDigest(registry.previousSchema56)!==variantDigest(SCHEMA56_HISTORY))throw Error('Invalid schema-56 history identity');
  const old=structuredClone(registry);old.schemaVersion=56;delete old.previousSchema56;
  for(const {scope,proofId,...p} of (SCHEMA56_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA57_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-57 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA56_POLICY)throw Error('Schema-56 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema56History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA56_POLICY||variantDigest(reconstructedSchema56(registry))!==variantDigest(previous))throw Error('Historical schema-56 variant policy differs');
}
function reconstructedSchema55(current: any){
  const registry=reconstructedSchema56(current);
  if(registry.schemaVersion!==56||variantDigest(registry.previousSchema55)!==variantDigest(SCHEMA55_HISTORY))throw Error('Invalid schema-55 history identity');
  const old=structuredClone(registry);old.schemaVersion=55;delete old.previousSchema55;
  for(const {scope,proofId,...p} of (SCHEMA55_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA56_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-56 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA55_POLICY)throw Error('Schema-55 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema55History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA55_POLICY||variantDigest(reconstructedSchema55(registry))!==variantDigest(previous))throw Error('Historical schema-55 variant policy differs');
}
function reconstructedSchema54(current: any){
  const registry=reconstructedSchema55(current);
  if(registry.schemaVersion!==55||variantDigest(registry.previousSchema54)!==variantDigest(SCHEMA54_HISTORY))throw Error('Invalid schema-54 history identity');
  const old=structuredClone(registry);old.schemaVersion=54;delete old.previousSchema54;
  for(const {scope,proofId,...p} of (SCHEMA54_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA55_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-55 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA54_POLICY)throw Error('Schema-54 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema54History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA54_POLICY||variantDigest(reconstructedSchema54(registry))!==variantDigest(previous))throw Error('Historical schema-54 variant policy differs');
}
function reconstructedSchema53(current: any){
  const registry=reconstructedSchema54(current);
  if(registry.schemaVersion!==54||variantDigest(registry.previousSchema53)!==variantDigest(SCHEMA53_HISTORY))throw Error('Invalid schema-53 history identity');
  const old=structuredClone(registry);old.schemaVersion=53;delete old.previousSchema53;
  for(const {scope,proofId,...p} of (SCHEMA53_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA54_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-54 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA53_POLICY)throw Error('Schema-53 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema53History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA53_POLICY||variantDigest(reconstructedSchema53(registry))!==variantDigest(previous))throw Error('Historical schema-53 variant policy differs');
}
function reconstructedSchema52(current: any){
  const registry=reconstructedSchema53(current);
  if(registry.schemaVersion!==53||variantDigest(registry.previousSchema52)!==variantDigest(SCHEMA52_HISTORY))throw Error('Invalid schema-52 history identity');
  const old=structuredClone(registry);old.schemaVersion=52;delete old.previousSchema52;
  for(const {scope,proofId,...p} of (SCHEMA52_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA53_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-53 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA52_POLICY)throw Error('Schema-52 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema52History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA52_POLICY||variantDigest(reconstructedSchema52(registry))!==variantDigest(previous))throw Error('Historical schema-52 variant policy differs');
}
function reconstructedSchema51(current: any){
  const registry=reconstructedSchema52(current);
  if(registry.schemaVersion!==52||variantDigest(registry.previousSchema51)!==variantDigest(SCHEMA51_HISTORY))throw Error('Invalid schema-51 history identity');
  const old=structuredClone(registry);old.schemaVersion=51;delete old.previousSchema51;
  for(const {scope,proofId,...p} of (SCHEMA51_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA52_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-52 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA51_POLICY)throw Error('Schema-51 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema51History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA51_POLICY||variantDigest(reconstructedSchema51(registry))!==variantDigest(previous))throw Error('Historical schema-51 variant policy differs');
}
function reconstructedSchema50(current: any){
  const registry=reconstructedSchema51(current);
  if(registry.schemaVersion!==51||variantDigest(registry.previousSchema50)!==variantDigest(SCHEMA50_HISTORY))throw Error('Invalid schema-50 history identity');
  const old=structuredClone(registry);old.schemaVersion=50;delete old.previousSchema50;
  for(const {scope,proofId,...p} of (SCHEMA50_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA51_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-51 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA50_POLICY)throw Error('Schema-50 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema50History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA50_POLICY||variantDigest(reconstructedSchema50(registry))!==variantDigest(previous))throw Error('Historical schema-50 variant policy differs');
}
function reconstructedSchema49(current: any){
  const registry=reconstructedSchema50(current);
  if(registry.schemaVersion!==50||variantDigest(registry.previousSchema49)!==variantDigest(SCHEMA49_HISTORY))throw Error('Invalid schema-49 history identity');
  const old=structuredClone(registry);old.schemaVersion=49;delete old.previousSchema49;
  for(const {scope,proofId,...p} of (SCHEMA49_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA50_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-50 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA49_POLICY)throw Error('Schema-49 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema49History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA49_POLICY||variantDigest(reconstructedSchema49(registry))!==variantDigest(previous))throw Error('Historical schema-49 variant policy differs');
}
function reconstructedSchema48(current: any){
  const registry=reconstructedSchema49(current);
  if(registry.schemaVersion!==49||variantDigest(registry.previousSchema48)!==variantDigest(SCHEMA48_HISTORY))throw Error('Invalid schema-48 history identity');
  const old=structuredClone(registry);old.schemaVersion=48;delete old.previousSchema48;
  for(const {scope,proofId,...p} of (SCHEMA48_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA49_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-49 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA48_POLICY)throw Error('Schema-48 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema48History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA48_POLICY||variantDigest(reconstructedSchema48(registry))!==variantDigest(previous))throw Error('Historical schema-48 variant policy differs');
}
function reconstructedSchema47(current: any){
  const registry=reconstructedSchema48(current);
  if(registry.schemaVersion!==48||variantDigest(registry.previousSchema47)!==variantDigest(SCHEMA47_HISTORY))throw Error('Invalid schema-47 history identity');
  const old=structuredClone(registry);old.schemaVersion=47;delete old.previousSchema47;
  for(const {scope,proofId,...p} of (SCHEMA47_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA48_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-48 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA47_POLICY)throw Error('Schema-47 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema47History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA47_POLICY||variantDigest(reconstructedSchema47(registry))!==variantDigest(previous))throw Error('Historical schema-47 variant policy differs');
}
function reconstructedSchema46(current: any){
  const registry=reconstructedSchema47(current);
  if(registry.schemaVersion!==47||variantDigest(registry.previousSchema46)!==variantDigest(SCHEMA46_HISTORY))throw Error('Invalid schema-46 history identity');
  const old=structuredClone(registry);old.schemaVersion=46;delete old.previousSchema46;
  for(const {scope,proofId,...p} of (SCHEMA46_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA47_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-47 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA46_POLICY)throw Error('Schema-46 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema46History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA46_POLICY||variantDigest(reconstructedSchema46(registry))!==variantDigest(previous))throw Error('Historical schema-46 variant policy differs');
}
function reconstructedSchema45(current: any){
  const registry=reconstructedSchema46(current);
  if(registry.schemaVersion!==46||variantDigest(registry.previousSchema45)!==variantDigest(SCHEMA45_HISTORY))throw Error('Invalid schema-45 history identity');
  const old=structuredClone(registry);old.schemaVersion=45;delete old.previousSchema45;
  for(const {scope,proofId,...p} of (SCHEMA45_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA46_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-46 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA45_POLICY)throw Error('Schema-45 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema45History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA45_POLICY||variantDigest(reconstructedSchema45(registry))!==variantDigest(previous))throw Error('Historical schema-45 variant policy differs');
}
function reconstructedSchema44(current: any){
  const registry=reconstructedSchema45(current);
  if(registry.schemaVersion!==45||variantDigest(registry.previousSchema44)!==variantDigest(SCHEMA44_HISTORY))throw Error('Invalid schema-44 history identity');
  const old=structuredClone(registry);old.schemaVersion=44;delete old.previousSchema44;
  for(const {scope,proofId,...p} of (SCHEMA44_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA45_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-45 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA44_POLICY)throw Error('Schema-44 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema44History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA44_POLICY||variantDigest(reconstructedSchema44(registry))!==variantDigest(previous))throw Error('Historical schema-44 variant policy differs');
}
function reconstructedSchema43(current: any){
  const registry=reconstructedSchema44(current);
  if(registry.schemaVersion!==44||variantDigest(registry.previousSchema43)!==variantDigest(SCHEMA43_HISTORY))throw Error('Invalid schema-43 history identity');
  const old=structuredClone(registry);old.schemaVersion=43;delete old.previousSchema43;
  for(const {scope,proofId,...p} of (SCHEMA43_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA44_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-44 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA43_POLICY)throw Error('Schema-43 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema43History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA43_POLICY||variantDigest(reconstructedSchema43(registry))!==variantDigest(previous))throw Error('Historical schema-43 variant policy differs');
}
function reconstructedSchema42(current: any){
  const registry=reconstructedSchema43(current);
  if(registry.schemaVersion!==43||variantDigest(registry.previousSchema42)!==variantDigest(SCHEMA42_HISTORY))throw Error('Invalid schema-42 history identity');
  const old=structuredClone(registry);old.schemaVersion=42;delete old.previousSchema42;
  for(const {scope,proofId,...p} of (SCHEMA42_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA43_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-43 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA42_POLICY)throw Error('Schema-42 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema42History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA42_POLICY||variantDigest(reconstructedSchema42(registry))!==variantDigest(previous))throw Error('Historical schema-42 variant policy differs');
}
function reconstructedSchema41(current: any){
  const registry=reconstructedSchema42(current);
  if(registry.schemaVersion!==42||variantDigest(registry.previousSchema41)!==variantDigest(SCHEMA41_HISTORY))throw Error('Invalid schema-41 history identity');
  const old=structuredClone(registry);old.schemaVersion=41;delete old.previousSchema41;
  for(const {scope,proofId,...p} of (SCHEMA41_HISTORY.supersededPins as any)){
    const pins=scope==='shared'?old.sharedPins:old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA42_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-42 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA41_POLICY)throw Error('Schema-41 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema41History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA41_POLICY||variantDigest(reconstructedSchema41(registry))!==variantDigest(previous))throw Error('Historical schema-41 variant policy differs');
}
function reconstructedSchema40(current: any){
  const registry=reconstructedSchema41(current);
  if(registry.schemaVersion!==41||variantDigest(registry.previousSchema40)!==variantDigest(SCHEMA40_HISTORY))throw Error('Invalid schema-40 history identity');
  const old=structuredClone(registry);old.schemaVersion=40;delete old.previousSchema40;
  for(const {proofId,...p} of (SCHEMA40_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA41_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-41 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA40_POLICY)throw Error('Schema-40 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema40History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA40_POLICY||variantDigest(reconstructedSchema40(registry))!==variantDigest(previous))throw Error('Historical schema-40 variant policy differs');
}
export function reconstructedSchema39(current: any){
  const registry=reconstructedSchema40(current);
  if(registry.schemaVersion!==40||variantDigest(registry.previousSchema39)!==variantDigest(SCHEMA39_HISTORY))throw Error('Invalid schema-39 history identity');
  const old=structuredClone(registry);old.schemaVersion=39;delete old.previousSchema39;
  for(const {proofId,...p} of (SCHEMA39_HISTORY.supersededPins as any)){
    const pins=old.mappings.find((m: any) =>m.id===proofId)?.helperPins;
    const i=pins?.findIndex((x: any) =>x.path===p.path),next=SCHEMA40_PINS.find((x: any) =>x.path===p.path);
    if(i===undefined||i<0||variantDigest(pins[i])!==variantDigest(next))throw Error('Unreviewed schema-40 successor');
    pins[i]=p;
  }
  if(variantDigest(old)!==SCHEMA39_POLICY)throw Error('Schema-39 variant policy cannot be reconstructed');
  return old;
}
export function assertVariantSchema39History(previous: any,registry: any){
  if(variantDigest(previous)!==SCHEMA39_POLICY||variantDigest(reconstructedSchema39(registry))!==variantDigest(previous))throw Error('Historical schema-39 variant policy differs');
}
