import { converter, failure, render } from "./preview.mjs";

self.onmessage = async ({ data: { id, input } }) => {
  let result;
  try {
    if (input?.from === "py" || input?.reader === "py") {
      const { python } = await import("../api/python.mjs");
      result = input.from === "py" && input.source.length > 20000
        ? failure("Python exceeds 20,000 characters.") : render(converter(python)({ from: input.from, source: input.source }));
    } else {
      const { previewTypeScript } = await import("./typescript.mjs");
      result = previewTypeScript(input);
    }
  } catch (error) {
    result = failure("Cannot load or run the source reader. " + error.message);
  }
  self.postMessage({ id, result });
};
