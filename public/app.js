const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
const clean = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const names = ["Start check-in", "Mid-lecture check-in", "End check-in"];
const icons = {
  arrow: "M5 12h14m-6-6 6 6-6 6",
  plus: "M12 5v14M5 12h14",
  screen: "M3 4h18v13H3zM12 17v4m-5 0h10",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  users:
    "M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0m3 8a4 4 0 0 1 5 4v2",
  check: "m4 12 5 5L20 6",
  layers: "m3 7 9-4 9 4-9 4zm0 5 9 4 9-4m-18 5 9 4 9-4",
  log: "M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  logout: "M9 4H4v16h5m-1-8h13m-5-5 5 5-5 5",
  expand: "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6",
  edit: "m4 16-1 5 5-1L20 8l-4-4z",
  wifi: "M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 4h.01",
};
const icon = (k) =>
  icons[k]
    ? '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="' +
      icons[k] +
      '"/></svg>'
    : "";
const btn = (action, title, s = "", ico = "", value = "") =>
  '<button type="button" class="btn ' +
  s +
  '" data-action="' +
  action +
  '" data-value="' +
  clean(value) +
  '">' +
  icon(ico) +
  clean(title) +
  "</button>";
const brand =
  '<span class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span>Pupupu Attendance</span>';
const art =
  '<div class="orbits" aria-hidden="true">' + "<i></i>".repeat(13) + "</div>";
const pill = (s, color = "") =>
  '<span class="pill ' + color + '"><b class="dot"></b>' + clean(s) + "</span>";
const time = (t) =>
  t == null
    ? "—"
    : new Date(t).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
const date = (t) =>
  new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const clock = (ms) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return (
    String(Math.floor(sec / 60)).padStart(2, "0") +
    ":" +
    String(sec % 60).padStart(2, "0")
  );
};
const pad = (n) => String(n).padStart(2, "0");
const appPath = location.pathname,
  screen = appPath === "/screen",
  scanning = appPath === "/scan";
const params = new URLSearchParams(location.search);
let user = null,
  demoLecturer = true,
  role = appPath === "/student" || scanning ? "Student" : "Lecturer",
  st = null,
  selected = "",
  tab = "register",
  scanResult = null,
  slide = 0,
  running = false,
  revision = 0;
let scanCode = scanning ? location.hash.slice(1) : "";
let pendingNotice,
  retryScan = false;
function notice(msg) {
  const el = document.querySelector("#notice");
  el.textContent = msg;
  clearTimeout(pendingNotice);
  pendingNotice = setTimeout(() => (el.textContent = ""), 4400);
}
async function api(path, data) {
  const response = await fetch("/api/" + path, {
    signal: AbortSignal.timeout(8000),
    ...(data === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }),
  });
  const out = await response.json();
  if (!response.ok && !(path === "scan" && out.result))
    throw Object.assign(new Error(out.error || "Request failed"), {
      status: response.status,
    });
  return out;
}
const top = (right = "") =>
  '<header class="top">' + brand + "<aside>" + right + "</aside></header>";
