"""Optional UI regression test. Run with Python Playwright and local Chromium."""
import os
from pathlib import Path
import subprocess
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def exercise(browser, url):
    page = browser.new_page(permissions=["clipboard-read", "clipboard-write"])
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda r: requests.append(r))
    # Replay an old, genuine reply after a later edit, without relying on timing.
    page.add_init_script("""
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', e => {
            window.replay ??= () => this.dispatchEvent(new MessageEvent('message', {data: e.data}));
          });
        }
      };
    """)
    page.goto(url)
    editor = page.locator("#source")
    output = page.locator("#generated")
    page.select_option("#example", "Addition")
    original = editor.input_value()
    editor.fill("arbitrary foreign prose")
    expect(editor).to_have_value(original)
    edited = original.replace("x + y", "x * y")
    editor.fill(edited)
    page.click("#generate")
    expect(output).to_contain_text("x * y")
    page.click("#swapButton")
    expect(page.locator("#language")).to_have_value("ts")
    expect(output).to_contain_text("define function sum")
    expect(page.locator("#terms")).to_contain_text("return")
    page.click("#summary summary")
    expect(page.locator("#description")).to_contain_text("Defines function sum")
    page.click("#copyButton")
    assert page.evaluate("() => navigator.clipboard.readText()") == output.text_content()
    draft = "function twice(n: number): number { return n * 2 }"
    editor.fill(draft)
    page.click("#generate")
    expect(output).to_contain_text("define function twice")
    page.evaluate("() => window.replay()")
    expect(output).to_contain_text("define function twice")
    page.select_option("#language", "lira")
    expect(editor).to_have_value(edited)
    page.click("#reset")
    expect(editor).to_have_value(original)
    page.select_option("#language", "ts")
    expect(editor).to_have_value(draft)
    expect(output).to_contain_text("define function twice")
    page.locator("label").filter(has_text="Python").click()
    expect(output).to_contain_text("def twice")
    expect(page.locator("#swapButton")).to_be_hidden()
    expect(page.locator("#filename")).to_contain_text("Output only")
    selected = "(e) => e.value.slice(e.selectionStart,e.selectionEnd)"
    # An undeclared name is a TypeScript diagnostic. Columns count UTF-16
    # units, so the emoji takes two. Optional access is kept as TypeScript
    # text (D059), so Python refuses it and Generate selects that construct.
    editor.fill('function f() {\n  return "🙂" + x?.name\n}')
    page.click("#generate")
    expect(page.locator("#validation")).to_contain_text("Line 2, column 17 · TS2304")
    expect(output).to_contain_text("Line 2, column 17 · py cannot express ts.syntax.PropertyAccessExpression.QuestionDotToken")
    assert editor.evaluate(selected) == "x?.name", editor.evaluate(selected)
    # With x declared the input is valid and only the Lira writer refuses.
    page.check('input[name="target"][value="lira"]')
    editor.fill('class P {\n  name: string = ""\n}\nfunction f(x: P | null) {\n  return "🙂" + x?.name\n}')
    page.click("#generate")
    expect(page.locator("#validation")).to_contain_text("Valid")
    expect(output).to_contain_text("Line 5, column 17 · lira cannot express ts.syntax.PropertyAccessExpression.QuestionDotToken")
    assert editor.evaluate(selected) == "x?.name"
    assert not errors, errors
    assert all(r.method == "GET" and urlparse(r.url).netloc == urlparse(url).netloc
               and not urlparse(r.url).query for r in requests)
    page.close()


if __name__ == "__main__":
    server = subprocess.Popen(
        ["node", "--input-type=module", "-e",
         'import {playgroundServer} from "./tools/serve.mjs";'
         'const server=playgroundServer().listen(0,"127.0.0.1",()=>console.log(server.address().port));'],
        cwd=Path(__file__).resolve().parents[1], stdout=subprocess.PIPE, text=True)
    try:
        port = int(server.stdout.readline())
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("LIRA_CHROMIUM"))
            exercise(browser, f"http://127.0.0.1:{port}/")
            browser.close()
        print("Playground browser checks passed")
    finally:
        server.terminate()
        server.wait()
