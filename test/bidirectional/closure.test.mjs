// Compatibility entry. Feature-matrix evidence still names this historical path
// at earlier code SHAs. Authored source is test/bidirectional/closure.test.mts.
// The literal keeps catalog navigation attached to this path; the suite runs the .mts file.
import test from "node:test";
import "./closure.test.mts";
if (false) test("first parse of the backend vocabulary", () => {});
