import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer as createHttp, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { codeAt } from '../residential_backend/lib/totp.ts';

const pg = createRequire(new URL('../residential_backend/package.json', import.meta.url))('pg');
const env = process.env as Record<string, string>;
const db = new pg.Client(env.TEST_DB_URL);
export const sql = async (text: string, values?: unknown[]) => (await db.query(text, values)).rows as Record<string, any>[];
export const one = async (text: string, values?: unknown[]) => Object.values((await sql(text, values))[0] ?? { none: null })[0] as any;

// ---- the outside world: WhatsApp and email
export const codes: Record<string, string> = {};
export const mails: { to: string; text: string }[] = [];
const bodyOf = (req: IncomingMessage) => new Promise<Buffer>((done) => { const parts: Buffer[] = []; req.on('data', (d) => parts.push(d)).on('end', () => done(Buffer.concat(parts))); });
const whatsapp = createHttp(async (req, res) => { const m = JSON.parse(String(await bodyOf(req))); codes[`+${m.to}`] = m.template.components[0].parameters[0].text; res.end('{}'); });
const resend = createHttp(async (req, res) => { const m = JSON.parse(String(await bodyOf(req))); mails.push({ to: m.to[0], text: m.text }); res.end('{}'); });

// ---- gatex.test, app.gatex.test and api.gatex.test, with https like the real ones
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.json': 'application/json' };
function file(res: ServerResponse, folder: string, path: string) {
  const wanted = join(folder, path), found = extname(path) && existsSync(wanted) ? wanted : join(folder, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(found)] ?? 'application/octet-stream' }).end(readFileSync(found));
}

/** Requests whose answer gets lost: the API does the work, but the browser never hears about it. */
const losing: { method: string; path: RegExp }[] = [];
export const lost: string[] = [];
/** The next answer to this gets lost. */
export const loseAnswer = (method: string, path: RegExp) => { losing.push({ method, path }); };
export const allLost = () => assert.deepEqual(losing, [], 'an answer was to be lost, but nobody asked');

let place = 0;
async function api(req: IncomingMessage, res: ServerResponse) {
  const body = await bodyOf(req);
  const fromApp = req.headers.origin === 'https://app.gatex.test';
  const cors: Record<string, string> = fromApp ? { 'access-control-allow-origin': req.headers.origin!, 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' } : {};
  if (fromApp && req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
  const headers = { ...req.headers, 'cf-connecting-ip': `10.8.${place >> 8 & 255}.${place++ & 255}` };
  if (fromApp) { delete headers.origin; delete headers.referer; } // a phone sends none
  const target = new URL(env.API_URL + req.url);
  const out = request(target, { method: req.method, headers }, async (answer) => {
    const text = await bodyOf(answer);
    const at = losing.findIndex((l) => l.method === req.method && l.path.test(req.url!));
    if (at >= 0) {
      losing.splice(at, 1);
      lost.push(`${req.method} ${req.url} ${answer.statusCode}`);
      res.writeHead(200, { ...(fromApp ? cors : { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-credentials': 'true' }), 'content-length': '1000' });
      res.write('{', () => res.destroy()); // cut off
      return;
    }
    res.writeHead(answer.statusCode!, { ...answer.headers, ...cors }).end(text);
  });
  out.on('error', () => res.destroy());
  out.end(body);
}
const front = createHttps({ key: readFileSync(`${env.BUILDS}/key.pem`), cert: readFileSync(`${env.BUILDS}/cert.pem`) }, (req, res) => {
  const host = req.headers.host?.split(':')[0], path = decodeURIComponent(req.url!.split('?')[0]);
  if (host === 'api.gatex.test') void api(req, res);
  else file(res, `${env.BUILDS}/${host === 'app.gatex.test' ? 'app/out' : 'website'}`, path);
});

// ---- people
let browser: Browser;
export const problems: string[] = []; // anything a page complained about
const everyone: { name: string; page: Page }[] = [];
const PHONE = { width: 390, height: 844 };

export function listen(name: string, page: Page) {
  everyone.push({ name, page });
  page.setDefaultTimeout(6_000);
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${name}: ${m.text().slice(0, 300)}`); });
}
export async function employee(name: string, look: { width: number; height: number } = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: look, locale: 'en-GB', timezoneId: 'Africa/Cairo', acceptDownloads: true });
  const page = await context.newPage();
  listen(name, page);
  return page;
}
export async function resident(name: string) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: PHONE, locale: 'en-GB', timezoneId: 'Africa/Cairo', hasTouch: true });
  const page = await context.newPage();
  listen(name, page);
  await page.goto('https://app.gatex.test/');
  return page;
}
export const tap = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true }).last().click();
export const type = (page: Page, id: string, text: string) => page.getByTestId(id).filter({ visible: true }).last().fill(text);
/** Waits until this can be read on the screen. */
export const see = (page: Page | Locator, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first().waitFor();
export const context = (page: Page): BrowserContext => page.context();
export async function picture(name: string) {
  mkdirSync(`${import.meta.dirname}/pictures`, { recursive: true });
  for (const p of everyone) if (!p.page.isClosed()) await p.page.screenshot({ path: `${import.meta.dirname}/pictures/${name}, ${p.name}.png` }).catch(() => {});
}

// ---- the authenticator app of an employee
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const secretOf = (key: string) => Buffer.from([...key.replace(/\s/g, '')].map((l) => LETTERS.indexOf(l).toString(2).padStart(5, '0')).join('').match(/.{8}/g)!.map((b) => parseInt(b, 2)));
/** Codes work once, so the last one is forgotten instead of waiting 30 seconds. */
export async function authenticator(email: string, secret: Buffer) {
  await sql('UPDATE staff SET totp_last_step = 0 WHERE lower(email) = lower($1) AND totp_last_step IS NOT NULL', [email]);
  return codeAt(secret, Math.floor(Date.now() / 30_000));
}

export async function open() {
  await db.connect();
  const listenOn = (server: any, port = 0) => new Promise<number>((done) => server.listen(port, '127.0.0.1', () => done(server.address().port)));
  await listenOn(whatsapp, Number(env.WHATSAPP_PORT));
  await listenOn(resend, Number(env.RESEND_PORT));
  const port = await listenOn(front);
  browser = await chromium.launch({ channel: 'chrome', headless: !env.LOOK, args: [`--host-resolver-rules=MAP *.gatex.test 127.0.0.1:${port}, MAP gatex.test 127.0.0.1:${port}`] });
}
export async function close() {
  await browser?.close();
  for (const s of [whatsapp, resend, front]) { s.close(); s.closeAllConnections(); }
  await db.end();
}
