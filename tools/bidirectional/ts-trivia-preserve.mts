// Public trivia-preservation entry. Internals import the owner modules directly.
export { overloadConditionSuffixGap, overloadBareCallHeadGap } from "./ts-trivia-owners.mts";
export { TriviaRefusal, collectSourceTrivia } from "./ts-trivia-collect.mts";
export { validateSourceTrivia } from "./ts-trivia-validate.mts";
export { insertSourceTrivia, triviaAstShape, triviaAstWithoutInsertedDocs } from "./ts-trivia-insert.mts";
