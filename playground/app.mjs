import { examples } from "./examples.mjs";
import { keywords, rejectedEdit, usedKeywords, wordIssues } from "./editor.mjs";
import { preview, previewJSON, failure } from "./preview.mjs";

const $ = selector => document.querySelector(selector);
const editor = $("#source");
const language = $("#language");
const swap = $("#swapButton");
const names = { lira: "Lira", ts: "TypeScript", py: "Python", json: "JSON DSL" };
const hints = {
  lira: $("#hint").textContent,
  py: "Try a typed function with float, str or bool. Python-only syntax stays in Python.",
  ts: "Use typed functions for Lira output. Source stays in this tab.",
  json: "Edit the module and body of a Lira JSON document.",
};
const drafts = new Map();
let mode = "lira", revision = 0, worker, waiting, explicitRequest;
const sample = $("#example");
const manual = $("#manual");
const result = $("#generated");
const copy = $("#copyButton");
const status = $("#validation");
const target = () => $('input[name="target"]:checked').value;
let last = "", selection = [0, 0], unit, timeout, noticeTimer;
const otherKeywords = new Set("let const new def from import as None True False pass self".split(" "));

function notify(message) {
  const box = $("#notice");
  clearTimeout(noticeTimer);
  box.textContent = message;
  box.hidden = false;
  noticeTimer = setTimeout(() => { box.hidden = true; }, 2500);
}

function paint(node, text, lang) {
  const fragment = document.createDocumentFragment();
  const pattern = /"(?:[^"\\]|\\.)*"?|\/\/[^\n]*|#[^\n]*|[A-Za-z_]\w*|\d+(?:\.\d+)?/g;
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const [word] = match;
    fragment.append(text.slice(end, match.index));
    end = match.index + word.length;
    let color;
    if (word.startsWith('"')) color = text[end] === ":" ? "fn" : "str";
    else if (/^(#|\/\/)/.test(word)) color = "comment";
    else if (/^\d/.test(word)) color = "num";
    else if (/^(string|number|boolean|float|bool|str|void)$/.test(word)) color = "type";
    else if (keywords.has(word) || (lang !== "lira" && otherKeywords.has(word))) color = "kw";
    else if (text[end] === "(") color = "fn";
    if (color) {
      const span = document.createElement("span");
      span.className = color;
      span.textContent = word;
      fragment.append(span);
    } else fragment.append(word);
  }
  fragment.append(text.slice(end));
  node.replaceChildren(fragment);
  const count = text.split("\n").length;
  node.parentNode.querySelector(".gutter").textContent =
    Array.from({ length: count }, (_, i) => i + 1).join("\n");
  return count;
}

function syncScroll() {
  $("#highlight").scrollTop = $(".editor .gutter").scrollTop = editor.scrollTop;
  $("#highlight").scrollLeft = editor.scrollLeft;
}

function position() {
  const lines = editor.value.slice(0, editor.selectionEnd).split("\n");
  $("#position").textContent = "Ln " + lines.length + ", Col " + (lines.at(-1).length + 1);
}

function diagnosticText(problem) {
  if (!problem?.line) return problem?.message;
  const source = mode === "json" && problem.origin === "typescript" ? "Generated TS line " : "Line ";
  const column = problem.column ? ", column " + problem.column : "";
  return source + problem.line + column + " · " + problem.message;
}

function showOutput() {
  const lang = target();
  const output = unit?.outputs?.[lang];
  $("#summary").hidden = !unit?.description;
  $("#description").textContent = unit?.description ?? "";
  const problem = unit?.issues[0];
  const diagnostic = diagnosticText(problem);
  // A target refusal with a source range reads like an input diagnostic.
  const message = diagnostic || diagnosticText(output?.issues?.[0]) || output?.error;
  const code = output?.code;
  const warning = unit?.diagnostics?.[0];
  const warningText = diagnosticText(warning);
  swap.hidden = !code || lang === mode;
  const terms = mode !== "lira" && unit?.outputs?.lira.code ? usedKeywords(unit.outputs.lira.code) : [];
  $("#used").hidden = !terms.length;
  $("#terms").replaceChildren(...terms.map(word => {
    const tag = document.createElement("code");
    tag.textContent = word;
    return tag;
  }));
  copy.disabled = !code;
  $("#preview").scrollTo(0, 0);
  result.classList.toggle("message", !code);
  if (code) {
    const count = paint(result, code, lang);
    $("#lines").textContent = count + (count === 1 ? " line" : " lines");
  } else {
    $(".output .gutter").textContent = "";
    result.textContent = message || "Updating preview…";
    $("#lines").textContent = "";
  }
  $("#filename").textContent = code ? unit.name + "." + lang : message ? "Preview unavailable" : "Editing";
  status.classList.toggle("error", !!problem);
  status.classList.toggle("warning", !!warning);
  status.querySelector("use").setAttribute("href", problem || warning ? "#alert" : "#check");
  status.querySelector("span").textContent = diagnostic || warningText || (unit ? "Valid " + names[mode] : "Checking…");
  status.title = diagnostic || unit?.diagnostics?.map(d => d.message).join("\n") || "";
  editor.setAttribute("aria-invalid", String(!!problem));
}

