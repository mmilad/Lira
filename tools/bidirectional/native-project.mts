// Public native-project entry. Internals import the owner modules directly.
export { suppliedBareOracle, nativeDiagnostic } from "./native-project-host.mts";
export { compareNativeImports } from "./native-project-compare.mts";
export { proveInternalRowDependency, proveInternalRowCandidate, replayInternalRowCandidate } from "./native-project-proof.mts";
