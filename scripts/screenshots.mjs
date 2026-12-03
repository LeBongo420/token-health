// Desktop and mobile screenshots with headless Chrome over the DevTools protocol.
// Everything stays on localhost. Run: node scripts/screenshots.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const PORT = 8173, DEBUG = 9373;
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const NEW_LAUNCH = process.env.NEW_LAUNCH || '41kkH6Ay3vJSBfrrxoDCz1cWX8DU21vLT65i39EJ49bq';
const shots = [
  { name: '01-home-desktop', w: 1280, path: '/' , wait: false },
  { name: '02-report-desktop', w: 1280, path: `/?mint=${JUP}` },
  { name: '03-report-new-launch-desktop', w: 1280, path: `/?mint=${NEW_LAUNCH}` },
  { name: '04-survival-desktop', w: 1280, path: '/#survival' },
  { name: '05-report-mobile', w: 390, mobile: true, path: `/?mint=${JUP}` },
  { name: '06-survival-mobile', w: 390, mobile: true, path: '/#survival' },
  { name: '07-report-dark-desktop', w: 1280, dark: true, path: `/?mint=${JUP}` },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(join(ROOT, 'screenshots'), { recursive: true });
const server = spawn('node', [join(ROOT, 'scripts', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'th-shot-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const cleanup = () => { chrome.kill(); server.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch {} };
process.on('exit', cleanup);

async function pageWs() {
  for (let i = 0; i < 60; i++) {
    try { const t = (await (await fetch(`http://localhost:${DEBUG}/json`)).json()).find((x) => x.type === 'page'); if (t) return t.webSocketDebuggerUrl; } catch {}
    await sleep(500);
  }
  throw new Error('Chrome did not start');
}

function connect(url) {
  const ws = new WebSocket(url); let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const open = new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, (d) => (d.error ? rej(new Error(d.error.message)) : res(d.result))); ws.send(JSON.stringify({ id: i, method, params })); });
  return { open, send, close: () => ws.close() };
}

try {
  await sleep(1200);
  const c = connect(await pageWs());
  await c.open;
  await c.send('Page.enable');
  const only = process.argv[2];
  for (const s of shots.filter((x) => !only || x.name.startsWith(only))) {
    await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: s.dark ? 'dark' : 'light' }] });
    await c.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: 900, deviceScaleFactor: 2, mobile: !!s.mobile });
    await c.send('Page.navigate', { url: `http://localhost:${PORT}${s.path}` });
    let ready = s.wait === false;
    for (let i = 0; i < 180 && !ready; i++) {
      await sleep(500);
      ready = (await c.send('Runtime.evaluate', { expression: "document.documentElement.dataset.ready === '1'" })).result.value;
    }
    if (!ready) console.log(`warning: ${s.name} did not finish loading`);
    await sleep(s.wait === false ? 800 : 1500);
    const h = (await c.send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight' })).result.value;
    await c.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: h, deviceScaleFactor: 2, mobile: !!s.mobile });
    await sleep(400);
    const shot = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(join(ROOT, 'screenshots', `${s.name}.png`), Buffer.from(shot.data, 'base64'));
    console.log(`wrote screenshots/${s.name}.png (${s.w}x${h})`);
  }
  c.close();
} finally { cleanup(); }
