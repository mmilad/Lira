import { previewTypeScript } from "./typescript.mjs";

self.onmessage = ({ data }) => self.postMessage({
  id: data.id, result: previewTypeScript(data.input),
});
