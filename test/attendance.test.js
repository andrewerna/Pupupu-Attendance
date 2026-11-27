import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { application } from "../server.js";
import { database, score, lecture, manage, info } from "../attendance.js";

const setup = {
  course: 'Innovation, "A"',
  stream: "Business",
  mode: "Demo",
  control: "Automatic",
  duration: 90,
  window: 15,
  interval: 5,
  warning: 5,
  grace: 1,
};
for (const [i, expected] of [
  0, 0.25, 0.25, 0.5, 0.25, 0.25, 0.5, 1,
].entries()) {
  test("Attendance scale " + i.toString(2).padStart(3, "0"), () => {
    assert.equal(score([i & 4, i & 2, i & 1]), expected);
  });
}
test("Automatic windows and manual scheduling keep their order", () => {
  const now = 100000;
  const auto = lecture(
    { ...setup, mode: "Standard", duration: 4800, window: 60, warning: 300 },
    now,
  );
  assert.ok(
    auto.checks[1].start >= now + 360000 &&
      auto.checks[1].start <= now + 4680000,
  );
  assert.equal(info(auto, now + 4800000).ended, true);
  const l = lecture({ ...setup, control: "Manual" }, now);
  assert.equal(info(l, now + 1000000).ended, false);
  assert.throws(() => manage(l, "open", { n: 2 }, now));
  manage(l, "reschedule", { n: 1, delay: 5 }, now);
  assert.equal(info(l, now + 5000).checks[0].state, "Open");
  manage(l, "close", { n: 1 }, now + 6000);
  manage(l, "cancel", { n: 2 }, now + 6000);
  manage(l, "open", { n: 3 }, now + 6000);
  assert.deepEqual(
    info(l, now + 6000).checks.map((c) => c.state),
    ["Closed", "Cancelled", "Open"],
  );
});
function decode(qr) {
  const image = PNG.sync.read(Buffer.from(qr.split(",")[1], "base64"));
  const result = jsQR(
    new Uint8ClampedArray(image.data),
    image.width,
    image.height,
  );
  assert.ok(result, "PNG decodes as an actual QR symbol");
  return new URL(result.data);
}
test("Shared server, rotating QR, exceptions, exports, archive and restart", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pupupu-"));
  let db,
    server,
    base,
    now = 100000000;
  async function boot() {
    db = database(join(dir, "test.sqlite"));
    server = application({
      db,
      clock: () => now,
      baseUrl: "https://campus.example",
      lecturerPassword: "test-pw",
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port;
  }
  async function stop() {
    await new Promise((r) => server.close(r));
    db.close();
  }
  await boot();
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function request(path, user = "", data) {
    const r = await fetch(base + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { Cookie: user, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    return {
      status: r.status,
      body: r.headers.get("content-type").includes("json")
        ? await r.json()
        : await r.text(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  const sign = async (user, password) =>
    (await request("login", "", { user, password })).cookie;
  const teacher = await sign("lecturer", "test-pw"),
    a = await sign("student01", "StudentDemo24"),
    b = await sign("student02", "StudentDemo24");
  assert.equal(
    (await request("login", "", { user: "lecturer", password: "wrong" }))
      .status,
    401,
  );
  assert.equal((await request("state")).status, 401);
  assert.equal((await request("lectures", a, setup)).status, 403);
  const {
    body: { id },
    status,
  } = await request("lectures", teacher, setup);
  assert.equal(status, 201);
  assert.equal((await request("lectures", teacher, setup)).status, 409);
  const state = async (user) => (await request("state", user)).body;
  const init = await state(teacher);
  assert.equal(init.rows.length, 20);
  assert.equal((await state(a)).rows.length, 1);
  assert.equal((await state(a)).screen, undefined);
  assert.equal((await request("screen?id=" + id + "&key=wrong")).status, 404);
  const projection = async () =>
    (await request("screen?id=" + id + "&key=" + init.screen)).body;
  const first = await projection();
  assert.doesNotMatch(
    JSON.stringify(first),
    /student01|Participant 01|"key"|"rows"/,
  );
  const link = decode(first.qr);
  assert.equal(link.origin, "https://campus.example");
  const code = link.hash.slice(1);
  const scan = async (user, code) =>
    (await request("scan", user, { code })).body.result;
  assert.equal(await scan("", code), "Student sign-in required");
  assert.equal(await scan(teacher, code), "Student sign-in required");
  assert.equal(await scan(a, code + "x"), "Invalid QR code");
  assert.deepEqual(
    (await Promise.all([scan(a, code), scan(a, code), scan(b, code)])).sort(),
    ["Already checked in", "Recorded", "Recorded"],
  );
  assert.equal((await state(teacher)).rows.filter((r) => r.flags[0]).length, 2);
  now += 5000;
  assert.notEqual(decode((await projection()).qr).hash.slice(1), code);
  assert.equal(await scan(a, code), "Already checked in"); // within the configured grace
  now += 1000;
  assert.equal(await scan(a, code), "QR code expired");
  const action = async (action, more = {}) =>
    request("manage", teacher, { id, action, ...more });
  const fix = async (state, reason) =>
    request("correct", teacher, {
      id,
      n: 1,
      student: "student01",
      state,
      reason,
    });
  assert.equal((await fix("removed", " ")).status, 400);
  await fix("reserve", "Card reader confirmation");
  assert.equal((await state(a)).rows[0].score, 0.25);
  now = first.lecture.checks[1].start;
  assert.equal(await scan(a, code), "Check-in window closed");
  const middle = decode((await projection()).qr).hash.slice(1);
  await action("network", { network: true, simulation: "fail" });
  assert.equal(await scan(a, middle), "Network verification required");
  await action("network", { network: true, simulation: "unavailable" });
  assert.equal(await scan(a, middle), "Technical issue — pending review");
  assert.equal((await state(a)).rows[0].score, null);
  await action("network", { network: false, simulation: "unavailable" });
  assert.equal(await scan(a, middle), "Recorded");
  now = first.lecture.checks[2].start;
  assert.equal(
    await scan(a, decode((await projection()).qr).hash.slice(1)),
    "Recorded",
  );
  now += 15000;
  assert.equal((await projection()).qr, null);
  assert.equal((await state(a)).rows[0].score, 1);
  assert.equal((await state(a)).rows[0].status, "Final");
  assert.equal((await state(b)).rows[0].score, 0.25);
  for (const kind of ["events", "attendance", "comparison"]) {
    const path = "export?id=" + id + "&kind=" + kind;
    assert.equal((await request(path, a)).status, 403);
    const report = (await request(path, teacher)).body;
    assert.match(report, /student01/);
    if (kind === "events") assert.match(report, /Card reader confirmation/);
    if (kind === "comparison")
      assert.match(report, /"student01","1","1","1","Final"/);
  }
  await stop();
  await boot();
  assert.equal((await state(a)).rows[0].score, 1);
  const second = await request("lectures", teacher, setup);
  assert.equal(second.status, 201);
  assert.equal((await state(teacher)).lecture.network, true);
  assert.equal((await state(a)).lecture.checks, undefined);
  assert.equal((await state(a)).rows[0].score, 0);
  assert.equal((await request("state?id=" + id, a)).body.rows[0].score, 1);
  assert.equal(await scan(a, code), "Check-in window closed");
  await request("logout", a, {});
  assert.equal((await request("state", a)).status, 401);
});
