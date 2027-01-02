import { converter, failure, render } from "./preview.mts";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<{ id: number; input: string | { from?: string; reader?: string; source: string } }>) => void) | null;
  postMessage: (message: unknown) => void;
};

workerScope.onmessage = async ({ data: { id, input } }) => {
  let result;
  try {
    const request = typeof input === "string" ? null : input;
    if (request?.from === "py" || request?.reader === "py") {
      const { python } = await import("../api/python.mts");
      result = request.from === "py" && request.source.length > 20000
        ? failure("Python exceeds 20,000 characters.") : render(converter(python)({ from: request.from ?? "py", source: request.source }));
    } else {
      const { previewTypeScript } = await import("./typescript.mts");
      result = previewTypeScript(input);
    }
  } catch (error) {
    result = failure("Cannot load or run the source reader. " + (error instanceof Error ? error.message : String(error)));
  }
  workerScope.postMessage({ id, result });
};