function login() {
  lastView = "";
  const isL = role === "Lecturer";
  app.innerHTML =
    top(pill("Demo workspace", "blue")) +
    `<main class="signin-wrap"><div class="signin"><section class="poster"><div><div class="eyebrow">Lecture attendance</div><h1>Attendance,<br> in three checks.</h1><p>One shared register for the start, middle and end of every lecture.</p></div>` +
    art +
    `<div class="timeline"><span>01 &nbsp; Start</span><span>02 &nbsp; Middle</span><span>03 &nbsp; End</span></div></section><section class="auth"><div class="eyebrow muted">Workspace access</div><h2>Sign in</h2><p class="muted">Choose your role to enter the attendance workspace.</p><div class="segment">` +
    ["Lecturer", "Student"]
      .map(
        (r) =>
          '<button data-action="role" data-value="' +
          r +
          '" aria-pressed="' +
          (role === r) +
          '" class="' +
          (role === r ? "selected" : "") +
          '">' +
          r +
          "</button>",
      )
      .join("") +
    `</div><form id="login"><label class="field">Demo account` +
    (isL
      ? '<input name="user" value="lecturer" readonly>'
      : '<select name="user">' +
        Array.from(
          { length: 20 },
          (_, i) => "<option>student" + pad(i + 1) + "</option>",
        ).join("") +
        "</select>") +
    `</label><label class="field">Password<input name="password" type="password" required autocomplete="current-password" value="` +
    (isL ? (demoLecturer ? "LecturerDemo24" : "") : "StudentDemo24") +
    `"></label><p class="error" role="alert"></p><button class="btn primary">Sign in as ` +
    role.toLowerCase() +
    " " +
    icon("arrow") +
    `</button></form><small>Use your demo account here. University credentials are never required.</small></section></div><footer class="foot spread"><span>Pupupu… &nbsp; / &nbsp; Hack the School</span><span>University attendance prototype</span></footer></main>`;
}
const header = () =>
  top(
    '<span class="avatar">' +
      (user === "lecturer" ? "LC" : "ST") +
      '</span><span class="identity">' +
      clean(user === "lecturer" ? "Lecturer" : user) +
      "</span>" +
      btn("logout", "Sign out", "small", "logout"),
  );
const field = (title, name, value, type = "text", extra = "") =>
  '<label class="field">' +
  title +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  clean(value) +
  '" ' +
  extra +
  " required></label>";
const select = (title, name, options, current) =>
  '<label class="field">' +
  title +
  '<select aria-label="' +
  clean(title) +
  '" name="' +
  name +
  '">' +
  options
    .map(
      ([v, t]) =>
        '<option value="' +
        clean(v) +
        '" ' +
        (String(v) === String(current) ? "selected" : "") +
        ">" +
        clean(t) +
        "</option>",
    )
    .join("") +
  "</select></label>";
function modal(title, content, submit, kind) {
  dialog.innerHTML =
    '<form id="' +
    kind +
    '"><h2>' +
    title +
    "</h2>" +
    content +
    '<p role="alert" class="error"></p><div class="actions">' +
    btn("dismiss", "Cancel") +
    '<button class="btn primary">' +
    submit +
    "</button></div></form>";
  dialog.showModal();
}
function newLecture() {
  modal(
    "Start a lecture",
    field(
      "Course name",
      "course",
      "Innovation Strategy",
      "text",
      'maxlength="100"',
    ) +
      field(
        "Lecture stream",
        "stream",
        "Business · Group A",
        "text",
        'maxlength="100"',
      ) +
      '<div class="grid2">' +
      select(
        "Scenario",
        "mode",
        [
          ["Standard", "Standard mode"],
          ["Demo", "Demo mode"],
        ],
        "Standard",
      ) +
      select(
        "Check-in control",
        "control",
        [
          ["Automatic", "Automatic"],
          ["Manual", "Manual"],
        ],
        "Automatic",
      ) +
      "</div>" +
      '<details><summary>Timing settings</summary><div class="grid2">' +
      [
        ["Duration (seconds)", "duration", 4800, 30, 28800],
        ["Window (seconds)", "window", 60, 5, 600],
        ["QR rotation (seconds)", "interval", 5, 1, 600],
        ["Warning (seconds)", "warning", 300, 0, 1800],
        ["QR grace (seconds)", "grace", 1, 0, 3],
      ]
        .map(([t, n, v, min, max]) =>
          field(t, n, v, "number", 'min="' + min + '" max="' + max + '"'),
        )
        .join("") +
      '</div></details><p class="muted foot">Starting creates a fresh register for all 20 demo accounts. Earlier lectures stay in the archive.</p>',
    "Start lecture",
    "create",
  );
}
const stateNames = {
  qr: "QR recorded",
  reserve: "Reserve mark",
  review: "Pending review",
  missed: "Missed",
  upcoming: "Upcoming",
  open: "Open",
  cancelled: "Cancelled",
};
function mark(c) {
  const good = ["qr", "reserve"].includes(c.state);
  return (
    '<span title="' +
    stateNames[c.state] +
    '" aria-label="' +
    stateNames[c.state] +
    '" class="mark ' +
    (good ? "good" : c.state === "review" ? "review" : "") +
    '">' +
    ({
      qr: "✓",
      reserve: "✓ R",
      missed: "×",
      open: "Open",
      upcoming: "…",
      review: "Review",
      cancelled: "—",
    }[c.state] ?? "—") +
    "</span>"
  );
}
const stat = (title, value, ico) =>
  '<div class="stat"><small>' +
  icon(ico) +
  title +
  "</small><strong>" +
  clean(value) +
  "</strong></div>";