// Load TypeScript only for imported units. Ignore replies for older edits.
function compile(input, id) {
  if (!worker) {
    worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      if (data.id === revision) finish(data.result);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      if (waiting === revision) finish(failure("Cannot load the source reader. Run npm ci and restart the playground."));
    };
  }
  worker.postMessage({ input, id });
  waiting = id;
}

function generate(explicit = false) {
  clearTimeout(timeout);
  const id = ++revision;
  explicitRequest = explicit;
  const source = editor.value;
  const result = mode === "lira" ? preview(source)
    : mode === "json" ? previewJSON(source, input => compile(input, id))
    : compile(mode === "py" ? { from: "py", source } : source, id);
  if (result) finish(result);
  else {
    unit = null;
    showOutput();
  }
}

function finish(value) {
  unit = value;
  const explicit = explicitRequest;
  showOutput();
  if (explicit) {
    // Select the first input problem, else the construct the target refused.
    const error = unit.issues[0] ?? unit.outputs?.[target()]?.issues?.[0] ?? unit.outputs?.[target()]?.error;
    if (error) {
      notify(error.message || error);
      if (error.start != null && error.end != null && mode !== "json") {
        editor.focus();
        editor.setSelectionRange(error.start, error.end);
      } else if (error.line && mode !== "json") {
        const lines = editor.value.split("\n");
        const offset = lines.slice(0, error.line - 1).reduce((n, l) => n + l.length + 1, 0);
        editor.focus();
        editor.setSelectionRange(offset, offset + lines[error.line - 1].length);
      }
    } else {
      notify("Preview generated");
      if (matchMedia("(max-width: 860px)").matches) $(".output").scrollIntoView({ block: "nearest" });
    }
  }
}

function redraw() {
  last = editor.value;
  paint($("#highlight"), last, mode);
  syncScroll();
  position();
}

function openDraft(text) {
  $("#notice").hidden = true;
  $("#quickInsert").hidden = mode !== "lira";
  $("#hint").textContent = hints[mode];
  editor.setAttribute("aria-label", names[mode] + " source");
  editor.value = text;
  editor.setSelectionRange(0, 0);
  editor.scrollTo(0, 0);
  redraw();
  generate();
}

function exampleFor(lang) {
  const source = examples[sample.value];
  return lang === "lira" ? source : preview(source).outputs[lang].code;
}

function load() {
  drafts.clear();
  openDraft(exampleFor(mode));
}

function switchTo(next, useOutput = false) {
  const previous = mode;
  const converted = unit?.outputs?.[next]?.code;
  const saved = drafts.get(next);
  const restoring = !useOutput && saved !== undefined;
  const text = restoring ? saved : next === "py" && !useOutput
    ? "def twice(x: float) -> float:\n    return x * 2.0" : converted;
  // A saved draft can contain an unfinished prefix. Only check new conversions.
  if (!restoring && next === "lira" && text !== undefined &&
      (text.length > 20000 || wordIssues(text).length)) {
    language.value = previous;
    notify("This Lira output is outside the restricted editor vocabulary or size limit.");
    return;
  }
  if (useOutput && saved !== undefined && saved !== converted && saved !== exampleFor(next) &&
      !confirm("Replace your saved " + names[next] + " draft with this output?")) return;
  drafts.set(previous, editor.value);
  mode = language.value = next;
  const reverse = useOutput ? previous : next === "lira" ? "ts" : "lira";
  $('input[name="target"][value="' + reverse + '"]').checked = true;
  openDraft(text ?? exampleFor(next));
  if (text === undefined) notify("Conversion unavailable. Opened the example and kept your draft.");
  else if (restoring && saved !== converted) notify("Restored your " + names[next] + " draft.");
}

language.addEventListener("change", () => switchTo(language.value));
swap.addEventListener("click", () => switchTo(target(), true));

