import assert from "node:assert/strict";
import express from "express";
import { chromium } from "playwright-core";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.LUDO_DATA = mkdtempSync(join(tmpdir(), "ludo-reconnect-"));
const { default: server, app } = await import("./backend/hub.js");

const browser = await chromium.launch({ channel: "chrome" });
try {
  app.use(express.static("dist"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const host = await browser.newPage();
  const context = await browser.newContext();
  let guest = await context.newPage();
  await guest.setViewportSize({ width: 390, height: 844 });
  const viewer = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  for (const ctx of [host.context(), context, viewer.context()]) {
    ctx.setDefaultTimeout(8000);
    ctx.on("weberror", (e) => errors.push(e.error()));
  }
  const click = (page, text) => page.getByText(text, { exact: true }).click();
  for (const page of [host, guest, viewer])
    await page.addInitScript(() => {
      window.washes = [];
      new MutationObserver((mutations) => {
        for (const change of mutations) {
          for (const el of change.addedNodes) {
            if (!el.classList?.contains("throw-screen")) continue;
            const rect = el.getBoundingClientRect();
            window.washes.push({
              label: el.textContent,
              start: performance.now(),
              covers: rect.width === innerWidth && rect.height === innerHeight,
              clickThrough: getComputedStyle(el).pointerEvents === "none",
            });
          }
          for (const el of change.removedNodes) {
            if (el.classList?.contains("throw-screen"))
              window.washes.at(-1).duration =
                performance.now() - window.washes.at(-1).start;
          }
        }
      }).observe(document, { childList: true, subtree: true });

      window.hits = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (at, ...rest) {
        if (Math.abs(this.buffer.duration - 1) < 0.02)
          window.hits.push(at - this.context.currentTime);
        return start.call(this, at, ...rest);
      };
    });
  await host.goto(url);
  await click(host, "Online");
  await click(host, "Create room");
  const code = (await host.locator(".tools button").first().innerText()).slice(
    1,
  );
  const invite = url + "?room=" + code;
  await guest.goto(invite);
  await guest.getByRole("button", { name: "Join room" }).click();
  await guest.locator(".tools").waitFor();
  await click(host, "Start game");
  await guest.locator(".roll").waitFor();
  await viewer.goto(invite);
  await viewer.locator(".recover summary").click();
  await click(viewer, "Watch as spectator");
  await viewer.locator(".roll").waitFor();
  await host.getByTitle("Game settings").click();
  await host.locator(".qr").waitFor();
  await host.getByPlaceholder("Message everyone").fill("Hello room");
  await click(host, "Send");
  await guest.getByText(/Hello room/).waitFor();
  await host.getByTitle("Close").click();
  // The final throw checks that muting the receiver does not hide a hit.
  const captions = ["CRACK!", "WHACK!", "BLOOM!", "MWAH!", "SPLASH!"];
  for (const [index, item] of [
    "egg",
    "slipper",
    "flowers",
    "heart",
    "Water balloon",
  ].entries()) {
    await host.locator(".extra-actions button").first().click();
    await host.locator(".throw-grid button").filter({ hasText: item }).click();
    if (item === "Water balloon")
      await guest.getByTitle("Mute game sounds").click();
    await host.locator(".tomato").first().click();
    await host.waitForFunction((n) => window.hits.length >= n, index + 1);
    const screen = guest.locator(".throw-screen");
    await guest.waitForFunction(() => document.querySelector(".throw-screen"));
    if (process.env.HIT_PREVIEWS) {
      await guest.waitForTimeout(125);
      await guest.screenshot({
        path: join(tmpdir(), "ludo-hit-" + index + ".png"),
      });
    }
    await viewer.locator(".throw-stamp").first().waitFor();
    await screen.waitFor({ state: "detached" });
    const hit = await guest.evaluate(() => window.washes.at(-1));
    assert.equal(hit.label, captions[index]);
    assert(hit.covers && hit.clickThrough);
    assert(hit.duration >= 480 && hit.duration < 750);
  }
  assert.equal(await guest.evaluate(() => window.hits.length), 4);
  for (const page of [host, viewer]) {
    assert.equal(await page.evaluate(() => window.washes.length), 0);
  }
  await viewer.close();
  assert.equal(await host.evaluate(() => window.hits.length), 5);
  assert(
    await host.evaluate(() =>
      window.hits.every((delay) => Math.abs(delay - 0.54) < 0.06),
    ),
  );
  console.log(
    "QR, chat, five timed sounds, muted hits and receiver-only overlays verified.",
  );
  const seat = host.locator(".player").nth(1);
  const bot = seat.locator(".bot-icon");
  const name = await seat.locator("strong").innerText();
  await guest.evaluate(() => localStorage.removeItem("ludo.online.v1"));
  await guest.close();
  await bot.waitFor();
  guest = await context.newPage();
  await guest.goto(invite);
  await guest.locator(".roll").waitFor();
  await bot.waitFor({ state: "detached" });
  assert.equal(await seat.locator("strong").innerText(), name);
  for (const page of [guest, host]) {
    await page.getByTitle("Leave game").click();
    await click(page, "Leave game");
    await page.getByText("Rejoin room", { exact: false }).waitFor();
  }
  await guest.reload();
  await guest.getByText("Rejoin room", { exact: false }).click();
  await guest.locator(".roll").waitFor();
  await guest.locator(".player").first().locator(".bot-icon").waitFor();
  await host.getByText("Rejoin room", { exact: false }).click();
  await host.locator(".roll").waitFor();
  await guest
    .locator(".player")
    .first()
    .locator(".bot-icon")
    .waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Recovered both seats after tab loss, bot takeover and empty-room pause.",
  );
} finally {
  await browser.close();
  server.close();
}
