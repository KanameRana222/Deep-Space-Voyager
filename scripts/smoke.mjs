import { chromium } from 'playwright-core';

const CDP = process.env.CDP_URL || 'http://127.0.0.1:9222';
const BASE = process.env.DSV_URL || 'http://127.0.0.1:5173';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };

const browser = await chromium.connectOverCDP(CDP);
const ctx = browser.contexts()[0] ?? await browser.newContext();
const errors = [];

// 1) Direct flight: cockpit screens/log, warp, RCS hover, fatal impact, respawn.
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(BASE + '/?intro=0', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('.flight-shell.is-live', { timeout: 30000 });
await page.waitForTimeout(1500);
check('cockpit screens + log + 17 catalogs',
  (await page.locator('.flight-cockpit-screens').count()) === 1 && (await page.locator('.dsv-log__item').count()) >= 3 && (await page.locator('.flight-hud__cat-row').count()) === 17);
const cometRow = page.locator('.flight-hud__cat-row').filter({ hasText: '远客' }).first();
const pilD0 = await cometRow.locator('.flight-hud__cat-dist').innerText();
await page.waitForTimeout(2600);
const pilD1 = await cometRow.locator('.flight-hud__cat-dist').innerText();
check('periodic comet PILGRIM moves along its orbit', (await cometRow.count()) === 1 && pilD0 !== pilD1, pilD0 + ' -> ' + pilD1);

await page.locator('.flight-hud__cat-row').filter({ hasText: '织环' }).first().click();
await page.waitForTimeout(3400);
await page.waitForTimeout(3500);
const idleLog = await page.locator('.dsv-log__list').innerText();
check('warp to VESPER + 3.5s idle stays alive (RCS hold)',
  (await page.locator('.dsv-dead').count()) === 0 && idleLog.includes('跃迁完成') && !idleLog.includes('表面发生高速碰撞'));

await page.keyboard.down('KeyW');
try { await page.waitForSelector('.dsv-dead', { timeout: 16000 }); } catch { /* timeout */ }
await page.keyboard.up('KeyW');
const dead = await page.locator('.dsv-dead').count();
const deadText = dead ? await page.locator('.dsv-dead__title').innerText() : '';
check('throttle collision is fatal → SIGNAL LOST', dead === 1 && /SIGNAL LOST/.test(deadText), deadText);
if (dead) {
  await page.locator('.dsv-dead__btn').click();
  await page.waitForTimeout(1200);
  check('respawn restores live flight', (await page.locator('.dsv-dead').count()) === 0 && (await page.locator('.flight-shell.is-live').count()) === 1);
}
await page.close();

// 2) New opening: skip from the cryo gate should hand over to the live cockpit quickly.
const p2 = await ctx.newPage();
p2.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
await p2.setViewportSize({ width: 1440, height: 900 });
await p2.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await p2.waitForSelector('.awaken', { timeout: 15000 });
await p2.waitForTimeout(500);
const t0 = Date.now();
await p2.locator('.awaken__skip').click();
await p2.waitForSelector('.flight-shell.is-live', { timeout: 5000 });
check('Awakening skip → live cockpit', (await p2.locator('.awaken').count()) === 0 && Date.now() - t0 < 3000, (Date.now() - t0) + 'ms');
check('no console / page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
await p2.close();

const failed = results.filter((r) => !r.ok).length;
console.log('SMOKE ' + (results.length - failed) + '/' + results.length + (failed ? ' FAILED' : ' OK'));
process.exit(failed ? 1 : 0);