function accept(partial) {
  const rejected = mode === "lira" && rejectedEdit(last, editor.value, editor.selectionStart, partial);
  if (rejected) {
    editor.value = last;
    editor.setSelectionRange(...selection);
    syncScroll();
    notify(rejected.message);
    return;
  }
  $("#notice").hidden = true;
  redraw();
  ++revision;
  unit = null;
  showOutput();
  clearTimeout(timeout);
  timeout = setTimeout(generate, 220);
}

function replace(text, start = editor.selectionStart, end = editor.selectionEnd) {
  editor.focus();
  selection = [editor.selectionStart, editor.selectionEnd];
  editor.setRangeText(text, start, end, "end");
  accept(false);
}

editor.addEventListener("beforeinput", e => {
  if (e.isComposing || mode !== "lira") return;
  selection = [editor.selectionStart, editor.selectionEnd];
  if (!e.cancelable || e.inputType !== "insertText" || !e.data) return;
  const [a, b] = selection;
  const next = last.slice(0, a) + e.data + last.slice(b);
  const bad = rejectedEdit(last, next, a + e.data.length, e.data.length === 1);
  if (bad) {
    e.preventDefault();
    notify(bad.message);
  }
});
editor.addEventListener("input", e => {
  if (!e.isComposing) accept(e.inputType === "insertText" && e.data?.length === 1);
});
editor.addEventListener("compositionend", () => accept(false));
editor.addEventListener("paste", e => {
  if (mode !== "lira") return;
  const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
  const a = editor.selectionStart, b = editor.selectionEnd;
  const bad = rejectedEdit(last, last.slice(0, a) + text + last.slice(b), a + text.length);
  if (bad) {
    e.preventDefault();
    notify(bad.message);
  }
});
editor.addEventListener("scroll", syncScroll);
document.addEventListener("selectionchange", position);
editor.addEventListener("keydown", e => {
  if (e.isComposing) return;
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    generate(true);
  } else if (e.key === "Enter" && mode === "lira") {
    const line = editor.value.slice(0, editor.selectionStart).split("\n").at(-1);
    const indent = line.match(/^ */)[0];
    const opens = /^(if |for |else$|define (?:\w+ )*(?:function|method|class|interface|constructor)\b)/.test(line.trim());
    e.preventDefault();
    replace("\n" + indent + (opens ? "  " : ""));
  } else if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    replace("  ");
  }
});

const snippets = {
  function: "define function double(value: number) -> number\n  return value * 2",
  variable: "define variable count = 0",
  constant: "define constant limit = 10",
  "if / else": "if true\n  call print(\"Yes\")\nelse\n  call print(\"No\")",
  for: "for item in list(1, 2, 3)\n  call print(item)",
  return: "return ",
  call: 'call print("Hello")',
};
for (const [label, snippet] of Object.entries(snippets)) {
  const button = document.createElement("button");
  button.textContent = label;
  button.title = snippet;
  button.addEventListener("click", () => {
    const a = editor.selectionStart;
    const prefix = last.slice(0, a).split("\n").at(-1);
    const isBody = !["function", "constant", "variable"].includes(label);
    const indent = label === "function" ? "" : prefix.match(/^ */)[0] || (isBody ? "  " : "");
    const body = snippet.replaceAll("\n", "\n" + indent);
    if (!last.trim()) return replace("module example\n\n" + indent + body);
    if (a === 0 && !editor.selectionEnd) {
      const offset = last.length;
      replace((last.endsWith("\n") ? "" : "\n") + indent + body, offset, offset);
    } else if (!prefix.trim() || snippet.startsWith(prefix.trimStart())) {
      replace(indent + body, a - prefix.length);
    } else replace("\n" + indent + body);
  });
  $("#words").append(button);
}
for (const name of Object.keys(examples)) sample.add(new Option(name, name));
sample.addEventListener("change", load);
$("#reset").addEventListener("click", () => openDraft(exampleFor(mode)));
$("#generate").addEventListener("click", () => generate(true));
document.querySelectorAll("input[name=target]").forEach(radio =>
  radio.addEventListener("change", showOutput));
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(result.textContent);
    notify("Copied to clipboard");
  } catch {
    const range = document.createRange();
    range.selectNodeContents(result);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    notify("Output selected. Use your keyboard to copy.");
  }
});
$("#guide").addEventListener("click", () => manual.showModal());
$("#dismiss").addEventListener("click", () => manual.close());
$("#vocabulary").textContent = [...keywords].sort().join(" ");
if (/Mac|iPhone|iPad/.test(navigator.platform)) $("#shortcut").textContent = "⌘ ↵";
load();
