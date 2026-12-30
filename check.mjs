import assert from "node:assert/strict";
import { start, finish } from "./src/game.js";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const url = "http://127.0.0.1:3099/";
try {
  let a = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
    b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  for (let p of [a, b]) {
    await p.addInitScript(() => {
      window.clips = [];
      window.stops = [];
      const proto = AudioBufferSourceNode.prototype;
      const start = proto.start,
        stop = proto.stop;
      proto.start = function (...args) {
        if (this.buffer.duration > 0.5) window.clips.push(this.buffer.duration);
        return start.apply(this, args);
      };
      proto.stop = function (...args) {
        window.stops.push(this.buffer?.duration);
        return stop.apply(this, args);
      };
    });
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => errors.push(e));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
  }
  let click = (p, t) => p.getByText(t, { exact: true }).first().click();
  await a.goto(url);
  await a.waitForTimeout(850);
  await a.screenshot({ path: "/tmp/ludo.png" });
  await click(a, "6");
  await click(a, "Online");
  await a.waitForTimeout(550);
  await a.screenshot({ path: "/tmp/ludo6.png" });
  await click(a, "Create room");
  let code = (await a.locator(".tools button").first().innerText()).slice(1);
  let packets = 0;
  b.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => {
      if (Buffer.isBuffer(payload) && payload.length === 2050) packets++;
    }),
  );
  await b.goto(url + "?room=" + code);
  await b.getByRole("button", { name: "Join room" }).click();
  await a.locator('[title="Unmute microphone"]').click();
  await b.locator(".player svg").first().waitFor({ state: "attached" });
  await b.waitForTimeout(900);
  if (!packets) throw Error("No simulated voice received");
  console.log("Received voice packets", packets);
  await a.locator('[title="Mute microphone"]').click();
  await click(a, "Start game");
  await b.locator(".roll").waitFor();
  await b.screenshot({ path: "/tmp/mobile.png", fullPage: true });
  await a.locator(".player button").first().click();
  await b.locator(".fx").first().waitFor();
  await click(b, "Chat");
  await click(b, "Good luck!");
  await a.locator(".bubble").waitFor();
  await click(a, "Roll dice");
  await b.waitForFunction(() => window.clips.length > 0);
  await a.locator('[title="Unmute microphone"]').click();
  await a.locator('[title="Mute microphone"]').click();
  await b.waitForTimeout(250);
  assert.equal(await b.evaluate(() => window.clips.length), 1);
  console.log("Voice, tomatoes, chat and online roll verified.");
  await b.close();
  await a.goto(url);
  await click(a, "Local");
  await click(a, "2");
  await a.locator("#name1").fill("Taylor");
  await a.getByRole("button", { name: /Sprint/ }).click();
  await click(a, "Start game");
  await a.getByText("Taylor", { exact: true }).waitFor();
  await click(a, "Roll dice");
  await a.waitForFunction(() => window.clips.length === 1);
  await a.reload();
  await a.locator(".resume").click();
  await a.getByText("Taylor", { exact: true }).waitFor();
  assert.equal(await a.evaluate(() => window.clips.length), 0);
  const room = await a.evaluate(() =>
    JSON.parse(localStorage.getItem("ludo.local.v1")),
  );
  assert.equal(room.goal, 1);
  assert.equal(room.g.count, 1);
  console.log("Local pass-and-play and saved turn restored.");
  // Start from legal near-finish positions to exercise real board hit testing
  // and audio playback without requiring hundreds of random rolls.
  async function fixture(goal) {
    const g = start(2, goal);
    g.die = g.roll = g.count = 1;
    g.p[0][0] = goal === 1 ? finish(2) - 1 : 3;
    if (goal === 4) {
      g.p[1][0] = 30;
      g.p[0][1] = finish(2) - 1;
    }
    await a.evaluate(
      (r) => localStorage.setItem("ludo.local.v1", JSON.stringify(r)),
      { ...room, g, goal },
    );
    await a.reload();
    await a.locator(".resume").click();
    await a.waitForTimeout(700);
  }
  async function move(num) {
    const target = a.getByRole("button", {
      name: new RegExp("Move pawn " + num),
    });
    await target.waitFor();
    await a.waitForFunction(
      () => document.querySelector(".pawn-target")?.style.left,
    );
    let box = await target.boundingBox();
    await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await fixture(4);
  await move(1);
  await a.getByText("Captured!", { exact: true }).waitFor();
  await a.evaluate(() => {
    Math.random = () => 0.01;
  });
  await click(a, "Roll dice");
  await a.waitForFunction(() => window.clips.length === 2);
  await move(2);
  await a.getByText("Home!", { exact: true }).waitFor();
  await a.waitForFunction(() => window.clips.length === 3);
  const clips = await a.evaluate(() => window.clips);
  for (let i = 0; i < 3; i++)
    assert(
      Math.abs(clips[i] - [1.07, 1.39, 1.85][i]) < 0.08,
      JSON.stringify(clips),
    );
  await click(a, "Stats");
  await a.locator("table").waitFor();
  await a.locator('[title="Close"]').click();
  await fixture(1);
  await move(1);
  await a.getByText(/wins!/).waitFor();
  await a.waitForFunction(() => window.clips[0] > 10);
  await a.waitForTimeout(500);
  await a.screenshot({ path: "/tmp/ludowin.png" });
  await a.locator('[title="Mute game sounds"]').click();
  await a.waitForFunction(() => window.stops.some((d) => d > 10));
  await click(a, "Play again");
  await click(a, "Roll dice");
  await a.waitForTimeout(370);
  assert.equal(await a.evaluate(() => window.clips.length), 1);
  console.log(
    "All four MP3s played on their respective events. Mute stopped victory playback and silenced new rolls.",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
