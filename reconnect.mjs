import assert from "node:assert/strict";
import express from "express";
import { chromium } from "playwright-core";
import server, { app } from "./backend/hub.js";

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
