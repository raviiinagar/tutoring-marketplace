import { test, expect, type Page } from "@playwright/test";
import { auditAccount } from "./audit-ui-fixtures";

// ADR0024: Student / Teacher mode, the sign-in guard and the public features that never wait for it.
const origin = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3100";
const slow = { timeout: 45000 };
const main = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });

async function openMenu(page: Page) {
  const button = page.getByRole("button", { name: /My account( menu)?$/ });
  await expect(button).toBeEnabled(slow);
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  return menu;
}
async function expectMode(page: Page, mode: "Student" | "Teacher") {
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitemradio", { name: new RegExp("^" + mode) })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
}
async function savedMode(page: Page) {
  return (await (await page.request.get("/v1/me")).json()).user.active_mode;
}
async function setRoles(page: Page, roles: string[]) {
  expect((await page.request.post("/v1/me/roles", { headers: { Origin: origin }, data: { roles } })).status()).toBe(200);
}
async function signIn(page: Page, account: { email: string; password: string }) {
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled(slow);
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
/** Records every workspace element that appears at any moment, however briefly. */
async function watchForPrivateUi(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { privateUi: seen });
    const look = () => {
      for (const nav of document.querySelectorAll('nav[aria-label*="orkspace navigation"]'))
        seen.push(location.pathname + " nav " + nav.getAttribute("aria-label"));
      if (/Loading your (account|teaching workspace)/.test(document.body?.innerText ?? ""))
        seen.push(location.pathname + " workspace text");
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
}

test("the chosen mode is remembered on every page, after a reload and after signing in again", async ({ page, baseURL }) => {
  test.setTimeout(240000);
  const account = await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER", "TUTOR"]);
  await page.goto("/account");
  await (await openMenu(page)).getByRole("menuitemradio", { name: /^Teacher/ }).click();
  await expect(page).toHaveURL(/\/tutor\/dashboard$/, slow);
  await page.goto("/");
  await expectMode(page, "Teacher");
  await page.reload();
  await expectMode(page, "Teacher");
  // Teacher mode: no learner search or Saved Tutors in the header.
  await page.goto("/tutor/dashboard");
  await expect(main(page).getByRole("link", { name: "My ads", exact: true })).toBeVisible(slow);
  await expect(main(page).getByRole("link", { name: "Saved Tutors" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /What would you like to learn/ })).toHaveCount(0);
  // Sign out from the account menu, then return to the saved mode.
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitem", { name: "Account settings" })).toHaveAttribute("href", "/account/settings");
  await menu.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(origin + "/", slow);
  await expect(main(page).getByRole("link", { name: "Become a Tutor" })).toBeVisible(slow);
  expect((await page.request.get("/v1/me")).status()).toBe(401);
  await page.goto("/auth/signin");
  await signIn(page, account);
  await expect(page).toHaveURL(/\/tutor\/dashboard$/, slow);
});

test("both workspace switches and the menu switch to Student and stay there", async ({ page, baseURL }) => {
  test.setTimeout(240000);
  await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER", "TUTOR"]);
  await page.goto("/tutor/dashboard");
  await page.getByRole("button", { name: "Switch to learning" }).click(slow);
  await expect(page).toHaveURL(/\/account$/, slow);
  await page.waitForTimeout(1000);
  expect(await savedMode(page)).toBe("student");
  await page.getByRole("button", { name: "Switch to teaching" }).click(slow);
  await expect(page).toHaveURL(/\/tutor\/dashboard$/, slow);
  await page.waitForTimeout(1000);
  expect(await savedMode(page)).toBe("teacher");
  await (await openMenu(page)).getByRole("menuitemradio", { name: /^Student/ }).click();
  await expect(page).toHaveURL(/\/account$/, slow);
  await page.goto("/");
  await expectMode(page, "Student");
  expect(await savedMode(page)).toBe("student");
});

test("an account that chose Learn is not invited to teach but can still use Teacher in the menu", async ({ page, baseURL }) => {
  test.setTimeout(240000);
  const account = await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER"]);
  await page.goto("/account");
  await expect(page.getByRole("navigation", { name: "Workspace navigation", exact: true })).toBeVisible(slow);
  await expect(page.getByRole("button", { name: /Start teaching|Switch to teaching/ })).toHaveCount(0);
  await (await openMenu(page)).getByRole("menuitemradio", { name: /^Teacher/ }).click();
  await expect(page).toHaveURL(/\/tutor\/dashboard$/, slow);
  await expect(page.getByRole("heading", { name: "Start teaching" })).toBeVisible(slow);
  await page.context().clearCookies();
  await page.goto("/auth/signin");
  await signIn(page, account);
  await expect(page).toHaveURL(/\/tutor\/dashboard$/, slow);
});

test("signed-out visits show only a loader, then return to the requested page after sign-in", async ({ page, baseURL }) => {
  test.setTimeout(300000);
  const account = await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER", "TUTOR"]);
  await page.context().clearCookies();
  await watchForPrivateUi(page);
  for (const route of ["/tutor", "/tutor/dashboard", "/tutor/listings", "/tutor/evaluations", "/account", "/account/settings", "/connections", "/requests", "/saved-tutors", "/payments", "/learners", "/notifications"]) {
    await page.goto(route);
    await expect(page, route).toHaveURL((url) => url.pathname === "/auth/signin", slow);
    // Any later redirect from the page's own data must not lose the requested page.
    await page.waitForTimeout(700);
    expect(new URL(page.url()).searchParams.get("next"), route).toBe(route);
    expect(await page.evaluate(() => (window as unknown as { privateUi: string[] }).privateUi), route).toEqual([]);
  }
  await page.goto("/tutor/listings");
  await expect(page).toHaveURL((url) => url.pathname === "/auth/signin", slow);
  await signIn(page, account);
  await expect(page).toHaveURL(/\/tutor\/listings$/, slow);
});

test("a signed-in teaching page never shows the signed-out header", async ({ page, baseURL }) => {
  test.setTimeout(180000);
  await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER", "TUTOR"]);
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { invitations: seen });
    new MutationObserver(() => {
      for (const header of document.querySelectorAll("header"))
        if (/Become a Tutor/.test(header.textContent ?? "")) seen.push(location.pathname);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/tutor/dashboard");
  await expect(main(page).getByRole("link", { name: "My ads", exact: true })).toBeVisible(slow);
  expect(await page.evaluate(() => (window as unknown as { invitations: string[] }).invitations)).toEqual([]);
});

test("search, the subject arrows and the hearts work while the account check is still loading", async ({ page }) => {
  test.setTimeout(180000);
  await page.route("**/v1/auth/session", () => {});
  await page.goto("/");
  const subject = page.getByRole("combobox", { name: "Subject or exam", exact: true });
  await expect(subject).toBeEnabled();
  await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled();
  for (const heart of await page.getByRole("button", { name: /to saved Tutors$/ }).all()) await expect(heart).toBeEnabled();
  // Typed straight away, before the page's script has loaded: the text must not be lost.
  await subject.fill("Maths");
  await page.getByRole("option", { name: "Mathematics", exact: true }).click(slow);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/tutors\?.*subject_id=subject-mathematics/, slow);
});

test("every Become a Tutor link signs up to teach, and the new account opens its first ad", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("/");
  await expect(main(page).getByRole("link", { name: "Become a Tutor" })).toBeVisible(slow);
  const targets = await page.getByRole("link", { name: "Become a Tutor" }).evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(targets.length).toBeGreaterThan(1);
  expect(new Set(targets)).toEqual(new Set(["/auth/signup?intent=teach"]));
  const email = `account-mode-${Date.now()}@example.test`, password = "Fictional-account-mode-321!";
  expect((await page.request.post("/v1/auth/registrations", { headers: { Origin: origin }, data: { display_name: "Fictional New Tutor", email, password, intent: "teach" } })).status()).toBe(202);
  let link = "";
  await expect.poll(async () => {
    const inbox = await (await page.request.get("/dev/mail")).json();
    link = inbox.messages.find((m: { to: string }) => m.to === email)?.verification_url || "";
    return !!link;
  }, { timeout: 20000 }).toBe(true);
  expect((await page.request.post("/v1/auth/verifications", { headers: { Origin: origin }, data: { token: new URL(link).hash.slice(7) } })).ok()).toBe(true);
  await page.goto("/auth/signin");
  await signIn(page, { email, password });
  await expect(page).toHaveURL(/\/tutor$/, slow);
});

