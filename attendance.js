import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

export const students = Array.from({ length: 200 }, (_, i) => ({
  id: "student" + String(i + 1).padStart(2, "0"),
  name: "Участник " + String(i + 1).padStart(2, "0"),
}));
// Earlier lectures were created with the original twenty-account roster.
export function roster(l) {
  return students.slice(0, l.rosterSize ?? 20);
}
export function score([first, middle, last]) {
  if (first && middle && last) return 1;
  if (middle && (first || last)) return 0.5;
  return first || middle || last ? 0.25 : 0;
}
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
function number(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max)
    fail("Invalid " + label);
  return value;
}
export function label(value, field, max = 100) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail("Enter " + field);
  return value.trim();
}
export function database(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS lectures(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS decks(lecture TEXT PRIMARY KEY, pdf BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS marks(lecture TEXT, student TEXT, n INTEGER, state TEXT, at INTEGER, PRIMARY KEY(lecture,student,n));
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, lecture TEXT, participant TEXT, n INTEGER, at INTEGER,
    result TEXT, reason TEXT, network INTEGER, manual INTEGER);`);
  return db;
}
export function record(
  db,
  l,
  participant,
  n,
  at,
  result,
  reason = "",
  manual = false,
) {
  db.prepare(
    "INSERT INTO events(lecture,participant,n,at,result,reason,network,manual) VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    l?.id ?? null,
    participant,
    n,
    at,
    result,
    reason,
    l ? Number(l.network) : null,
    Number(manual),
  );
}
export function save(db, l) {
  db.prepare("INSERT OR REPLACE INTO lectures VALUES(?,?)").run(
    l.id,
    JSON.stringify(l),
  );
}
export function lecture(raw, now) {
  const demo = raw.mode === "Demo";
  if (
    !["Standard", "Demo"].includes(raw.mode) ||
    !["Automatic", "Manual"].includes(raw.control)
  )
    fail("Choose a lecture mode");
  const duration = number(raw.duration, 30, 28800, "lecture duration");
  const window = number(raw.window, 5, 600, "window duration");
  const interval = number(raw.interval, 1, window, "QR interval");
  const warning = number(raw.warning, 0, 1800, "warning time");
  const grace = number(raw.grace, 0, 3, "QR grace period");
  if (duration < window * 3 + warning)
    fail("Allow time for three windows and the warning");
  const start = now;
  const earliest = Math.max(duration * 250, (window + warning) * 1000);
  const latest = Math.min(duration * 750, (duration - 2 * window) * 1000);
  if (latest < earliest) fail("Allow time for three windows and the warning");
  const wait = Math.min(
    demo ? Math.round(duration * 25) : 120000,
    latest - earliest,
  );
  const target =
    now + randomInt(Math.ceil(earliest), Math.floor(latest - wait) + 1);
  const mid = target + wait;
  const automatic = raw.control === "Automatic";
  return {
    id: randomBytes(6).toString("hex"),
    key: randomBytes(24).toString("base64url"),
    screen: randomBytes(18).toString("base64url"),
    course: label(raw.course, "a course name"),
    ...(raw.stream == null
      ? {}
      : { stream: label(raw.stream, "a lecture stream") }),
    demo,
    automatic,
    rosterSize: students.length,
    midTarget: automatic ? target : null,
    slideRevision: 0,
    slide: 0,
    start,
    duration,
    window,
    interval,
    warning,
    grace,
    network: true,
    simulation: "pass",
    ended: null,
    checks: [start, mid, start + (duration - window) * 1000].map((t) => ({
      start: automatic ? t : null,
      cancelled: false,
      closed: null,
    })),
  };
}
export function ended(l, now) {
  return (
    Boolean(l.ended) || (l.automatic && now >= l.start + l.duration * 1000)
  );
}
export function state(l, c, now) {
  if (c.cancelled) return "Cancelled";
  if (ended(l, now) || c.closed !== null) return "Closed";
  if (c.start === null || now < c.start) return "Upcoming";
  return now < c.start + l.window * 1000 ? "Open" : "Closed";
}
function slideIndex(l, now) {
  const mid = l.checks[1];
  const advanced =
    l.midTarget != null &&
    !mid.cancelled &&
    !l.slideTriggered &&
    now >= mid.start + l.window * 1000 &&
    (l.ended == null || l.ended >= mid.start);
  return ((l.slide ?? 0) + Number(advanced)) % (l.deck?.count ?? 3);
}
export function turnSlide(l, data, now) {
  if (![1, -1].includes(data.direction)) fail("Unknown action");
  if (
    ended(l, now) ||
    data.revision !== (l.slideRevision ?? 0) ||
    l.checks.some((c) => state(l, c, now) === "Open")
  )
    return;
  const count = l.deck?.count ?? 3;
  l.slide = ((l.slide ?? 0) + data.direction + count) % count;
  l.slideRevision = (l.slideRevision ?? 0) + 1;
  const mid = l.checks[1];
  if (
    !mid.cancelled &&
    !l.slideTriggered &&
    l.midTarget != null &&
    now >= l.midTarget &&
    now < mid.start
  ) {
    mid.start = now;
    l.slideTriggered = true;
  }
}
export function info(l, now) {
  const { key, screen, checks, midTarget, slideTriggered, ...rest } = l;
  const target = midTarget ?? checks[1].start;
  const pending = state(l, checks[1], now) === "Upcoming";
  return {
    ...rest,
    slide: slideIndex(l, now),
    slideRevision: l.slideRevision ?? 0,
    midWarning: pending && target != null && now >= target - l.warning * 1000,
    midReady: pending && target != null && now >= target,
    ended: ended(l, now),
    checks: checks.map((c, i) => {
      const status = state(l, c, now);
      const hidden = i === 1 && (c.start === null || now < c.start);
      return {
        state: status,
        start: hidden ? null : c.start,
        end:
          hidden || c.start === null
            ? null
            : (c.closed ?? c.start + l.window * 1000),
      };
    }),
  };
}
export function rows(db, l, now, only) {
  const marks = only
    ? db
        .prepare("SELECT * FROM marks WHERE lecture=? AND student=?")
        .all(l.id, only)
    : db.prepare("SELECT * FROM marks WHERE lecture=?").all(l.id);
  const members = roster(l);
  const states = l.checks.map((c) => state(l, c, now));
  return (only ? members.filter((s) => s.id === only) : members).map((s) => {
    const cells = states.map((st, i) => {
      const m = marks.find((m) => m.student === s.id && m.n === i + 1);
      if (m && m.state !== "removed") return { state: m.state, at: m.at };
      return { state: st === "Closed" ? "missed" : st.toLowerCase(), at: null };
    });
    const flags = cells.map((c) => ["qr", "reserve"].includes(c.state));
    const pending = cells.some((c) => c.state === "review");
    return {
      ...s,
      cells,
      flags,
      score: pending ? null : score(flags),
      pending,
      status: pending
        ? "Pending review"
        : ended(l, now)
          ? "Final"
          : "Provisional",
    };
  });
}
export function manage(l, action, data, now) {
  if (ended(l, now)) fail("Lecture has ended");
  if (action === "finish") {
    l.ended = now;
    return;
  }
  if (action === "network") {
    if (
      typeof data.network !== "boolean" ||
      !["pass", "fail", "unavailable"].includes(data.simulation)
    )
      fail("Invalid network setting");
    Object.assign(l, { network: data.network, simulation: data.simulation });
    return;
  }
  const n = number(data.n, 1, 3, "check-in");
  const c = l.checks[n - 1];
  const current = state(l, c, now);
  if (action === "close" && current === "Open") {
    c.closed = now;
    return;
  }
  if (current !== "Upcoming") fail("Only upcoming checks can be changed");
  if (action === "cancel") {
    c.cancelled = true;
    return;
  }
  if (!["open", "reschedule"].includes(action)) fail("Unknown action");
  const start =
    action === "open"
      ? now
      : now + number(data.delay, 1, 28800, "delay") * 1000;
  const end = start + l.window * 1000;
  if (l.automatic && end > l.start + l.duration * 1000)
    fail("Window extends beyond the lecture");
  l.checks.forEach((other, i) => {
    if (other === c || other.cancelled) return;
    if (
      i < n - 1 &&
      (other.start === null ||
        (other.closed ?? other.start + l.window * 1000) > start)
    )
      fail("Finish or cancel earlier checks first");
    if (i > n - 1 && other.start !== null && end > other.start)
      fail("Window overlaps a later check");
  });
  if (n === 2 && l.midTarget != null)
    fail("Middle check follows the slide schedule");
  c.start = start;
}
function sign(l, payload) {
  return createHmac("sha256", l.key)
    .update(payload)
    .digest("base64url")
    .slice(0, 22);
}
export function token(l, n, now) {
  const slot = Math.floor((now - l.checks[n - 1].start) / (l.interval * 1000));
  const payload = [l.id, n, slot].join(".");
  return payload + "." + sign(l, payload);
}
export function attempt(db, l, user, code, now) {
  const parts = String(code).split(".");
  const n = Number(parts[1]);
  const slot = Number(parts[2]);
  let result;
  const payload = parts.slice(0, 3).join(".");
  if (
    !l ||
    parts.length !== 4 ||
    ![1, 2, 3].includes(n) ||
    !Number.isSafeInteger(slot) ||
    slot < 0 ||
    !/^[A-Za-z0-9_-]{22}$/.test(parts[3]) ||
    !timingSafeEqual(Buffer.from(parts[3]), Buffer.from(sign(l, payload)))
  )
    result = "Invalid QR code";
  else if (!students.some((s) => s.id === user))
    result = "Student sign-in required";
  else if (!roster(l).some((s) => s.id === user))
    result = "Outside lecture roster";
  else if (state(l, l.checks[n - 1], now) !== "Open")
    result = "Check-in window closed";
  else {
    const issued = l.checks[n - 1].start + slot * l.interval * 1000;
    const previous = db
      .prepare("SELECT state FROM marks WHERE lecture=? AND student=? AND n=?")
      .get(l.id, user, n);
    if (now < issued || now >= issued + (l.interval + l.grace) * 1000)
      result = "QR code expired";
    else if (previous && ["qr", "reserve"].includes(previous.state))
      result = "Already checked in";
    else if (l.network && l.simulation === "fail")
      result = "Network verification required";
    else {
      const review = l.network && l.simulation === "unavailable";
      db.prepare("INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?)").run(
        l.id,
        user,
        n,
        review ? "review" : "qr",
        now,
      );
      result = review ? "Technical issue — pending review" : "Recorded";
    }
  }
  record(
    db,
    l,
    user,
    [1, 2, 3].includes(n) ? n : null,
    now,
    result === "Recorded" ? "Recorded" : "Rejected",
    result === "Recorded" ? "" : result,
  );
  return { result, n, lecture: l?.id, at: now };
}
export function correct(db, l, data, now) {
  const reason = data.reason ?? "";
  if (typeof reason !== "string" || reason.length > 400)
    fail("Invalid correction");
  const n = number(data.n, 1, 3, "check-in");
  if (
    !roster(l).some((s) => s.id === data.student) ||
    !["reserve", "removed", "review"].includes(data.state)
  )
    fail("Invalid correction");
  const old = db
    .prepare("SELECT state FROM marks WHERE lecture=? AND student=? AND n=?")
    .get(l.id, data.student, n);
  db.prepare("INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?)").run(
    l.id,
    data.student,
    n,
    data.state,
    now,
  );
  record(
    db,
    l,
    data.student,
    n,
    now,
    (old?.state ?? "unmarked") + " → " + data.state,
    reason.trim(),
    true,
  );
}
