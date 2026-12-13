// Headless smoke test: loads dist/index.html from file://, collects console errors, takes screenshots.
// usage: node tools/smoke.mjs [name] [query] [waitMs] [script-to-eval]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
import path from 'node:path';
import fs from 'node:fs';

const name = process.argv[2] || 'shot';
const query = process.argv[3] || '';
const wait = parseInt(process.argv[4] || '8000', 10);
const evalScript = process.argv[5] || '';
const file = 'file://' + path.resolve('dist/index.html') + (query ? '?' + query : '');
fs.mkdirSync('screenshots', { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); if (m.type() === 'log') console.log('LOG', m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message + '\n' + e.stack));
await page.goto(file);
await page.waitForTimeout(wait);
if (evalScript) {
  const steps = evalScript.split(';;');
  for (const st of steps) {
    if (st.startsWith('wait:')) { await page.waitForTimeout(parseInt(st.slice(5), 10)); continue; }
    if (st.startsWith('shot:')) { await page.screenshot({ path: `screenshots/${st.slice(5)}.png` }); continue; }
    if (st.startsWith('key:')) { const [k, ms] = st.slice(4).split(','); await page.keyboard.down(k); await page.waitForTimeout(parseInt(ms || '100', 10)); await page.keyboard.up(k); continue; }
    try { const r = await page.evaluate(st); if (r !== undefined) console.log('EVAL', JSON.stringify(r)); } catch (e) { errors.push('[eval] ' + e.message); }
  }
}
await page.screenshot({ path: `screenshots/${name}.png` });
const stats = await page.evaluate(() => window.__stats || null);
console.log('STATS', JSON.stringify(stats));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'NO ERRORS');
await browser.close();