test("the main pages log no console errors or warnings", async ({ page, baseURL }, info) => {
  test.setTimeout(300000);
  const problems: string[] = [];
  // The dev server applies its stylesheet late, so Chrome reports the preloaded fonts as unused.
  // The built site does not log this (checked on the live pages, 19 Dec 2026).
  const devOnly = (text: string) => process.env.PLAYWRIGHT_BUILT_UI !== "true" && /\/fonts\/\S+ was preloaded using link preload but not used/.test(text);
  page.on("console", (message) => {
    if (devOnly(message.text())) return;
    if (["error", "warning"].includes(message.type())) problems.push(`${new URL(page.url()).pathname} ${message.type()}: ${message.text().slice(0, 600)} @ ${message.location().url}`);
  });
  page.on("pageerror", (error) => problems.push(`${new URL(page.url()).pathname} pageerror: ${error.message.slice(0, 600)}`));
  const visit = async (route: string) => {
    await page.goto(route);
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
  };
  for (const route of ["/", "/tutors", "/auth/signin", "/auth/signup", "/tutor"]) await visit(route);
  await auditAccount(page.request, baseURL!);
  await setRoles(page, ["LEARNER", "TUTOR"]);
  for (const route of ["/", "/tutors", "/account", "/tutor", "/tutor/dashboard", "/tutor/listings"]) await visit(route);
  await info.attach("console problems", { body: problems.join("\n"), contentType: "text/plain" });
  expect(problems).toEqual([]);
});
