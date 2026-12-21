import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:8765/browse.html");
  await page
    .getByText(/\d[\d,]* postings/)
    .first()
    .waitFor();
  await page.getByLabel("Search titles").fill("analyst portfolio");
  await page
    .getByText(/\d[\d,]* postings/)
    .first()
    .waitFor();
  assert.ok(
    await page.locator(".job").count(),
    "word-order-independent search should find roles",
  );
  await page.locator(".star").first().click();
  assert.equal(
    await page.locator(".star").first().getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: /Shortlist/ }).click();
  assert.ok(await page.getByText("Application status").count());
  await page.getByLabel("Application status").first().selectOption("Applied");
  await page.reload();
  assert.equal(
    await page.getByLabel("Application status").first().inputValue(),
    "Applied",
  );
  const trackedID = await page.locator(".star").first().getAttribute("data-id");
  await page
    .locator(".application-note")
    .first()
    .fill('Ask about "research" & <next steps>');
  await page.locator(".follow-up").first().fill("2020-01-03");
  await page.reload();
  await page.locator("#stage").selectOption("due");
  await page.locator(".job").first().waitFor();
  assert.equal(
    await page.locator(".application-note").first().inputValue(),
    'Ask about "research" & <next steps>',
  );
  assert.match(await page.locator(".due").first().innerText(), /Follow-up due/);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#export-shortlist").click(),
  ]);
  assert.equal(download.suggestedFilename(), "fieldnote-shortlist.csv");
  await page.locator(".star").first().click();
  assert.equal(await page.locator(".job").count(), 0);
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal(await page.locator(".job").count(), 1);
  await page.goto(
    "http://127.0.0.1:8765/browse.html?job=" + encodeURIComponent(trackedID),
  );
  await page.locator(".job").waitFor();
  assert.equal(await page.locator(".star").getAttribute("data-id"), trackedID);
  await page.locator(".job summary").click();
  assert.ok(await page.locator(".evidence").isVisible());
  await page.locator("#matches").click();
  assert.equal(
    await page.locator(".job").count(),
    await page.locator(".badge.fit").count(),
  );
  await page.locator("#role").click();
  await page.locator("#area").selectOption("local");
  assert.match(page.url(), /area=local/);
  await page.locator("#theme").click();
  await page.reload();
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === "dark",
  );
  await page.locator("#theme").click();
  await page.goto("http://127.0.0.1:8765/market.html");
  await page.getByText("Market overview.").waitFor();
  await page.locator(".chart-card").first().waitFor();
  await page.locator("#market-role").click();
  await page.locator("#range").selectOption("7");
  assert.ok((await page.locator(".bar-cell").count()) <= 7);
  await page.locator(".timeline summary").click();
  assert.ok(await page.locator(".timeline table").isVisible());
  await page.goto("http://127.0.0.1:8765/index.html");
  await page.getByText("Source health").waitFor();
  await page.locator("#stats .stat").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.doesNotMatch(
    await page.locator("#coverage").textContent(),
    /429|rate.limit|too many requests/i,
  );
  await page.screenshot({ path: "fieldnote-preview.png", fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator(".mobile-nav").isVisible(), true);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  const firstVisitContext = await browser.newContext();
  const firstVisit = await firstVisitContext.newPage();
  await firstVisit.goto("http://127.0.0.1:8765/index.html");
  await firstVisit.getByText("Source health").waitFor();
  await firstVisit.waitForFunction(
    () => navigator.serviceWorker.controller !== null,
  );
  await firstVisit.locator("#stats .stat").first().waitFor();
  await firstVisitContext.setOffline(true);
  await firstVisit.reload();
  await firstVisit.getByText(/Offline or unavailable/).waitFor();
  await firstVisit.getByText("Source health").waitFor();
  await firstVisit.goto("http://127.0.0.1:8765/browse.html?mode=shortlist");
  await firstVisit.getByText("Your shortlist is empty").waitFor();
  await firstVisitContext.close();
  await page.setViewportSize({ width: 760, height: 1100 });
  await page.goto("http://127.0.0.1:8765/email-preview.html");
  await page.getByRole("heading", { level: 1 }).waitFor();
  const expectedJobs = Number(
    await page
      .locator('meta[name="fieldnote-job-count"]')
      .getAttribute("content"),
  );
  const maximumJobs = Number(
    await page
      .locator('meta[name="fieldnote-job-limit"]')
      .getAttribute("content"),
  );
  assert.ok(Number.isInteger(expectedJobs) && expectedJobs >= 0);
  assert.equal(maximumJobs, 10);
  assert.ok(expectedJobs <= maximumJobs);
  assert.equal(
    await page.getByRole("heading", { level: 2 }).count(),
    expectedJobs,
  );
  assert.equal(
    await page.getByRole("link", { name: /View role.*apply/ }).count(),
    expectedJobs,
  );
  assert.equal(
    await page.getByRole("link", { name: "Track in Fieldnote" }).count(),
    expectedJobs,
  );
  assert.doesNotMatch(
    await page.locator("body").innerText(),
    /HTTP Error|Too Many Requests/i,
  );
  await page.screenshot({ path: "digest-preview.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
