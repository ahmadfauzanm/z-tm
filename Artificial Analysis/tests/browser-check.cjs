// Quick browser check without npm packages: runs the userscript on a synthetic table in headless Chrome or Edge.
// Usage: node "Artificial Analysis/tests/browser-check.cjs"   (set CHROMIUM_PATH for another browser)
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const browserPath = [
    process.env.CHROMIUM_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((candidate) => candidate && fs.existsSync(candidate));

const source = fs.readFileSync(path.join(__dirname, '..', 'aa-leaderboard-helper.user.js'), 'utf8')
    .replace('        init();', '        window.aaTest = { fullSync, toggleActiveModel, setHeatmapEnabled, updateAllNativeSortButtons, getActiveLiveNativeSort };\n        init();');
const row = (name, score) => `<tr><td><div class="border-l-4"><a href="/models/${name}">${name}</a></div></td><td style="position:relative;z-index:0">${score}</td><td>${score}</td></tr>`;
const icon = '<button>Sort<svg width="16" height="16" class="lucide lucide-arrow-down opacity-100"></svg></button>';
const page = `<!doctype html><body><div style="height:400px;overflow:auto"><table><thead>
<tr style="height:36px"><th>Model</th><th colspan="2">Intelligence</th></tr>
<tr><th>Model ${icon}</th><th>Artificial Analysis Intelligence Index ${icon}</th><th>Terminal-Bench</th></tr></thead>
<tbody>${Array.from({ length: 40 }, (_, i) => row('Model' + i, 90 - i)).join('')}</tbody></table></div>
<script>
document.querySelector('table').__reactProps$fixture = {};
window.problems = [];
addEventListener('error', (e) => problems.push(e.message));
const log = console.error; console.error = (...a) => { problems.push(a.map((x) => x?.stack || String(x)).join(' ')); log(...a); };
const values = new Map();
GM_getValue = (k, d) => (values.has(k) ? values.get(k) : d); GM_setValue = (k, v) => values.set(k, v); GM_deleteValue = (k) => values.delete(k);
GM_addValueChangeListener = () => 1; GM_removeValueChangeListener = () => {};
GM_xmlhttpRequest = (o) => { setTimeout(() => o.onerror?.({}), 0); return { abort() {} }; };
</script><script src="/helper.js"></script>`;

// Runs inside the page.
async function scenario() {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const table = document.querySelector('table');
    for (let i = 0; i < 50 && !table.querySelector('.aa-row-actions'); i++) await wait(100);
    const active = () => [...table.querySelectorAll('tr[data-aa-active-row]')];
    const button = (tr, text) => [...tr.querySelectorAll('.aa-row-act-btn')].find((b) => b.textContent === text);
    const out = { bar: Boolean(document.getElementById('aa-helper-bar')) };
    button(table.querySelector('tbody tr'), '⚡').click();
    await wait(150);
    const secondReal = [...table.querySelectorAll('tbody tr:not([data-aa-active-row])')][1];
    button(secondReal, '⚡').click();
    await wait(150);
    const beforeOrder = active().map((tr) => tr.getAttribute('data-aa-active-model'));
    button(active()[0], '↓').click();
    await wait(150);
    const afterOrder = active().map((tr) => tr.getAttribute('data-aa-active-model'));
    out.reorderedFast = beforeOrder.length === 2 && afterOrder[0] === beforeOrder[1] && afterOrder[1] === beforeOrder[0];
    button(active()[0], '⚡').click();
    await wait(150);
    table.parentElement.scrollTop = 900;
    await wait(100);
    const superBox = table.querySelector('thead tr:nth-child(1) th')?.getBoundingClientRect();
    const metricBox = table.querySelector('thead tr:nth-child(2) th')?.getBoundingClientRect();
    out.headerNoGap = Boolean(superBox && metricBox && metricBox.top <= superBox.bottom);
    const cell = active()[0]?.cells[1];
    const box = cell?.getBoundingClientRect();
    out.scrollsAwayByDefault = Boolean(!active()[0]?.classList.contains('aa-active-sticky') && box && box.bottom <= 0);
    document.getElementById('aa-helper-sticky-active-toggle-btn').click();
    await wait(200);
    const stickyBox = active()[0]?.cells[1]?.getBoundingClientRect();
    out.stickyWhenEnabled = Boolean(stickyBox && active()[0].cells[1].contains(document.elementFromPoint(stickyBox.left + 5, stickyBox.top + stickyBox.height / 2)));
    document.getElementById('aa-helper-sticky-active-toggle-btn').click();
    await wait(150);
    table.parentElement.scrollTop = 0;
    await wait(100);
    button(active()[0], '⚡').click();
    await wait(500);
    out.removed = active().length === 0;
    document.querySelector('.zk-toast__action').click();
    await wait(500);
    out.undone = active().length === 1;
    document.getElementById('aa-helper-heatmap-toggle-btn').click();
    await wait(500);
    out.heatmapOn = document.getElementById('aa-helper-heatmap-toggle-btn').getAttribute('aria-checked') === 'true';
    aaTest.getActiveLiveNativeSort(table);
    aaTest.updateAllNativeSortButtons(table);
    out.problems = problems.filter((text) => /ReferenceError|TypeError|fullSync error/.test(text));
    return out;
}

async function main() {
    assert.ok(browserPath, 'No Chrome or Edge found; set CHROMIUM_PATH');
    const server = http.createServer((req, res) => {
        const found = { '/helper.js': ['text/javascript', source], '/leaderboards/models': ['text/html', page] }[req.url];
        res.writeHead(found ? 200 : 404, { 'content-type': `${found?.[0] || 'text/plain'}; charset=utf-8` });
        res.end(found?.[1] || '');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aa-check-'));
    const browser = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', `--user-data-dir=${profile}`, 'about:blank']);
    const timer = setTimeout(() => { console.error('Browser check timed out'); browser.kill(); process.exit(1); }, 30000);
    try {
        const wsUrl = await new Promise((resolve, reject) => {
            let text = '';
            browser.stderr.on('data', (chunk) => { text += chunk; const hit = text.match(/ws:\/\/\S+/); if (hit) resolve(hit[0]); });
            browser.on('error', reject);
        });
        const target = `http://127.0.0.1:${server.address().port}/leaderboards/models`;
        const tab = await (await fetch(`http://${new URL(wsUrl).host}/json/new?${encodeURIComponent(target)}`, { method: 'PUT' })).json();
        const socket = new WebSocket(tab.webSocketDebuggerUrl);
        await new Promise((resolve) => { socket.onopen = resolve; });
        const send = (id, method, params = {}) => new Promise((resolve) => {
            socket.addEventListener('message', (event) => { const msg = JSON.parse(event.data); if (msg.id === id) resolve(msg.result); });
            socket.send(JSON.stringify({ id, method, params }));
        });
        for (let id = 1; id < 50; id++) {
            const ready = await send(id, 'Runtime.evaluate', { expression: 'document.readyState === "complete" && Boolean(window.aaTest)' });
            if (ready.result.value) break;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const { result, exceptionDetails } = await send(100, 'Runtime.evaluate', { expression: `(${scenario})()`, awaitPromise: true, returnByValue: true });
        assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
        assert.deepEqual(result.value, { bar: true, reorderedFast: true, headerNoGap: true, scrollsAwayByDefault: true, stickyWhenEnabled: true, removed: true, undone: true, heatmapOn: true, problems: [] });
        console.log('Browser check passed');
    } finally {
        clearTimeout(timer);
        const closed = new Promise((resolve) => browser.once('exit', resolve));
        browser.kill();
        await closed;
        server.close();
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
