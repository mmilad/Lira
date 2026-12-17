import { examples } from "./examples.mjs";
import { keywords, rejectedEdit } from "./editor.mjs";
import { preview } from "./preview.mjs";

const $ = selector => document.querySelector(selector);
const editor = $("#source");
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

function showOutput() {
  const lang = target();
  const output = unit?.outputs?.[lang];
  const problem = unit?.issues[0];
  const diagnostic = problem && (problem.line ? "Line " + problem.line + " · " : "") + problem.message;
  const message = diagnostic || output?.error;
  const code = output?.code;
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
  status.querySelector("use").setAttribute("href", problem ? "#alert" : "#check");
  status.querySelector("span").textContent = diagnostic || (unit ? "Valid Lira" : "Checking…");
  status.title = diagnostic || "";
  editor.setAttribute("aria-invalid", String(!!problem));
}

function generate(explicit = false) {
  clearTimeout(timeout);
  unit = preview(editor.value);
  showOutput();
  if (explicit) {
    const error = unit.issues[0] ?? unit.outputs?.[target()]?.error;
    if (error) {
      notify(error.message || error);
      if (error.line) {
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
  paint($("#highlight"), last, "lira");
  syncScroll();
  position();
}

function load() {
  editor.value = examples[sample.value];
  editor.setSelectionRange(0, 0);
  editor.scrollTo(0, 0);
  redraw();
  generate();
}

function accept(partial) {
  const rejected = rejectedEdit(last, editor.value, editor.selectionStart, partial);
  if (rejected) {
    editor.value = last;
    editor.setSelectionRange(...selection);
    syncScroll();
    notify(rejected.message);
    return;
  }
  $("#notice").hidden = true;
  redraw();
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
  if (e.isComposing) return;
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
  } else if (e.key === "Enter") {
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
$("#reset").addEventListener("click", load);
$("#generate").addEventListener("click", () => generate(true));
document.querySelectorAll("input[name=target]").forEach(radio =>
  radio.addEventListener("change", () => unit ? showOutput() : generate()));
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
