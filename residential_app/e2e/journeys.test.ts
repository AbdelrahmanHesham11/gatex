import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Page, Route } from 'playwright-core';
import { allLost, authenticator, close, codes, context, employee, listen, loseAnswer, mails, one, open, picture, problems, resident, secretOf, see, sql, tap, type } from './world.ts';

// The people: Mona manages compound A. Vera works there and may only look. Omar owns apartment A1, his driver has the app too.
// The tests follow each other like a real week, so a later one needs the earlier ones.
const PASSWORD = 'Copper-door 58', SITE = 'https://gatex.test';
const PDF = { name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n') };
let mona: Page, vera: Page, omar: Page, driver: Page, farah: Page;
const secrets: Record<string, Buffer> = {};

before(open);
after(close);
const broken = new Set<string>();
/** One step. After a failure the later ones of its group are skipped, because they need it. Nothing works without signing in. */
const step = (name: string, run: () => Promise<void>) => test(name, async (t) => {
  const group = t.fullName.split(' > ')[0];
  if (broken.has(group) || broken.has('signing in')) { t.skip('an earlier step failed'); return; }
  try {
    await run();
    allLost();
    assert.deepEqual(problems, [], 'a page complained');
  } catch (error) {
    broken.add(group);
    await picture(name.replace(/[^\w ]/g, ''));
    if (problems.length) console.log(problems.splice(0));
    throw error;
  }
});

// ---- what employees do
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
async function enterCode(page: Page, email: string) {
  await page.getByLabel('6-digit code').fill(await authenticator(email, secrets[email]));
  await button(page, 'Sign in').click();
}
/** Asks for a link, chooses a password and sets up the authenticator app. */
async function firstTime(page: Page, email: string) {
  await page.goto(`${SITE}/dashboard`);
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await see(page, 'Choose a new password');
  await page.getByLabel('Email').fill(email);
  await button(page, 'Send the link').click();
  await see(page, /the link is on its way/);
  for (let i = 0; i < 40 && !mails.some((m) => m.to === email); i++) await page.waitForTimeout(100);
  await page.goto(mails.findLast((m) => m.to === email)!.text.match(/https:\/\/\S+#[\w-]+/)![0]);
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByLabel('The same password again').fill(PASSWORD);
  await button(page, 'Save and continue').click();
  secrets[email] = secretOf(await page.locator('bdi.ltr').innerText());
  await enterCode(page, email);
  await page.getByRole('heading', { name: 'Overview' }).waitFor();
}
async function signInAgain(page: Page, email: string) {
  await page.goto(`${SITE}/dashboard/sign-in`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await button(page, 'Continue').click();
}
const go = (page: Page, path: string) => page.goto(`${SITE}/dashboard/${path}`);

// ---- what residents do
async function signUp(page: Page, mobile: string, lose = false) {
  await sql('DELETE FROM otp_daily_usage');
  await tap(page, 'get-started');
  await type(page, 'mobile', mobile.replace('+20', '0'));
  await type(page, 'password', PASSWORD);
  await type(page, 'confirm-password', PASSWORD);
  await tap(page, 'send-code');
  await page.getByTestId('code').waitFor();
  if (lose) loseAnswer('POST', /auth\/register$/);
  await type(page, 'code', codes[mobile]);
}
const home = (page: Page) => page.getByTestId('tab-(home)').waitFor();
/** Starts the app again, on this screen. */
const app = (page: Page, path = '') => page.goto(`https://app.gatex.test/${path}`);
/** Reads the screen again, like pulling it down. */
const reload = (page: Page) => page.reload();
const OFFLINE = 'You’re offline. Check your connection and try again.';
const day = (plus: number) => new Date(Date.now() + plus * 864e5 + 2 * 36e5).toISOString().slice(0, 10);

describe('signing in', () => {
  step('a manager gets a link, chooses a password and sets up the codes', async () => {
    await sql("UPDATE staff SET email = replace(email, '@x.y', '@gatex.test') WHERE email LIKE '%@x.y'");
    mona = await employee('Mona');
    await firstTime(mona, 'ma@gatex.test');
    vera = await employee('Vera');
    await firstTime(vera, 'va@gatex.test');
  });
  step('the password alone opens nothing, and a wrong code is refused', async () => {
    const stranger = await employee('Stranger');
    await signInAgain(stranger, 'ma@gatex.test');
    await stranger.getByLabel('6-digit code').fill('000000');
    await button(stranger, 'Sign in').click();
    await stranger.getByRole('alert').waitFor();
    await go(stranger, 'fees');
    await stranger.getByLabel('Password').waitFor(); // back at the door
    await context(stranger).close();
  });
  step('a resident signs up, also when the last answer gets lost', async () => {
    omar = await resident('Omar');
    await signUp(omar, '+201000000001', true);
    await home(omar);
    assert.equal(await one('SELECT count(*)::int FROM app_devices WHERE user_id = 1'), 2); // one from the lost answer, one from signing in by itself
    driver = await resident('Driver');
    await signUp(driver, '+201000000004');
    await home(driver);
  });
});

describe('guest passes', () => {
  let code: string;
  step('a pass whose answer got lost is made once, and the guest can open it', async () => {
    await app(omar, 'passes/new');
    await type(omar, 'guest-name', 'Sara Adel');
    await tap(omar, 'tomorrow');
    loseAnswer('POST', /v1\/passes$/);
    await tap(omar, 'create-pass');
    await see(omar, OFFLINE);
    await tap(omar, 'create-pass');
    await omar.getByTestId('cancel-pass').waitFor();
    const made = await sql("SELECT share_code FROM guest_passes WHERE guest_name = 'Sara Adel'");
    assert.equal(made.length, 1);
    code = made[0].share_code;
    const guest = await employee('Guest', { width: 390, height: 844 });
    await guest.goto(`${SITE}/p/${code}`);
    await see(guest, 'Sara Adel');
    await see(guest, 'Ready');
    await context(guest).close();
  });
  step('cancelling it, also twice, tells the guest', async () => {
    loseAnswer('POST', /cancel$/);
    for (const last of [false, true]) {
      await tap(omar, 'cancel-pass');
      await tap(omar, 'answer-yes');
      if (!last) await see(omar, OFFLINE);
    }
    await omar.getByTestId('invite-again').waitFor();
    const guest = await employee('Guest', { width: 390, height: 844 });
    await guest.goto(`${SITE}/p/${code}`);
    await see(guest, 'Cancelled');
    await context(guest).close();
  });
});

describe('money', () => {
  step('a payment whose answer got lost is recorded once', async () => {
    await go(mona, 'fees');
    await mona.getByRole('row', { name: /A1/ }).getByRole('button', { name: 'Record payment' }).click();
    const dialog = mona.getByRole('dialog');
    await dialog.getByLabel('Money received at the office').fill('750');
    loseAnswer('POST', /payments$/);
    await dialog.getByRole('button', { name: 'Record payment' }).click();
    await dialog.getByRole('alert').waitFor();
    await dialog.getByRole('button', { name: 'Record payment' }).click();
    await see(dialog, /Receipt/);
    assert.deepEqual(await sql('SELECT amount::int, status FROM payments'), [{ amount: 750, status: 'succeeded' }]);
    await app(omar, 'fees/1');
    await see(omar, 'EGP 1,250');
    await see(omar, /EGP 750.*Receipt/); // also when only a part is paid
  });
  step('a driver never sees it, and somebody who only looks can\'t change it', async () => {
    await app(driver, 'fees/1');
    await driver.waitForTimeout(800);
    assert.doesNotMatch(await driver.locator('body').innerText(), /750/);
    await go(vera, 'fees');
    await vera.getByRole('heading', { name: 'Fees and payments' }).waitFor();
    assert.equal(await button(vera, 'Record payment').count(), 0);
  });
  step('taking it back', async () => {
    await button(mona, 'Undo').click();
    await button(mona, 'Yes, return it').click();
    await see(mona, 'Returned');
    assert.equal(await one("SELECT remaining::int FROM fee_balances f JOIN units u ON u.id = f.unit_id WHERE u.number = 'A1'"), 2000);
  });
});

describe('bookings', () => {
  let id: number;
  step('Omar books the pool, and his driver can\'t see it', async () => {
    await app(omar, 'bookings/new?facility=1');
    await tap(omar, `day-${day(3)}`);
    await tap(omar, 'hour-12:00');
    loseAnswer('POST', /v1\/bookings$/);
    await tap(omar, 'book');
    await see(omar, OFFLINE);
    await omar.getByRole('radio', { name: '12 PM, Yours' }).waitFor(); // it was booked after all, and he can see that
    id = await one("SELECT max(id)::int FROM bookings WHERE start_time = '12:00'");
    assert.equal(await one("SELECT count(*)::int FROM bookings WHERE start_time = '12:00'"), 1);
    await app(omar, `bookings/${id}`);
    await omar.getByTestId('cancel-booking').waitFor();
    await app(driver, 'bookings');
    await driver.getByTestId('new-booking').waitFor();
    assert.equal(await driver.getByTestId(`booking-${id}`).count(), 0);
    await app(driver, `bookings/${id}`);
    await driver.waitForTimeout(500);
    assert.equal(await driver.getByTestId('cancel-booking').count(), 0);
  });
  step('management closes that hour, and Omar reads why', async () => {
    await go(mona, 'facilities/1');
    for (let i = 0; i < 3; i++) await mona.getByRole('button', { name: 'Next day' }).click();
    await mona.locator('.item', { hasText: 'Omar' }).getByRole('button', { name: 'Close' }).click();
    await mona.getByRole('radio', { name: 'Closed for repairs' }).check();
    await button(mona, 'Close this session').click();
    await see(mona, 'The session is closed');
    await reload(omar);
    await see(omar, 'Closed for repairs');
    await app(omar, 'notifications');
    await see(omar, 'Your Pool booking was cancelled');
  });
});

describe('a new resident', () => {
  step('Farah signs up and sends her contract', async () => {
    farah = await resident('Farah');
    await signUp(farah, '+201000000077');
    await tap(farah, 'join-start');
    await tap(farah, 'compound-1');
    await type(farah, 'unit', 'A9');
    await type(farah, 'name', 'Farah Samir');
    for (const document of ['Ownership contract', 'ID card, front']) {
      await farah.getByText(document, { exact: true }).click();
      const chosen = farah.waitForEvent('filechooser');
      await tap(farah, 'choice-file');
      await (await chosen).setFiles({ ...PDF, name: `${document}.pdf` });
      await see(farah, `${document}.pdf`);
    }
    await tap(farah, 'send');
    await see(farah, 'A9');
    assert.equal(await one("SELECT count(*)::int FROM access_requests WHERE full_name = 'Farah Samir'"), 1);
  });
  step('Mona reads the contract, adds the apartment and lets her in', async () => {
    await go(mona, 'apartments');
    await button(mona, /Farah Samir/).click();
    const opened = context(mona).waitForEvent('response', (r) => /dash\/files\/\d+$/.test(r.url()));
    await mona.getByRole('link', { name: 'Ownership contract' }).click();
    assert.equal((await opened).status(), 200);
    await button(mona, 'Add an apartment').click();
    await button(mona, 'Add').click();
    await button(mona, /^A9 /).click();
    await button(mona, 'Approve for A9').click();
    await see(mona, 'Saved. The resident was told.');
    await reload(farah);
    await tap(farah, 'enter');
    await home(farah);
    await go(mona, 'activity');
    await see(mona, 'Opened a contract');
    await see(mona, 'Approved an apartment request');
  });
});

describe('the household', () => {
  step('Omar takes the driver\'s guest passes away, and the ones he made stop too', async () => {
    await sql('UPDATE unit_members SET can_create_passes = true WHERE user_id = 4');
    await app(driver, 'passes/new');
    await type(driver, 'guest-name', 'Cousin');
    await tap(driver, 'tomorrow');
    await tap(driver, 'create-pass');
    await driver.getByTestId('cancel-pass').waitFor();
    await app(omar, 'members/4');
    await omar.getByRole('switch', { name: 'Can create guest passes' }).click();
    await see(omar, /Sent for approval|Sent to management/i);
    await go(mona, 'household');
    await button(mona, /Driver/).click();
    await see(mona, "Can't create guest passes");
    await button(mona, 'Approve').click();
    await see(mona, 'Saved. The resident was told.');
    assert.equal(await one("SELECT status FROM guest_passes WHERE guest_name = 'Cousin'"), 'cancelled');
    await app(driver, 'visitors');
    await see(driver, /You can’t see or create guest passes/);
  });
  step('a new member gets in by using the same number', async () => {
    await app(omar, 'members/new');
    await type(omar, 'member-name', 'Nour Omar');
    await type(omar, 'member-mobile', '01000000088');
    await tap(omar, 'send-member');
    await omar.waitForTimeout(500);
    await go(mona, 'household');
    await button(mona, /Nour Omar/).click();
    await button(mona, 'Approve').click();
    await see(mona, 'Saved. The resident was told.');
    const nour = await resident('Nour');
    await signUp(nour, '+201000000088');
    await home(nour);
    await context(nour).close();
  });
});

describe('a refused change', () => {
  step('Mona rejects a new name with a reason, and Omar reads it in the app', async () => {
    await sql("INSERT INTO profile_changes (compound_id, user_id, unit_id, field, old_value, new_value) VALUES (1, 1, 1, 'name', 'Omar', 'Omar Fathy')");
    await go(mona, 'profiles');
    await button(mona, /Omar/).click();
    await button(mona, 'Reject').click();
    await mona.getByRole('radio', { name: "Doesn't match the contract" }).check();
    await mona.getByRole('textbox').fill('Please send your ID card');
    await mona.getByRole('button', { name: /^Reject|^Send/ }).click();
    await see(mona, 'Saved. The resident was told.');
    assert.equal(await one("SELECT full_name FROM unit_members WHERE user_id = 1"), 'Omar');
    await app(omar, 'notifications');
    await see(omar, /Doesn.t match the contract|Please send your ID card/);
  });
});

describe('repairs', () => {
  step('from the request to the stars', async () => {
    await app(omar, 'maintenance/new');
    await tap(omar, 'category-plumbing');
    await type(omar, 'description', 'The kitchen tap leaks');
    loseAnswer('POST', /v1\/maintenance$/);
    await tap(omar, 'send-request');
    await see(omar, OFFLINE);
    await tap(omar, 'send-request');
    await tap(omar, 'track');
    assert.equal(await one('SELECT count(*)::int FROM maintenance_requests'), 1);
    await go(mona, 'maintenance');
    await button(mona, /kitchen tap/).click();
    await mona.getByRole('radio', { name: /TechA/ }).check();
    await button(mona, 'In progress').click();
    await button(mona, 'Save').click();
    await reload(omar);
    await see(omar, /In progress/i);
    await button(mona, 'Closed').click();
    await button(mona, 'Save').click();
    for (let i = 0; i < 40 && (await one('SELECT status::text FROM maintenance_requests')) !== 'closed'; i++) await mona.waitForTimeout(100);
    await reload(omar);
    await tap(omar, 'star-5');
    await see(omar, /thank/i);
    assert.equal(await one('SELECT rating FROM maintenance_requests'), 5);
  });
});

describe('losing access', () => {
  step('Vera lost her phone: Mona resets the codes, and she sets them up again', async () => {
    await go(mona, 'team');
    await button(mona, /ViewA/).click();
    await button(mona, 'Lost their phone?').click();
    await button(mona, 'Yes, reset the codes').click();
    await see(mona, 'Saved');
    await go(vera, 'fees');
    await vera.getByLabel('Password').waitFor(); // signed out
    await signInAgain(vera, 'va@gatex.test');
    await see(vera, 'Protect your account');
    secrets['va@gatex.test'] = secretOf(await vera.locator('bdi.ltr').innerText());
    await enterCode(vera, 'va@gatex.test');
    await vera.getByRole('heading', { name: 'Overview' }).waitFor();
  });
  step('an employee whose access is stopped is out at once', async () => {
    await go(mona, 'team');
    await button(mona, /ViewA/).click();
    await button(mona, 'Stop access').click();
    await button(mona, 'Yes, stop access').click();
    await mona.getByRole('dialog').waitFor({ state: 'detached' });
    await go(vera, 'fees');
    await vera.getByLabel('Password').waitFor();
  });
  step('signing out without internet ends the session on the server later', async () => {
    const sessions = () => one('SELECT count(*)::int FROM app_devices WHERE user_id = 4');
    assert.equal(await sessions(), 1);
    await app(driver, 'profile');
    await driver.getByTestId('sign-out').waitFor();
    const offline = (request: Route) => request.abort('internetdisconnected');
    await context(driver).route('https://api.gatex.test/**', offline); // the app's own files are on a phone already
    await tap(driver, 'sign-out');
    await tap(driver, 'answer-yes');
    await driver.getByTestId('log-in').waitFor();
    assert.equal(await sessions(), 1);
    await context(driver).unroute('https://api.gatex.test/**', offline);
    await reload(driver); // opens the app the next time
    for (let i = 0; i < 40 && (await sessions()); i++) await driver.waitForTimeout(100);
    assert.equal(await sessions(), 0);
  });
});

describe('every page, in both languages', () => {
  const PAGES = ['', 'apartments', 'profiles', 'household', 'units', 'units/import', 'fees', 'maintenance', 'facilities', 'facilities/1', 'entries', 'passes', 'news', 'analytics', 'settings', 'team', 'activity', 'notifications', 'profile', 'apartments?id=1', 'units?id=1', 'team?id=1', 'team?add=1', 'maintenance?id=1', 'facilities?booking=1', 'analytics?topic=approvals', 'analytics?topic=maintenance', 'analytics?topic=facilities', 'analytics?topic=residents'];
  const SCREENS = ['', 'visitors', 'facilities', 'profile', 'passes/new', 'digital-id', 'maintenance', 'maintenance/new', 'bookings', 'bookings/new?facility=1', 'posts', 'notifications', 'fees/1', 'apartments', 'edit-profile', 'household', 'members/new', 'help', 'change-number', 'change-sign-in-number', 'delete-account'];
  /** Opens it and waits until everything has arrived. Nothing may stick out at the side. */
  async function check(page: Page, address: string, name: string) {
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    assert.ok((await page.locator('body').innerText()).trim().length > 20, `${name} is empty`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name} is too wide`);
    assert.deepEqual(problems, [], name);
  }
  /** Several tabs at the same time, because there are many pages. */
  async function checkAll(page: Page, size: { width: number; height: number }, addresses: string[]) {
    await Promise.all([0, 1, 2].map(async (nth) => {
      const tab = await context(page).newPage();
      listen('A tab', tab);
      await tab.setViewportSize(size);
      for (const a of addresses.filter((_, i) => i % 3 === nth)) await check(tab, a, `${a}, ${size.width} wide`);
      await tab.close();
    }));
  }
  const dashboard = PAGES.map((p) => `${SITE}/dashboard/${p}`);
  for (const language of ['English', 'Arabic']) {
    step(`the dashboard on a computer and on a phone: ${language}`, async () => {
      await go(mona, language === 'Arabic' ? 'profile' : '');
      if (language === 'Arabic') { await button(mona, 'العربية').click(); await mona.locator('html[dir=rtl]').waitFor(); }
      for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) await checkAll(mona, size, dashboard);
    });
  }
  step('the app, Omar in English and Farah in Arabic', async () => {
    await app(farah, 'profile');
    await tap(farah, 'language-ar');
    await see(farah, 'اللغة');
    await Promise.all([omar, farah].map(async (page) => { // one tab each, like a phone
      for (const p of SCREENS) await check(page, `https://app.gatex.test/${p}`, `${page === omar ? 'Omar' : 'Farah'}: ${p || 'home'}`);
    }));
  });
});
