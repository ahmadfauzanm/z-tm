"""Browser smoke tests against the actual userscript, with entirely synthetic data."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

SOURCE = Path(__file__).resolve().parents[1] / "aa-leaderboard-helper.user.js"
TABLE = """
<table id="leaderboard"><thead>
<tr><th>Model</th><th colspan="3">Intelligence</th></tr>
<tr><th>Model</th><th>Intelligence Index</th><th>Terminal-Bench</th><th>Cost per Task</th></tr>
</thead><tbody>
<tr><td><div class="border-l-4"><a href="/models/alpha">Alpha</a></div></td><td>70</td><td>80</td><td>$1</td></tr>
<tr><td><div class="border-l-4"><a href="/models/beta">Beta</a></div></td><td>60</td><td>50</td><td>$2</td></tr>
</tbody></table>
"""
FIXTURE = "<!doctype html><html><body>" + TABLE + """
<script>document.querySelector('table').__reactProps$fixture = {};</script></body></html>
"""
GM_MOCK = """
window.testListeners = new Map();
window.originalPushState = history.pushState;
const values = new Map();
window.GM_getValue = (k, fallback) => values.has(k) ? values.get(k) : fallback;
window.GM_setValue = (k,v) => values.set(k,v);
window.GM_deleteValue = k => values.delete(k);
let serial = 0;
window.GM_addValueChangeListener = (key, callback) => {
    testListeners.set(++serial, callback); return serial;
};
window.GM_removeValueChangeListener = id => testListeners.delete(id);
window.GM_xmlhttpRequest = opts => {
    queueMicrotask(() => opts.onerror()); return { abort() {} };
};
"""


def main():
    source = SOURCE.read_text(encoding="utf-8")
    assert source.count("        init();") == 1
    instrumented = source.replace(
        "        init();",
        "        window.aaTest = { sanitizeCopiedHtml, absolutizeElementTreeUrls, exportToWebHtml };\n        init();",
    )
    with sync_playwright() as p:
        args = {"headless": True, "args": ["--no-sandbox"]}
        if os.getenv("CHROMIUM_PATH"):
            args["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**args)
        context = browser.new_context(accept_downloads=True)
        # No external services, network credentials or real sync data.
        context.route("**/*", lambda route: route.fulfill(
            status=200, content_type="text/html",
            body=FIXTURE if route.request.url.startswith("https://artificialanalysis.ai/leaderboards/models") else "",
        ))
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.add_init_script(GM_MOCK)
        page.goto("https://artificialanalysis.ai/leaderboards/models")
        page.evaluate(instrumented)
        expect(page.locator("#aa-helper-bar")).to_be_visible()
        expect(page.locator("#leaderboard")).to_have_attribute("data-aa-helper-attached", "true")
        assert page.evaluate("testListeners.size") > 0

        # Root and nested active content are stripped; safe table markup is retained.
        result = page.evaluate("""() => {
            const root = document.createElement('div');
            root.setAttribute('onclick', 'alert(1)');
            root.innerHTML = '<a href="javascript:alert(1)" onclick="alert(1)">bad</a>'
                + '<a href="/models/alpha" target="_blank">Alpha</a>'
                + '<img src="data:text/html,evil" onerror="alert(1)">'
                + '<svg><foreignObject><div>evil</div></foreignObject><use href="https://example.test/a.svg#x"/></svg>'
                + '<iframe src="https://example.test"></iframe><script>evil()</script>'
                + '<span style="background:url(https://example.test)">text</span>'
                + '<input value="private"><strong>safe</strong>';
            aaTest.absolutizeElementTreeUrls(root);
            return { root: root.outerHTML, fragment: aaTest.sanitizeCopiedHtml('<b>ok</b><object data="a"></object>') };
        }""")
        assert all(x not in result["root"].lower() for x in (
            "onclick", "onerror", "javascript:", "data:text/html", "foreignobject",
            "example.test", "<iframe", "<script", 'value="private"',
        )), result
        assert 'href="https://artificialanalysis.ai/models/alpha"' in result["root"]
        assert 'rel="noopener noreferrer"' in result["root"]
        assert "<strong>safe</strong>" in result["root"]
        assert result["fragment"] == "<b>ok</b>"

        # Real SPA hooks: detach, replace the target, remount, and keep keyboard controls.
        for _ in range(2):
            page.evaluate("history.pushState({}, '', '/other')")
            expect(page.locator("#aa-helper-bar")).to_be_hidden()
            expect(page.locator("#leaderboard")).not_to_have_attribute("data-aa-helper-attached", "true")
            page.evaluate("""html => {
                document.querySelector('#leaderboard').outerHTML = html;
                document.querySelector('#leaderboard').__reactProps$fixture = {};
                history.pushState({}, '', '/leaderboards/models');
            }""", TABLE)
            expect(page.locator("#aa-helper-bar")).to_be_visible()
            expect(page.locator("#leaderboard")).to_have_attribute("data-aa-helper-attached", "true")
            expect(page.locator("#aa-helper-bar")).to_have_count(1)
            page.keyboard.press("Alt+Shift+F")
            expect(page.locator("#aa-helper-panel")).to_have_class("zk-drawer is-open", timeout=5000)
            page.keyboard.press("Escape")
            expect(page.locator("#aa-helper-panel")).to_have_attribute("aria-hidden", "true")

        # BFCache pagehide must not detach; real unload must remove every GM listener.
        page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}))")
        assert page.evaluate("testListeners.size") > 0
        page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted: false}))")
        assert page.evaluate("testListeners.size") == 0
        assert page.evaluate("history.pushState === originalPushState")
        assert not errors, errors
        browser.close()
    print("PASS: Chromium live fixture, sanitization, SPA remount, keyboard controls, BFCache and listener cleanup")


if __name__ == "__main__":
    main()
