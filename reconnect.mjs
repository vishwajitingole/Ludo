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
  const errors = [];
  for (const ctx of [host.context(), context]) {
    ctx.setDefaultTimeout(8000);
    ctx.on("weberror", (e) => errors.push(e.error()));
  }
  const click = (page, text) => page.getByText(text, { exact: true }).click();
  await host.addInitScript(() => {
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
  await host.getByTitle("Game settings").click();
  await host.locator(".qr").waitFor();
  await host.getByPlaceholder("Message everyone").fill("Hello room");
  await click(host, "Send");
  await guest.getByText(/Hello room/).waitFor();
  await host.getByTitle("Close").click();
  for (const [index, item] of [
    "egg",
    "slipper",
    "flowers",
    "heart",
    "Water balloon",
  ].entries()) {
    await host.locator(".extra-actions button").first().click();
    await host.locator(".throw-grid button").filter({ hasText: item }).click();
    await host.waitForTimeout(800);
    await host.locator(".tomato").first().click();
    await host.waitForFunction((n) => window.hits.length >= n, index + 1);
    await guest.locator(".fx").first().waitFor();
  }
  assert(
    await host.evaluate(() =>
      window.hits.every((delay) => Math.abs(delay - 0.54) < 0.06),
    ),
  );
  console.log("QR, chat and five new impact sounds verified.");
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