function dashboard() {
  const { lecture: l, now, rows, lectures } = st;
  const open = l?.checks.findIndex((c) => c.state === "Open") ?? -1;
  const controls = l && !l.ended;
  const archive =
    lectures.length > 1
      ? '<label class="inline userbox"><small>Lecture</small><select aria-label="Select lecture" id="archive">' +
        lectures
          .map(
            (a) =>
              '<option value="' +
              a.id +
              '" ' +
              (a.id === l.id ? "selected" : "") +
              ">" +
              clean(a.course) +
              " · " +
              date(a.start) +
              " " +
              time(a.start) +
              "</option>",
          )
          .join("") +
        "</select></label>"
      : "";
  const title =
    '<div class="pagehead spread"><div><div class="eyebrow">Lecturer workspace</div><h1>Lecture overview</h1></div><div class="actions">' +
    archive +
    (!controls
      ? btn("create", "New lecture", "primary", "plus")
      : btn("finish", "Finish lecture")) +
    "</div></div>";
  const presentation = l
    ? '<a class="btn" target="_blank" rel="noopener" href="/screen?id=' +
      l.id +
      "&amp;key=" +
      st.screen +
      '">' +
      icon("screen") +
      "Presentation screen</a>"
    : btn("create", "Set up lecture", "", "arrow");
  const hero =
    '<section class="hero">' +
    art +
    '<div><div class="eyebrow">' +
    (l
      ? (l.demo ? "Demo mode" : "Standard mode") +
        " &nbsp; / &nbsp; " +
        (l.automatic ? "Automatic" : "Manual")
      : "Lecture workspace") +
    "</div><h2>" +
    clean(l?.course ?? "Ready for your first lecture?") +
    "</h2><p>" +
    clean(
      l
        ? l.stream +
            " · " +
            date(l.start) +
            " at " +
            time(l.start) +
            " · " +
            (l.duration % 60 === 0
              ? l.duration / 60 + " min"
              : l.duration + " sec")
        : "Start a lecture to open the three check-in windows and track your class.",
    ) +
    "</p></div>" +
    presentation +
    "</section>";
  const stats =
    '<section class="stats">' +
    stat("Total students", st.students.length, "users") +
    stat(
      "Checked in",
      rows.filter((r) => (open >= 0 ? r.flags[open] : r.flags.some(Boolean)))
        .length,
      "check",
    ) +
    stat(
      "Current check-in",
      open >= 0 ? pad(open + 1) + " / 03" : "— / 03",
      "layers",
    ) +
    stat(
      "Attendance status",
      l ? (l.ended ? "Finished" : "In progress") : "Standby",
      "clock",
    ) +
    "</section>";
  const checks =
    '<section class="panel"><div class="panelhead spread"><h2>Check-in schedule</h2>' +
    pill(l ? (l.automatic ? "Automatic" : "Manual") : "Not started") +
    '</div><div class="checks">' +
    names
      .map((name, i) => {
        const c = l?.checks[i],
          s = c?.state ?? "Upcoming";
        const tools =
          controls && ["Open", "Upcoming"].includes(s)
            ? btn("check", "Manage", "small", "", i + 1)
            : "";
        return (
          '<div class="check ' +
          (s === "Open" ? "active" : "") +
          '"><div class="spread"><span class="eyebrow">Check ' +
          pad(i + 1) +
          "</span>" +
          pill(s, s === "Open" ? "green" : "") +
          "</div><h3>" +
          name +
          "</h3><small>" +
          (s === "Open"
            ? clock(c.end - now) + " remaining"
            : c?.start != null
              ? time(c.start)
              : "Awaiting start") +
          '</small><div class="actions">' +
          tools +
          "</div></div>"
        );
      })
      .join("") +
    "</div>" +
    (l
      ? '<div class="network spread"><span>' +
        icon("wifi") +
        " &nbsp; Simulated HSE Wi-Fi · " +
        clean(
          l.network ? "Enabled / " + l.simulation : "Restriction disabled",
        ) +
        "</span>" +
        (controls ? btn("network", "Configure", "small") : "") +
        "</div>"
      : "") +
    "</section>";
  const register = l
    ? rows
    : st.students.map((s) => ({
        ...s,
        cells: Array(3).fill({ state: "upcoming" }),
        score: null,
        status: "Awaiting lecture",
      }));
  const exp = (kind) =>
    '<a class="btn small" download href="/api/export?kind=' +
    kind +
    "&amp;id=" +
    l.id +
    '">' +
    icon("download") +
    {
      attendance: "Register CSV",
      comparison: "Comparison CSV",
      events: "Events CSV",
    }[kind] +
    "</a>";
  const ledger =
    '<div class="panelhead spread"><h2>Attendance register</h2><div class="actions">' +
    (l ? exp("attendance") + exp("comparison") : "") +
    '</div></div><div class="scroll"><table><thead><tr>' +
    [
      "Student ID",
      "Student name",
      "Check-in 1",
      "Check-in 2",
      "Check-in 3",
      "Attendance score",
      "Status",
      "Actions",
    ]
      .map((t) => "<th>" + t + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    register
      .map(
        (r) =>
          "<tr><td>" +
          r.id +
          "</td><td>" +
          r.name +
          "</td>" +
          r.cells.map((c) => "<td>" + mark(c) + "</td>").join("") +
          "<td><b>" +
          (r.score?.toFixed(2) ?? "—") +
          "</b></td><td>" +
          pill(
            r.status,
            r.pending ? "amber" : r.status === "Final" ? "green" : "",
          ) +
          "</td><td>" +
          (l ? btn("correct", "Adjust", "small", "edit", r.id) : "—") +
          "</td></tr>",
      )
      .join("") +
    '</tbody></table></div><div class="legend">✓ Recorded &nbsp; · &nbsp; ✓ R Reserve mark &nbsp; · &nbsp; … Upcoming &nbsp; · &nbsp; × Missed</div>';
  const events =
    '<div class="panelhead spread"><h2>Event history</h2>' +
    (l ? exp("events") : "") +
    "</div>" +
    (st.events.length
      ? '<div class="scroll"><table><thead><tr><th>Server time</th><th>Participant</th><th>Check</th><th>Event</th><th>Reason</th></tr></thead><tbody>' +
        st.events
          .map(
            (e) =>
              "<tr><td>" +
              time(e.at) +
              "</td><td>" +
              clean(e.participant || "—") +
              "</td><td>" +
              (e.n ?? "—") +
              "</td><td>" +
              clean(e.result) +
              "</td><td>" +
              clean(e.reason || "—") +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table></div>"
      : '<p class="empty">No events recorded.</p>');
  app.innerHTML =
    header() +
    '<main class="wrap">' +
    title +
    hero +
    stats +
    checks +
    '<section class="panel"><div class="tabs">' +
    ["register", "events"]
      .map((t) =>
        btn(
          "tab",
          t === "register" ? "Attendance" : "Events",
          t === tab ? "selected" : "",
          "",
          t,
        ),
      )
      .join("") +
    "</div>" +
    (tab === "register" ? ledger : events) +
    "</section></main>";
}
function student() {
  const { lecture: l, rows } = st,
    r = rows[0],
    success = scanResult?.result === "Recorded";
  const result = scanResult
    ? '<div role="status" class="result ' +
      (success ? "good" : "") +
      '"><b>' +
      clean(
        success
          ? "Check-in " + scanResult.n + " of 3 recorded successfully."
          : scanResult.result,
      ) +
      "</b>" +
      (success ? "<p>Recorded at " + time(scanResult.at) + "</p>" : "") +
      (retryScan ? btn("retry", "Retry check-in", "small") : "") +
      "</div>"
    : "";
  app.innerHTML =
    header() +
    '<main class="center"><div class="pagehead"><div class="eyebrow">Student workspace · ' +
    clean(user) +
    "</div><h1>My attendance</h1></div>" +
    result +
    (l
      ? '<section class="hero">' +
        art +
        '<div><div class="eyebrow">' +
        (l.demo ? "Demo mode" : "Standard mode") +
        "</div><h2>" +
        clean(l.course) +
        "</h2><p>" +
        clean(l.stream) +
        " · " +
        date(l.start) +
        '</p></div></section><section class="panel pad"><div class="spread"><h2>My check-ins</h2>' +
        pill(r.status, r.pending ? "amber" : "blue") +
        '</div><div class="studentcells">' +
        r.cells
          .map(
            (c, i) =>
              "<div><small>Check " +
              pad(i + 1) +
              "</small><strong>" +
              stateNames[c.state] +
              "</strong>" +
              (c.at ? "<small>" + time(c.at) + "</small>" : "") +
              "</div>",
          )
          .join("") +
        "</div><small>" +
        r.status +
        ' attendance score</small><div class="score">' +
        (r.score?.toFixed(2) ?? "Under review") +
        '</div><p class="muted">' +
        (r.pending
          ? "Your lecturer can resolve the flagged check-in."
          : l.ended
            ? "All checks are closed."
            : "Scan the presentation QR with your phone camera when a window opens.") +
        "</p></section>"
      : '<section class="panel pad"><h2>Waiting for a lecture</h2><p class="muted">Your check-ins will appear here when the lecturer starts a session.</p></section>') +
    "</main>";
}
const slides = [
  [
    "Innovation strategy",
    "How do we know an idea works?",
    "Test a critical assumption with a small, observable experiment.",
  ],
  [
    "Experiment design",
    "Choose a signal.",
    "Define the behavior you expect to observe before collecting the first data point.",
  ],
  [
    "Learning from evidence",
    "Compare the outcomes.",
    "Use the same observations to compare approaches and identify the next experiment.",
  ],
];
function projector() {
  const { lecture: l, now, qr } = st,
    i = l.checks.findIndex((c) => c.state === "Open");
  const mid = l.checks[1];
  const warn =
    mid.state === "Upcoming" &&
    mid.start !== null &&
    mid.start - now <= l.warning * 1000;
  const text = slides[slide];
  app.innerHTML =
    '<main class="project">' +
    top(
      pill(l.demo ? "Demo mode" : "Presentation", "blue") +
        btn("fullscreen", "Full screen", "small", "expand"),
    ) +
    (warn
      ? '<p class="warning">' +
        (l.warning === 300
          ? "Attendance check-in starts in 5 minutes."
          : "Attendance check-in starts in " +
            Math.ceil((mid.start - now) / 1000) +
            " seconds.") +
        "</p>"
      : "") +
    '<section class="slide">' +
    art +
    '<div class="eyebrow">Demo slide &nbsp; / &nbsp; ' +
    text[0] +
    "</div><h1>" +
    text[1] +
    "</h1><p>" +
    text[2] +
    "</p>" +
    (qr
      ? '<div class="qrpanel"><img src="' +
        qr +
        '" alt="Scan to record attendance"><div>' +
        pill("Window open", "green") +
        "<h2>Check-in " +
        (i + 1) +
        ' of 3</h2><p>Scan with your phone camera.</p><div class="clock">' +
        clock(l.checks[i].end - now) +
        "</div><small>Time remaining · Code rotates every " +
        l.interval +
        "s</small></div></div>"
      : "") +
    '</section><footer class="slidefoot spread"><strong>' +
    clean(l.course) +
    '</strong><div class="inline">' +
    (l.ended ? pill("Lecture finished") : "") +
    btn("prev", "Previous", "small") +
    "<small>" +
    pad(slide + 1) +
    " / 03</small>" +
    btn("next", "Next", "small") +
    "</div></footer></main>";
}
function render() {
  const active = document.activeElement;
  const focus =
    active?.closest("#app") && active.matches("button,select,a")
      ? [
          active.dataset.action,
          active.dataset.value,
          active.id,
          active.getAttribute("href"),
        ]
      : null;
  const scroll = app.querySelector(".scroll")?.scrollLeft;
  if (screen) projector();
  else if (user === "lecturer") dashboard();
  else student();
  if (scroll && app.querySelector(".scroll"))
    app.querySelector(".scroll").scrollLeft = scroll;
  if (focus)
    Array.from(app.querySelectorAll("button,select,a"))
      .find(
        (el) =>
          el.dataset.action === focus[0] &&
          el.dataset.value === focus[1] &&
          el.id === focus[2] &&
          el.getAttribute("href") === focus[3],
      )
      ?.focus({ preventScroll: true });
}
let lastView = "";
async function refresh() {
  if (!screen && !user) return;
  const epoch = revision;
  const next = await api(
    screen ? "screen?" + params : "state" + (selected ? "?id=" + selected : ""),
  );
  if (epoch !== revision) return;
  st = next;
  if (!screen) {
    if (user !== next.user) {
      user = next.user;
      scanResult = null;
    }
    const { now, ...view } = next;
    const signature = JSON.stringify([view, user, scanResult, retryScan]);
    if (signature === lastView && app.querySelector("main")) {
      const timer = app.querySelector(".check.active small");
      const open = next.lecture?.checks?.find((c) => c.state === "Open");
      if (timer && open)
        timer.textContent = clock(open.end - now) + " remaining";
      return;
    }
    lastView = signature;
  }
  render();
}
async function scan() {
  retryScan = false;
  try {
    scanResult = await api("scan", { code: scanCode });
    if (scanResult.lecture) selected = scanResult.lecture;
    if (scanResult.result === "Student sign-in required") {
      user = null;
      login();
      return;
    }
    history.replaceState(null, "", "/student");
    scanCode = "";
  } catch {
    scanResult = {
      result:
        "Connection lost. Reconnect and retry, or ask your lecturer for a reserve mark.",
    };
    retryScan = true;
  }
}
function problem(err) {
  if (err.status === 401 && !screen) {
    user = null;
    login();
    return;
  }
  const message = err.status
    ? err.message
    : "Connection interrupted. Reconnecting…";
  if (screen || !st) {
    app.innerHTML =
      top() +
      '<main class="center"><div class="result">' +
      clean(message) +
      "</div></main>";
  } else notice(message);
}
async function start() {
  try {
    if (!screen) {
      const me = await api("me");
      user = me.user;
      demoLecturer = me.demoLecturer;
      if (scanCode && (!user || user === "lecturer"))
        await api("scan", { code: scanCode });
      if (!user) {
        login();
        return;
      }
      if (scanCode && user === "lecturer") {
        app.innerHTML =
          header() +
          '<main class="center"><h2>Student sign-in required</h2><p>Sign out and choose a student account to record attendance.</p></main>';
        return;
      }
      if (scanCode) await scan();
    }
    await refresh();
  } catch (e) {
    problem(e);
  }
}
async function poll() {
  if (
    (screen || user) &&
    !running &&
    !dialog.open &&
    !document.querySelector("#archive:focus") &&
    !(user === "lecturer" && scanCode)
  ) {
    running = true;
    try {
      await refresh();
    } catch (e) {
      problem(e);
    } finally {
      running = false;
    }
  } else if (!screen && !user && !document.querySelector("#login") && !running)
    await start();
  setTimeout(poll, screen ? 500 : 1400);
}
document.addEventListener("change", (e) => {
  if (e.target.id === "archive") {
    selected = e.target.value;
    revision++;
    refresh().catch(problem);
  }
  if (e.target.name === "mode" && e.target.form?.id === "create") {
    const f = e.target.form.elements,
      demo = e.target.value === "Demo";
    f.duration.value = demo ? 90 : 4800;
    f.window.value = demo ? 15 : 60;
    f.warning.value = demo ? 5 : 300;
    f.interval.value = 5;
  }
});
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const a = el.dataset.action,
    v = el.dataset.value,
    l = st?.lecture;
  try {
    if (a === "role") {
      role = v;
      login();
    }
    if (a === "logout") {
      await api("logout", {});
      user = null;
      st = null;
      selected = "";
      revision++;
      scanResult = null;
      login();
    }
    if (a === "dismiss") dialog.close();
    if (a === "tab") {
      tab = v;
      dashboard();
    }
    if (a === "create") newLecture();
    if (a === "finish")
      modal(
        "Finish this lecture?",
        '<p class="foot">This closes all windows and finalizes the register. You can still correct individual marks.</p>',
        "Finish lecture",
        "finish",
      );
    if (a === "network")
      modal(
        "Network simulation",
        select(
          "Restriction for this lecture",
          "network",
          [
            ["on", "Enabled"],
            ["off", "Disabled"],
          ],
          l.network ? "on" : "off",
        ) +
          select(
            "Simulated verification",
            "simulation",
            [
              ["pass", "Pass"],
              ["fail", "Fail"],
              ["unavailable", "Unavailable · pending review"],
            ],
            l.simulation,
          ) +
          "<small>Simulates HSE Wi-Fi for all participants. Changes are logged.</small>",
        "Save settings",
        "network",
      );
    if (a === "check") {
      const open = l.checks[Number(v) - 1].state === "Open";
      modal(
        names[Number(v) - 1],
        '<input type="hidden" name="n" value="' +
          Number(v) +
          '">' +
          select(
            "Action",
            "action",
            open
              ? [["close", "Close window now"]]
              : [
                  ["open", "Open window now"],
                  ["reschedule", "Reschedule"],
                  ["cancel", "Cancel check-in"],
                ],
          ) +
          '<div id="delay" hidden>' +
          field(
            "Start in (seconds)",
            "delay",
            30,
            "number",
            'min="1" max="28800"',
          ) +
          "</div>",
        "Apply",
        "check",
      );
    }
    if (a === "correct")
      modal(
        "Adjust attendance",
        '<p class="foot">' +
          clean(v) +
          '</p><input type="hidden" name="student" value="' +
          clean(v) +
          '">' +
          select(
            "Check-in",
            "n",
            names.map((t, i) => [i + 1, t]),
          ) +
          select("Correction", "state", [
            ["reserve", "Record a reserve mark"],
            ["review", "Flag technical issue · pending review"],
            ["removed", "Remove mark"],
          ]) +
          '<label class="field">Reason<textarea name="reason" maxlength="400" required rows="3"></textarea></label>',
        "Save correction",
        "correct",
      );
    if (a === "prev" || a === "next") {
      slide = (slide + (a === "next" ? 1 : 2)) % 3;
      projector();
    }
    if (a === "fullscreen") {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    }
    if (a === "retry" && scanCode) {
      await scan();
      await refresh();
    }
  } catch (err) {
    notice(err.message);
  }
});
document.addEventListener("change", (e) => {
  if (e.target.form?.id === "check" && e.target.name === "action")
    document.querySelector("#delay").hidden = e.target.value !== "reschedule";
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const d = Object.fromEntries(new FormData(form)),
    id = st?.lecture?.id;
  const submit = form.querySelector('button:not([type="button"])');
  submit.disabled = true;
  try {
    revision++;
    if (form.id === "login") {
      const me = await api("login", d);
      user = me.user;
      await start();
      return;
    }
    if (form.id === "create") {
      for (const k of ["duration", "window", "interval", "warning", "grace"])
        d[k] = Number(d[k]);
      const created = await api("lectures", d);
      selected = created.id;
      tab = "register";
    } else if (form.id === "correct")
      await api("correct", { ...d, id, n: Number(d.n) });
    else {
      const change =
        form.id === "check"
          ? { ...d, n: Number(d.n), delay: Number(d.delay) }
          : form.id === "network"
            ? {
                action: "network",
                network: d.network === "on",
                simulation: d.simulation,
              }
            : { action: "finish" };
      await api("manage", { id, ...change });
    }
    dialog.close();
    await refresh();
  } catch (err) {
    form.querySelector(".error").textContent = err.message;
  } finally {
    submit.disabled = false;
  }
});
await start();
setTimeout(poll, 700);
