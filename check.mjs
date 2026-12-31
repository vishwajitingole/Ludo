import assert from "node:assert/strict";
import { start, finish, ROLL_MS } from "./src/game.js";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const url = "http://127.0.0.1:" + (process.env.PORT || 3099) + "/";
try {
  let a = await browser.newPage({ viewport: { width: 1280, height: 800 } }),
    b = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
  const errors = [];
  for (let p of [a, b]) {
    await p.addInitScript(() => {
      window.clips = [];
      window.joins = [];
      window.stops = [];
      window.voices = 0;
      window.impacts = [];
      window.redHits = [];
      window.rollTimes = [];
      new MutationObserver((changes) => {
        for (const change of changes) {
          const now = performance.now();
          if (
            change.attributeName === "aria-busy" &&
            change.target.matches(".roll")
          ) {
            if (change.target.ariaBusy === "true") window.rollStart = now;
            else window.rollTimes.push(now - window.rollStart);
          }
          for (const el of change.addedNodes) {
            if (el.classList?.contains("tomato-screen"))
              window.redHits.push({ start: now });
          }
          for (const el of change.removedNodes) {
            if (el.classList?.contains("tomato-screen"))
              window.redHits.at(-1).duration =
                now - window.redHits.at(-1).start;
          }
        }
      }).observe(document, {
        subtree: true,
        childList: true,
        attributeFilter: ["aria-busy"],
      });
      const proto = AudioBufferSourceNode.prototype;
      const start = proto.start,
        stop = proto.stop;
      proto.start = function (...args) {
        if (!this.loop && Math.abs(this.buffer.duration - 1.1755) < 0.045)
          window.impacts.push(args[0] - this.context.currentTime);
        else if (!this.loop && Math.abs(this.buffer.duration - 1.3061) < 0.05)
          window.joins.push(this.buffer.duration);
        else if (!this.loop && this.buffer.duration > 0.5)
          window.clips.push(this.buffer.duration);
        else if (
          this.buffer.sampleRate === 16000 &&
          this.buffer.length === 1024
        )
          window.voices++;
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
  // A shared invite can be the player's first visit, with no saved room.
  const guest = await browser.newPage();
  const inviteErrors = [];
  guest.on("pageerror", (error) => inviteErrors.push(error));
  await guest.goto(url + "?room=123456");
  assert.deepEqual(inviteErrors, []);
  assert.equal(
    await guest.getByPlaceholder("6-digit code").inputValue(),
    "123456",
  );
  assert.ok(await guest.getByRole("button", { name: "Join room" }).isVisible());
  await guest.close();
  await a.goto(url);
  await a.waitForTimeout(850);
  await a.screenshot({ path: "/tmp/ludo.png" });
  assert.equal(await a.locator("canvas").getAttribute("data-rendering"), "3d");
  assert.deepEqual(
    await a
      .locator(".base-face")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("aria-label").split(" ")[0]),
      ),
    ["Red", "Green", "Yellow", "Blue"],
  );
  await click(a, "5");
  await a.waitForTimeout(400);
  await a.screenshot({ path: "/tmp/board5.png" });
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
  await b.goto(url);
  await b.waitForTimeout(450);
  await b.screenshot({ path: "/tmp/phonelobby.png", fullPage: true });
  await click(b, "Online");
  await b.screenshot({ path: "/tmp/phoneonline.png", fullPage: true });
  await b.goto(url + "?room=" + code);
  await b.getByRole("button", { name: "Join room" }).click();
  for (const p of [a, b])
    await p.waitForFunction(() => window.joins.length === 1);
  console.log("Waiting-room join tune played for host and newcomer.");
  await a.locator('[title="Unmute microphone"]').click();
  await b.locator(".player .mic-on").first().waitFor({ state: "visible" });
  await b.waitForTimeout(900);
  if (!packets) throw Error("No simulated voice received");
  console.log("Received voice packets", packets);
  await a.locator('[title="Mute microphone"]').click();
  await click(a, "Start game");
  await b.locator(".roll").waitFor();
  await b.screenshot({ path: "/tmp/mobile.png", fullPage: true });
  assert.equal(await b.locator(".base-face").count(), 6);
  const badges = await b.locator(".base-face span").allInnerTexts();
  assert.equal(new Set(badges).size, 6);
  assert.deepEqual(badges, await b.locator(".player strong").allInnerTexts());
  assert.equal(await b.locator(".talk").innerText(), "Unmute mic");
  // Chrome's default fake mic can be silent. Use a non-silent stream
  // to check both playback and the voice activity indicators during play.
  for (const page of [a, b])
    await page.evaluate(() => {
      const ctx = new AudioContext();
      const out = ctx.createMediaStreamDestination();
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() - 0.5) * 0.2;
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.connect(out);
      source.start();
      navigator.mediaDevices.getUserMedia = async () => out.stream.clone();
    });
  await b.locator("#seat1 .voice-button").tap();
  await a.waitForFunction(() => window.voices > 2);
  await a.locator("#p1 em[data-status='Speaking']").waitFor();
  await b.locator("#p0 em[data-status='Muted']").waitFor();
  await b.locator(".speakers").getByText("You", { exact: true }).waitFor();
  await a.locator("#seat1.speaking").waitFor();
  await a.locator(".talk").click();
  await b.locator("#seat0.speaking").waitFor();
  await b.locator("#p0 em[data-status='Speaking']").waitFor();
  assert.equal(await b.locator(".base-face.speaking").count(), 2);
  await b.screenshot({ path: "/tmp/live.png" });
  await a.screenshot({ path: "/tmp/desktop.png" });
  await b.locator("#p0 .voice-button").tap();
  await b.locator("#seat0 .voice-button.silenced").waitFor();
  const mutedForMe = await b.evaluate(() => window.voices);
  const localBefore = await a.evaluate(() => window.voices);
  await b.waitForTimeout(400);
  assert.equal(await b.evaluate(() => window.voices), mutedForMe);
  assert((await a.evaluate(() => window.voices)) > localBefore);
  assert.equal(await a.locator(".talk").innerText(), "Mute mic");
  await b.locator("#seat0 .voice-button").tap();
  await b.waitForFunction((count) => window.voices > count, mutedForMe);
  await b.locator(".hear").tap();
  const before = await b.evaluate(() => window.voices);
  await b.waitForTimeout(400);
  assert.equal(await b.evaluate(() => window.voices), before);
  await b.locator(".hear").tap();
  await b.waitForFunction((count) => window.voices > count, before);
  await b.locator("#p1 .voice-button").tap();
  await a.locator("#p1 .mic-off").waitFor({ state: "attached" });
  const paused = await a.evaluate(() => window.voices);
  await a.waitForTimeout(400);
  assert.equal(await a.evaluate(() => window.voices), paused);
  await a.locator(".talk").click();
  console.log(
    "Two-way in-game voice, speaking indicators, mic and incoming mute verified.",
  );
  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [320, 568],
    [375, 667],
    [360, 800],
    [430, 932],
    [844, 390],
    [768, 1024],
    [390, 844],
  ]) {
    await b.setViewportSize({ width, height });
    await b.waitForTimeout(180);
    const sizes = await b.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
      document.querySelector(".roll").getBoundingClientRect().bottom,
    ]);
    console.log(width, height, sizes);
    assert(sizes[0] <= width && sizes[1] <= height && sizes[2] <= height);
    if (width === 320 || height === 320) {
      await b.locator("#seat0 .voice-button").tap();
      const notice = await b.locator("output").boundingBox();
      assert(
        notice && notice.y >= sizes[2],
        "Voice notice covers the roll button",
      );
    }
    assert(
      await b
        .locator(".show-roster")
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            el.scrollHeight <= el.clientHeight,
        ),
    );
    await b.screenshot({ path: "/tmp/phone" + width + ".png", fullPage: true });
    if (width === 320 || height === 320) {
      await b.locator(".show-roster").tap();
      await b.locator(".player .tomato").first().waitFor();
      await b.locator(".show-roster").tap();
    }
  }
  await b.locator(".camera").tap();
  await b.waitForTimeout(800);
  await b.screenshot({ path: "/tmp/top.png" });
  const wash = b.locator(".tomato-screen");
  await a.locator(".player .tomato").first().click();
  await b.locator(".fx").first().waitFor();
  assert.equal(await wash.count(), 0);
  for (const p of [a, b]) {
    await p.waitForFunction(() => window.impacts.length === 1);
    assert(await p.evaluate(() => Math.abs(window.impacts[0] - 0.54) < 0.05));
  }
  await b.waitForFunction(() => window.redHits.length === 1);
  assert.deepEqual(await wash.boundingBox(), {
    x: 0,
    y: 0,
    width: 390,
    height: 844,
  });
  assert.equal(
    await wash.evaluate((el) => getComputedStyle(el).pointerEvents),
    "none",
  );
  await b.waitForTimeout(105);
  assert(
    await wash.evaluate((el) => Number(getComputedStyle(el).opacity) > 0.8),
  );
  await b.screenshot({ path: "/tmp/tomato-hit.png" });
  await a.locator(".tomato-stamp").first().waitFor();
  await a.screenshot({ path: "/tmp/tomato-throw.png" });
  await b.locator('[title="Mute game sounds"]').tap();
  await b.waitForFunction(() =>
    window.stops.some((d) => Math.abs(d - 1.1755) < 0.045),
  );
  await wash.waitFor({ state: "detached" });
  const redMs = await b.evaluate(() => window.redHits[0].duration);
  assert(redMs >= 480 && redMs < 650);
  assert.equal(await a.evaluate(() => window.redHits.length), 0);
  console.log(
    "Only the target saw the red screen for",
    Math.round(redMs),
    "ms.",
  );
  await a.locator(".player .tomato").first().click();
  await a.waitForFunction(() => window.impacts.length === 2);
  await b.waitForFunction(() => window.redHits.length === 2);
  await wash.waitFor({ state: "detached" });
  assert.equal(await b.evaluate(() => window.redHits.length), 2);
  assert.equal(await b.evaluate(() => window.impacts.length), 1);
  await b.locator('[title="Enable game sounds"]').tap();
  console.log("Tomato impact synced on both clients and muted independently.");
  await click(b, "Chat");
  await click(b, "Good luck!");
  await a.locator("#seat1 .bubble").waitFor();
  await click(a, "Chat");
  await click(a, "😂");
  for (const page of [a, b]) {
    await page.locator("#seat0 .bubble").waitFor();
    assert.deepEqual(
      await page.locator(".base-face .bubble").allTextContents(),
      ["😂", "Good luck!"],
    );
    assert.equal(await page.locator(".playing .bubble").count(), 0);
  }
  await b.waitForTimeout(220);
  await b.screenshot({ path: "/tmp/board-chat-mobile.png" });
  await a.screenshot({ path: "/tmp/board-chat-desktop.png" });
  await click(a, "Roll dice");
  await b.waitForFunction(() => window.clips.length > 0);
  for (const page of [a, b]) {
    await page.getByText("Rolling…", { exact: true }).waitFor();
    assert(await page.locator(".roll").isDisabled());
    assert.equal(await page.locator(".cube > span").count(), 6);
    assert.equal(
      await page
        .locator(".cube")
        .evaluate((el) => getComputedStyle(el).animationDuration),
      "2s",
    );
  }
  await a.locator('[title="Unmute microphone"]').click();
  await a.locator('[title="Mute microphone"]').click();
  await b.screenshot({ path: "/tmp/rolling.png" });
  await b.locator('.roll[aria-busy="false"]').waitFor();
  const onlineMs = await b.evaluate(() => Math.round(window.rollTimes[0]));
  assert(Math.abs(onlineMs - ROLL_MS) < 200);
  assert.equal(await b.evaluate(() => window.clips.length), 1);
  await b.locator(".base-face .bubble").first().waitFor({ state: "detached" });
  console.log(
    "Simultaneous chat and emoji appeared at the correct board avatars and expired.",
  );
  console.log(
    "Voice, tomatoes and chat verified. Online roll lasted",
    onlineMs,
    "ms.",
  );
  await b.close();
  await a.goto(url);
  await click(a, "Local");
  await click(a, "2");
  await a.locator("#name1").fill("Taylor");
  await a.getByRole("button", { name: /Sprint/ }).click();
  await click(a, "Start game");
  await a.getByText("Taylor", { exact: true }).waitFor();
  await a.locator(".tomato").first().click();
  await a.waitForFunction(() => window.impacts.length === 1);
  await a.evaluate(() => {
    Math.random = () => 0.01;
  });
  await click(a, "Roll dice");
  await a.getByText("Rolling…", { exact: true }).waitFor();
  await a.locator(".tomato-screen").waitFor();
  await a.screenshot({ path: "/tmp/local-splat.png" });
  await a.locator(".tomato-screen").waitFor({ state: "detached" });
  assert.equal(await a.locator(".playing h2").innerText(), "Player 1’s turn");
  assert.equal(await a.locator(".pawn-target").count(), 0);
  await a.getByText("Taylor’s turn", { exact: true }).waitFor();
  const localMs = await a.evaluate(() => Math.round(window.rollTimes[0]));
  assert(Math.abs(localMs - ROLL_MS) < 200);
  console.log(
    "Local roll finished in",
    localMs,
    "ms before the automatic pass.",
  );
  await a.getByText(/Turn passed/).waitFor();
  await a.waitForFunction(() => window.clips.length === 1);
  await a.reload();
  await a.getByRole("button", { name: /Resume local game/ }).click();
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
    await a.getByRole("button", { name: /Resume local game/ }).click();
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
  // A saved forced finish should run by itself without a click.
  assert.equal(await a.locator(".pawn-target").count(), 0);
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
    "All six MP3s played on their respective events. Mute stopped victory playback and silenced new rolls.",
  );
  await checkFallback();
  async function checkFallback() {
    const p = await browser.newPage({
      viewport: { width: 375, height: 667 },
      hasTouch: true,
      isMobile: true,
    });
    p.on("pageerror", (e) => errors.push(e));
    await p.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl2" ? null : get.call(this, type, ...args);
      };
    });
    await p.goto(url);
    await p.getByText("Start game", { exact: true }).tap();
    await p.locator("canvas[data-rendering='2d']").waitFor();
    await p.evaluate(() => {
      Math.random = () => 0.95;
    });
    await p.locator(".roll").tap();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem("ludo.local.v1")).g.p[0][0] === 0,
    );
    await p.getByText("Roll dice", { exact: true }).waitFor();
    await p.locator(".roll").tap();
    await p.getByText("Pick a pawn", { exact: true }).waitFor();
    await p.waitForTimeout(800);
    assert.equal(await p.locator(".pawn-target").count(), 4);
    console.log(
      "Automatic release on six and manual choice on a second six verified.",
    );
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
