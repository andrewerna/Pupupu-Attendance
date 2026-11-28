import { readPresentation } from "./presentations.js";
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, readdirSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import QRCode from "qrcode";
import {
  database,
  lecture,
  students,
  roster,
  save,
  info,
  rows,
  ended,
  turnSlide,
  manage,
  record,
  token,
  attempt,
  correct,
  fail,
} from "./attendance.js";

const assets = new Map(
  Object.entries({
    "/style.css": "text/css",
    "/atrium.webp": "image/webp",
    "/locale.js": "text/javascript",
    "/deck.js": "text/javascript",
    "/app.js": "text/javascript",
    "/": "text/html",
  }).map(([path, type]) => [
    path,
    [
      type,
      readFileSync(
        new URL(
          "./public/" + (path === "/" ? "index.html" : path.slice(1)),
          import.meta.url,
        ),
      ),
    ],
  ]),
);
for (const file of ["pdf.mjs", "pdf.worker.mjs"]) {
  assets.set("/" + file, [
    "text/javascript",
    readFileSync(
      new URL("./node_modules/pdfjs-dist/build/" + file, import.meta.url),
    ),
  ]);
}
for (const [url, folder] of [
  ["fonts", "standard_fonts"],
  ["cmaps", "cmaps"],
]) {
  const dir = new URL(
    "./node_modules/pdfjs-dist/" + folder + "/",
    import.meta.url,
  );
  for (const file of readdirSync(dir).filter((f) =>
    /\.(bcmap|ttf|pfb)$/.test(f),
  )) {
    assets.set("/" + url + "/" + file, [
      "application/octet-stream",
      readFileSync(new URL(file, dir)),
    ]);
  }
}
const digest = (v) => createHash("sha256").update(v).digest("hex");
function csv(table) {
  return (
    "\uFEFF" +
    table
      .map((row) =>
        row
          .map((v) => {
            let value = String(v ?? "");
            if (/^\s*[=+@-]|^[\r\n\t]/.test(value)) value = "'" + value;
            return '"' + value.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
async function body(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    fail("JSON required", 415);
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8192) fail("Request too large", 413);
  }
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
  fail("Invalid JSON");
}
function lanAddress() {
  return Object.values(networkInterfaces())
    .flat()
    .find((ip) => ip.family === "IPv4" && !ip.internal)?.address;
}
export function application({
  db,
  clock = Date.now,
  baseUrl = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL,
  lecturerPassword = process.env.LECTURER_PASSWORD || "LecturerDemo24",
} = {}) {
  if (baseUrl && !/^https?:\/\/[^/?#@]+\/?$/.test(baseUrl))
    throw new Error("PUBLIC_BASE_URL must be an HTTP(S) origin");
  const all = () =>
    db
      .prepare("SELECT data FROM lectures ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(r.data))
      .sort((a, b) => b.start - a.start);
  const get = (id) => {
    const r = db.prepare("SELECT data FROM lectures WHERE id=?").get(id);
    return r && JSON.parse(r.data);
  };
  const events = (id) =>
    db.prepare("SELECT * FROM events WHERE lecture=? ORDER BY id DESC").all(id);
  const loginFailures = new Map();
  let qrCache = {};
  let preparingDeck = false;
  return http.createServer(async (req, res) => {
    const send = (data, status = 200, type = "application/json") => {
      res.writeHead(status, {
        "Content-Type": type + "; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy":
          "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      });
      res.end(type === "application/json" ? JSON.stringify(data) : data);
    };
    try {
      const url = new URL(req.url, "http://local"),
        path = url.pathname;
      if (
        req.method === "GET" &&
        (assets.has(path) || ["/student", "/screen", "/scan"].includes(path))
      ) {
        const [type, file] = assets.get(path) ?? assets.get("/");
        return send(file, 200, type);
      }
      const post = req.method === "POST";
      if (!post && req.method !== "GET") fail("Method not allowed", 405);
      const upload =
        post && path === "/api/lectures" && url.searchParams.has("file");
      const data = post && !upload ? await body(req) : {};
      const now = clock();
      const sid = digest(
        /(?:^|;\s*)sid=([a-zA-Z0-9_-]+)/.exec(req.headers.cookie || "")?.[1] ??
          "",
      );
      const user =
        db
          .prepare("SELECT user FROM sessions WHERE token=? AND expires>?")
          .get(sid, now)?.user ?? null;
      const secure = baseUrl?.startsWith("https:") || req.socket.encrypted;
      const cookie = (value, age) =>
        res.setHeader(
          "Set-Cookie",
          "sid=" +
            value +
            "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
            age +
            (secure ? "; Secure" : ""),
        );
      if (post && path === "/api/login") {
        const ip = req.socket.remoteAddress;
        const history = (loginFailures.get(ip) ?? []).filter(
          (t) => now - t < 60000,
        );
        if (history.length >= 40)
          fail("Too many attempts. Try again in a minute.", 429);
        if (
          !(data.user === "lecturer" && data.password === lecturerPassword) &&
          !(
            students.some((s) => s.id === data.user) &&
            data.password === "StudentDemo24"
          )
        ) {
          loginFailures.set(ip, [...history, now]);
          fail("Incorrect demo ID or password", 401);
        }
        const value = randomBytes(32).toString("base64url");
        db.prepare("DELETE FROM sessions WHERE expires<=? OR token=?").run(
          now,
          sid,
        );
        db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
          digest(value),
          data.user,
          now + 7 * 86400000,
        );
        cookie(value, 604800);
        return send({ user: data.user });
      }
      if (post && path === "/api/logout") {
        db.prepare("DELETE FROM sessions WHERE token=?").run(sid);
        cookie("", 0);
        return send({});
      }
      if (!post && path === "/api/me")
        return send({
          user,
          accountCount: students.length,
          demoLecturer: lecturerPassword === "LecturerDemo24",
        });
      if (post && path === "/api/scan") {
        const l = get(String(data.code).split(".")[0]);
        db.exec("BEGIN IMMEDIATE");
        try {
          const out = attempt(db, l, user, data.code, now);
          db.exec("COMMIT");
          return send(
            out,
            out.result === "Student sign-in required" ? 401 : 200,
          );
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      }
      if (!post && path === "/api/screen") {
        const l = get(url.searchParams.get("id"));
        if (!l || url.searchParams.get("key") !== l.screen)
          fail("Invalid presentation link", 404);
        const view = info(l, now);
        const index = view.checks.findIndex((c) => c.state === "Open");
        let qr = null;
        if (index >= 0) {
          let origin = baseUrl?.replace(/\/$/, "");
          if (!origin) {
            const address = new URL("http://" + req.headers.host);
            if (["localhost", "127.0.0.1", "[::1]"].includes(address.hostname))
              address.hostname = lanAddress() || address.hostname;
            origin = address.origin;
          }
          const link = origin + "/scan#" + token(l, index + 1, now);
          if (qrCache.link !== link)
            qrCache = {
              link,
              image: await QRCode.toDataURL(link, {
                margin: 4,
                width: 660,
                errorCorrectionLevel: "M",
              }),
            };
          qr = qrCache.image;
        }
        return send({
          lecture: view,
          now,
          qr,
          canNavigate: user === "lecturer",
        });
      }
      if (!post && path === "/api/deck") {
        const l = get(url.searchParams.get("id"));
        if (!l?.deck || url.searchParams.get("key") !== l.screen)
          fail("Lecture not found", 404);
        const file = db
          .prepare("SELECT pdf FROM decks WHERE lecture=?")
          .get(l.id);
        res.setHeader("Content-Disposition", "attachment");
        return send(file.pdf, 200, "application/pdf");
      }
      if (!user) fail("Sign in required", 401);
      const lecturer = user === "lecturer";
      if (!lecturer && (path !== "/api/state" || post))
        fail("Lecturer access required", 403);
      if (!post && path === "/api/state") {
        const lectures = all();
        const id = url.searchParams.get("id");
        const l = id ? get(id) : lectures[0];
        if (id && !l) fail("Lecture not found", 404);
        const member = lecturer || (l && roster(l).some((s) => s.id === user));
        const summary =
          member && l
            ? {
                id: l.id,
                course: l.course,
                midWarning: info(l, now).midWarning,
                start: l.start,
                demo: l.demo,
                ended: ended(l, now),
              }
            : null;
        const view = {
          user,
          now,
          lecture: lecturer && l ? info(l, now) : (summary ?? null),
          rows: l ? rows(db, l, now, lecturer ? null : user) : [],
        };
        if (lecturer)
          Object.assign(view, {
            lectures: lectures.map(({ id, course, start }) => ({
              id,
              course,
              start,
            })),
            screen: l?.screen,
            events: l ? events(l.id).slice(0, 80) : [],
            students: l ? roster(l) : students,
          });
        return send(view);
      }
      if (post && path === "/api/lectures") {
        if (all().some((l) => !ended(l, now)))
          fail("Finish the current lecture first", 409);
        let file,
          settings = data;
        if (upload) {
          try {
            settings = JSON.parse(url.searchParams.get("settings"));
          } catch {
            fail("Invalid JSON");
          }
          if (preparingDeck) fail("Deck preparation in progress", 409);
          if (!settings || typeof settings !== "object") fail("Invalid JSON");
          preparingDeck = true;
          try {
            file = await readPresentation(req, url.searchParams.get("file"));
          } finally {
            preparingDeck = false;
          }
          if (all().some((l) => !ended(l, clock())))
            fail("Finish the current lecture first", 409);
        }
        const l = lecture(settings, clock());
        db.exec("BEGIN IMMEDIATE");
        try {
          if (file) {
            l.deck = file.meta;
            db.prepare("INSERT INTO decks VALUES(?,?)").run(l.id, file.pdf);
          }
          save(db, l);
          record(db, l, null, null, l.start, "Lecture started");
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
        return send({ id: l.id }, 201);
      }
      const l = get(post ? data.id : url.searchParams.get("id"));
      if (!l) fail("Lecture not found", 404);
      if (post && path === "/api/slide") {
        turnSlide(l, data, now);
        save(db, l);
        return send({});
      }
      if (post && ["/api/manage", "/api/correct"].includes(path)) {
        db.exec("BEGIN IMMEDIATE");
        try {
          if (path === "/api/correct") correct(db, l, data, now);
          else {
            manage(l, data.action, data, now);
            save(db, l);
            const details =
              data.action === "network"
                ? (l.network ? "Enabled" : "Disabled") + " · " + l.simulation
                : data.action === "reschedule"
                  ? "Delay " + data.delay + " seconds"
                  : "";
            record(
              db,
              l,
              null,
              data.n ?? null,
              now,
              data.action,
              details,
              true,
            );
          }
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
        return send({});
      }
      if (!post && path === "/api/export") {
        const kind = url.searchParams.get("kind"),
          roster = rows(db, l, now);
        let table;
        if (kind === "events")
          table = [
            [
              "Lecture ID",
              "Participant ID",
              "Check-in",
              "Server time (UTC)",
              "Result",
              "Reason",
              "Network restriction",
              "Manual",
              "Event ID",
            ],
            ...events(l.id).map((e) => [
              l.id,
              e.participant,
              e.n,
              new Date(e.at).toISOString(),
              e.result,
              e.reason,
              e.network,
              e.manual,
              e.id,
            ]),
          ];
        if (kind === "attendance") {
          const en = url.searchParams.get("lang") === "en";
          const labels = en
            ? [
                "Lecture ID",
                "Student ID",
                "Student name",
                "Check-in 1",
                "Check-in 2",
                "Check-in 3",
                "Score",
                "Result",
              ]
            : [
                "ID лекции",
                "ID студента",
                "Имя студента",
                "Проверка 1",
                "Проверка 2",
                "Проверка 3",
                "Балл",
                "Результат",
              ];
          const marks = en
            ? {
                qr: "QR recorded",
                reserve: "Reserve mark",
                review: "Pending review",
                missed: "Missed",
                upcoming: "Upcoming",
                open: "Open",
                cancelled: "Cancelled",
              }
            : {
                qr: "По QR",
                reserve: "Резервная отметка",
                review: "На рассмотрении",
                missed: "Пропущено",
                upcoming: "Ожидается",
                open: "Открыта",
                cancelled: "Отменена",
              };
          table = [
            labels,
            ...roster.map((r) => [
              l.id,
              r.id,
              en ? r.name.replace(/^Участник /, "Participant ") : r.name,
              ...r.cells.map((c) => marks[c.state]),
              r.score?.toFixed(2),
              en
                ? r.status
                : r.pending
                  ? "На рассмотрении"
                  : r.status === "Final"
                    ? "Итоговый"
                    : "Предварительный",
            ]),
          ];
        }
        if (kind === "comparison")
          table = [
            [
              "Lecture ID",
              "Participant ID",
              "Single",
              "Dual",
              "Triple",
              "Status",
            ],
            ...roster.map((r) => [
              l.id,
              r.id,
              r.pending ? null : +r.flags[0],
              r.pending ? null : +(r.flags[0] && r.flags[2]),
              r.score,
              r.status,
            ]),
          ];
        if (!table) fail("Unknown export");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="' + kind + "-" + l.id + '.csv"',
        );
        return send(csv(table), 200, "text/csv");
      }
      fail("Not found", 404);
    } catch (e) {
      if (!e.status) console.error(e);
      send(
        { error: e.status ? e.message : "Technical issue. Please retry." },
        e.status || 500,
      );
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const path =
    process.env.DB_PATH ||
    fileURLToPath(new URL("./data/attendance.sqlite", import.meta.url));
  mkdirSync(dirname(path), { recursive: true });
  const port = Number(process.env.PORT || 3000);
  application({ db: database(path) }).listen(port, "0.0.0.0", () =>
    console.log(
      "Pupupu Attendance · http://" +
        (lanAddress() || "localhost") +
        ":" +
        port,
    ),
  );
}
