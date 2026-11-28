import {
  t,
  language,
  setLanguage,
  localizeStatus,
  errorText,
} from "./locale.js";
import { showPage } from "./deck.js";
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
const checkNames = () => [
  t("В начале лекции"),
  t("В середине лекции"),
  t("В конце лекции"),
];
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
  '<span class="brand"><span class="logo" aria-hidden="true"><i></i><i></i><i></i></span><strong>Pupupu</strong><span class="product-name">Attendance</span></span>';
function eventText(value) {
  const delay = /^Delay (\d+) seconds$/.exec(value);
  return delay
    ? t("Перенос на") + " " + delay[1] + (" " + t("с"))
    : value
        .split(" → ")
        .map((part) => part.split(" · ").map(localizeStatus).join(" · "))
        .join(" → ");
}
const courses = [
  "Стратегический менеджмент",
  "Technological Entrepreneurship",
  "Дискретная математика",
];
function duration(seconds) {
  return seconds % 60
    ? Math.floor(seconds / 60) +
        (" " + t("мин") + " ") +
        (seconds % 60) +
        (" " + t("с"))
    : Math.floor(seconds / 3600) +
        ":" +
        String(Math.floor(seconds / 60) % 60).padStart(2, "0");
}
const pill = (s, color = "") =>
  '<span class="pill ' + color + '"><b class="dot"></b>' + clean(s) + "</span>";
const time = (t) =>
  t == null
    ? "—"
    : new Date(t).toLocaleTimeString(language() === "en" ? "en-GB" : "ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
const date = (t) =>
  new Date(t).toLocaleDateString(language() === "en" ? "en-GB" : "ru-RU", {
    day: "numeric",
    month: "short",
  });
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
  showAll = false,
  search = "",
  accountCount = 0,
  logOpen = false,
  scanResult = null,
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
    throw Object.assign(new Error(out.error), {
      status: response.status,
    });
  return out;
}
const languageButtons = () =>
  '<div class="language" role="group" aria-label="' +
  t("Язык") +
  '">' +
  ["ru", "en"]
    .map(
      (code) =>
        '<button type="button" data-action="language" data-value="' +
        code +
        '" aria-pressed="' +
        (code === language()) +
        '">' +
        code.toUpperCase() +
        "</button>",
    )
    .join("") +
  "</div>";
const top = (right = "", navigation = "") =>
  '<header class="top">' +
  brand +
  navigation +
  "<aside>" +
  languageButtons() +
  right +
  "</aside></header>";
function login() {
  lastView = "";
  const isL = role === "Lecturer";
  app.innerHTML =
    '<main class="signin-wrap"><section class="auth">' +
    brand +
    languageButtons() +
    ("<h1>" +
      t("Вход в личный кабинет") +
      '</h1><div class="segment" role="group" aria-label="' +
      t("Роль пользователя") +
      '">') +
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
          (r === "Lecturer" ? t("Преподаватель") : t("Студент")) +
          "</button>",
      )
      .join("") +
    ('</div><form id="login"><label class="field">' + t("Тестовый аккаунт")) +
    (isL
      ? '<input name="user" value="lecturer" readonly>'
      : '<select name="user">' +
        Array.from(
          { length: accountCount },
          (_, i) => "<option>student" + pad(i + 1) + "</option>",
        ).join("") +
        "</select>") +
    ('</label><label class="field">' +
      t("Пароль") +
      '<input name="password" type="password" required autocomplete="current-password" value="') +
    (isL ? (demoLecturer ? "LecturerDemo24" : "") : "StudentDemo24") +
    ('"></label><p class="error" role="alert"></p><button class="btn primary">' +
      t("Войти") +
      " ") +
    icon("arrow") +
    ("</button></form><small>" +
      t(
        "Демонстрационные аккаунты. Вход через университетскую систему ВШЭ пока не подключен.",
      ) +
      "</small></section></main>");
}
const header = () =>
  top(
    '<span class="avatar">' +
      (user === "lecturer" ? t("ПР") : t("СТ")) +
      '</span><span class="identity">' +
      clean(user === "lecturer" ? t("Преподаватель") : user) +
      "</span>" +
      btn("logout", t("Выйти"), "small", "logout"),
    user === "lecturer" && st
      ? '<nav aria-label="' +
          t("Разделы кабинета") +
          '"><a href="#overview">' +
          t("Лекция") +
          '</a><a href="#schedule">' +
          t("Проверки") +
          '</a><a href="#register">' +
          t("Журнал") +
          "</a></nav>"
      : "",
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
    btn("dismiss", t("Отмена")) +
    '<button class="btn primary">' +
    submit +
    "</button></div></form>";
  dialog.showModal();
}
function newLecture() {
  modal(
    t("Начать лекцию"),
    select(
      t("Дисциплина"),
      "course",
      courses.map((c) => [c, c]),
    ) +
      ('<label class="field">' +
        t("Презентация (PDF или PPTX)") +
        '<span class="file-picker"><span class="btn">' +
        t("Выбрать файл") +
        '</span> <span id="file-name">' +
        t("Файл не выбран") +
        '</span><input type="file" name="deck" accept=".pdf,.pptx" aria-label="' +
        t("Презентация") +
        '"></span></label><small>' +
        t("До 12 МБ и 150 страниц. Без файла используются учебные слайды.") +
        "</small>") +
      ('<p class="foot">' +
        t("Продолжительность лекции:") +
        ' <strong id="duration-label">1:20</strong></p><details><summary>' +
        t("Служебные настройки") +
        '</summary><label class="field"><span><input type="checkbox" name="demo"> ' +
        t("Ускоренная демонстрация (90 секунд)") +
        "</span></label></details>"),
    t("Начать лекцию"),
    "create",
  );
}
const stateNames = () => ({
  qr: t("Отметка по QR"),
  reserve: t("Резервная отметка"),
  review: t("На рассмотрении"),
  missed: t("Пропущено"),
  upcoming: t("Предстоит"),
  open: t("Открыта"),
  cancelled: t("Отменена"),
});
function mark(c) {
  const good = ["qr", "reserve"].includes(c.state);
  return (
    '<span title="' +
    stateNames()[c.state] +
    '" aria-label="' +
    stateNames()[c.state] +
    '" class="mark ' +
    (good ? "good" : c.state === "review" ? "review" : "") +
    '">' +
    ({
      qr: "✓",
      reserve: t("✓ Р"),
      missed: "×",
      open: t("Открыта"),
      upcoming: "…",
      review: t("На проверке"),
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
document.addEventListener(
  "toggle",
  (e) => {
    if (e.target.id === "technical" && e.target.isConnected)
      logOpen = e.target.open;
  },
  true,
);
function dashboard() {
  const { lecture: l, now, rows, lectures } = st;
  const open = l?.checks.findIndex((c) => c.state === "Open") ?? -1;
  const controls = l && !l.ended;
  const archive =
    lectures.length > 1
      ? '<label class="inline userbox"><small>' +
        t("Лекция") +
        '</small><select aria-label="' +
        t("Выбрать лекцию") +
        '" id="archive">' +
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
    '<div class="pagehead spread"><div><div class="eyebrow">' +
    t("Кабинет преподавателя") +
    "</div><h1>" +
    t("Учет посещаемости") +
    '</h1></div><div class="actions">' +
    archive +
    (!controls
      ? btn("create", t("Новая лекция"), "primary", "plus")
      : btn("finish", t("Завершить лекцию"))) +
    "</div></div>";
  const presentation = l
    ? '<a class="btn" target="_blank" rel="noopener" href="/screen?id=' +
      l.id +
      "&amp;key=" +
      st.screen +
      '">' +
      icon("screen") +
      (t("Экран проектора") + "</a>")
    : "";
  const hero =
    '<section class="hero">' +
    '<div><div class="eyebrow">' +
    (l?.demo ? t("Демонстрационная лекция") : t("Лекция")) +
    "</div><h2>" +
    clean(l?.course ?? t("Лекция не начата")) +
    "</h2><p>" +
    clean(
      l
        ? date(l.start) +
            (" " + t("в") + " ") +
            time(l.start) +
            " · " +
            duration(l.duration)
        : t("Начните лекцию, чтобы открыть регистрацию."),
    ) +
    "</p></div>" +
    presentation +
    "</section>";
  const stats =
    '<section class="stats">' +
    stat(t("Всего студентов"), st.students.length, "users") +
    stat(
      t("Отметились"),
      rows.filter((r) => (open >= 0 ? r.flags[open] : r.flags.some(Boolean)))
        .length,
      "check",
    ) +
    stat(
      t("Текущая проверка"),
      open >= 0 ? pad(open + 1) + " / 03" : "— / 03",
      "layers",
    ) +
    stat(
      t("Статус лекции"),
      l ? (l.ended ? t("Завершена") : t("Идет лекция")) : t("Ожидание"),
      "clock",
    ) +
    "</section>";
  const checks =
    '<section id="schedule" class="panel"><div class="panelhead spread"><h2>' +
    t("Расписание проверок") +
    "</h2>" +
    '</div><div class="checks">' +
    checkNames()
      .map((name, i) => {
        const c = l?.checks[i],
          s = c?.state ?? "Upcoming";
        const tools =
          controls && (s === "Open" || (!l.automatic && s === "Upcoming"))
            ? btn("check", t("Управление"), "small", "", i + 1)
            : "";
        return (
          '<div class="check ' +
          (s === "Open" ? "active" : "") +
          ('"><div class="spread"><span class="eyebrow">' +
            t("Проверка") +
            " ") +
          pad(i + 1) +
          "</span>" +
          pill(localizeStatus(s), s === "Open" ? "green" : "") +
          "</div><h3>" +
          name +
          "</h3><small>" +
          (s === "Open"
            ? clock(c.end - now) + (" " + t("осталось"))
            : c?.start != null
              ? time(c.start)
              : i === 1 && l?.midReady
                ? t("При следующем перелистывании")
                : i === 1 && l?.midWarning
                  ? t("Скоро начнется проверка")
                  : t("Ожидается")) +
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
        (" &nbsp; " + t("Wi-Fi ВШЭ (демо) ·") + " ") +
        clean(l.network ? t("Включено") : t("Отключено")) +
        "</span>" +
        (controls ? btn("network", t("Настроить"), "small") : "") +
        "</div>"
      : "") +
    "</section>";
  const register = l
    ? rows
    : st.students.map((s) => ({
        ...s,
        cells: Array(3).fill({ state: "upcoming" }),
        score: null,
        status: t("Ожидание лекции"),
      }));
  const displayName = (r) =>
    r.name.replace(/^(?:Participant|Участник) /, t("Участник") + " ");
  const filtered = register.filter(
    (r) =>
      (showAll || search.trim() || r.cells.some((c) => c.at != null)) &&
      (r.id + " " + displayName(r))
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const exp = (kind) =>
    '<a class="btn small" download href="/api/export?kind=' +
    kind +
    "&amp;lang=" +
    language() +
    "&amp;id=" +
    l.id +
    '">' +
    icon("download") +
    {
      attendance: t("Скачать журнал посещаемости"),
      comparison: t("Сравнение CSV"),
      events: t("События CSV"),
    }[kind] +
    "</a>";
  const ledger =
    '<div class="panelhead spread"><h2>' +
    t("Журнал посещаемости") +
    '</h2><div class="actions">' +
    btn(
      "filter",
      showAll ? t("Показать только активных") : t("Показать всех"),
      "small",
    ) +
    (l ? exp("attendance") : "") +
    ('</div></div><div class="roster-tools"><input id="roster-search" aria-label="' +
      t("Поиск по имени или ID") +
      '" placeholder="' +
      t("Поиск по имени или ID") +
      '" value="') +
    clean(search) +
    '"><small>' +
    (l?.ended ? t("Итоговые баллы") : t("Предварительные баллы")) +
    '</small></div><div class="scroll roster-table"><table><thead><tr>' +
    [
      t("ID студента"),
      t("Имя студента"),
      t("Проверка 1"),
      t("Проверка 2"),
      t("Проверка 3"),
      t("Балл"),
      t("Действия"),
    ]
      .map((t) => "<th>" + t + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    filtered
      .map(
        (r) =>
          "<tr><td>" +
          r.id +
          "</td><td>" +
          clean(displayName(r)) +
          "</td>" +
          r.cells.map((c) => "<td>" + mark(c) + "</td>").join("") +
          "<td><b>" +
          (r.score?.toFixed(2) ?? "—") +
          "</b> " +
          (r.pending ? pill(t("На рассмотрении"), "amber") : "") +
          "</td><td>" +
          (l ? btn("correct", t("Исправить"), "small", "edit", r.id) : "—") +
          "</td></tr>",
      )
      .join("") +
    (!filtered.length
      ? '<tr><td colspan="7">' + t("Участники не найдены.") + "</td></tr>"
      : "") +
    ('</tbody></table></div><div class="legend">' +
      t("✓ По QR") +
      " &nbsp; · &nbsp; " +
      t("✓ Р Резервная отметка") +
      " &nbsp; · &nbsp; " +
      t("… Предстоит") +
      " &nbsp; · &nbsp; " +
      t("× Пропущено") +
      "</div>");
  const events =
    '<div class="panelhead spread"><h2>' +
    t("История событий") +
    "</h2>" +
    (l ? exp("events") + exp("comparison") : "") +
    "</div>" +
    (st.events.length
      ? '<div class="scroll"><table><thead><tr><th>' +
        t("Время сервера") +
        "</th><th>" +
        t("Участник") +
        "</th><th>" +
        t("Проверка") +
        "</th><th>" +
        t("Событие") +
        "</th><th>" +
        t("Причина") +
        "</th></tr></thead><tbody>" +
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
              clean(eventText(e.result)) +
              "</td><td>" +
              clean(
                e.manual && e.participant
                  ? e.reason
                  : eventText(e.reason || "—"),
              ) +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table></div>"
      : '<p class="empty">' + t("Событий пока нет.") + "</p>");
  app.innerHTML =
    header() +
    '<main class="wrap" id="overview">' +
    title +
    '<div class="lecture-workspace">' +
    hero +
    stats +
    checks +
    '</div><section id="register" class="panel">' +
    ledger +
    '</section><details class="panel" id="technical" ' +
    (logOpen ? "open" : "") +
    ('><summary class="pad">' + t("Технический журнал") + "</summary>") +
    events +
    "</details></main>";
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
          ? t("Проверка") +
              " " +
              scanResult.n +
              (" " + t("из 3: отметка сохранена."))
          : localizeStatus(scanResult.result),
      ) +
      "</b>" +
      (success
        ? "<p>" + t("Время отметки:") + " " + time(scanResult.at) + "</p>"
        : "") +
      (retryScan ? btn("retry", t("Повторить регистрацию"), "small") : "") +
      "</div>"
    : "";
  app.innerHTML =
    header() +
    ('<main class="center"><div class="pagehead"><div class="eyebrow">' +
      t("Кабинет студента ·") +
      " ") +
    clean(user) +
    ("</div><h1>" + t("Моя посещаемость") + "</h1></div>") +
    result +
    (l?.midWarning
      ? '<p class="warning">' +
        t("Скоро промежуточная проверка. Приготовьте телефон.") +
        "</p>"
      : "") +
    (l
      ? '<section class="hero">' +
        '<div><div class="eyebrow">' +
        t("Лекция") +
        "</div><h2>" +
        clean(l.course) +
        "</h2><p>" +
        date(l.start) +
        ('</p></div></section><section class="panel pad"><div class="spread"><h2>' +
          t("Мои отметки") +
          "</h2>") +
        pill(localizeStatus(r.status), r.pending ? "amber" : "blue") +
        '</div><div class="studentcells">' +
        r.cells
          .map(
            (c, i) =>
              "<div><small>" +
              t("Проверка") +
              " " +
              pad(i + 1) +
              "</small><strong>" +
              stateNames()[c.state] +
              "</strong>" +
              (c.at ? "<small>" + time(c.at) + "</small>" : "") +
              "</div>",
          )
          .join("") +
        "</div><small>" +
        (r.pending
          ? t("Статус оценки")
          : r.status === "Final"
            ? t("Итоговый балл")
            : t("Предварительный балл")) +
        '</small><div class="score">' +
        (r.score?.toFixed(2) ?? t("На рассмотрении")) +
        '</div><p class="muted">' +
        (r.pending
          ? t("Преподаватель проверит отметку.")
          : l.ended
            ? t("Все проверки завершены.")
            : t(
                "Когда откроется регистрация, отсканируйте QR-код камерой телефона.",
              )) +
        "</p></section>"
      : '<section class="panel pad"><h2>' +
        t("Ожидание лекции") +
        '</h2><p class="muted">' +
        t("Здесь появятся отметки после начала лекции.") +
        "</p></section>") +
    "</main>";
}
function projector() {
  const { lecture: l, now, qr } = st,
    i = l.checks.findIndex((c) => c.state === "Open");
  const slides = [
    [
      t("Стратегия инноваций"),
      t("Как проверить, что идея работает?"),
      t("Проверьте ключевое предположение с помощью небольшого эксперимента."),
    ],
    [
      t("Планирование эксперимента"),
      t("Что будем наблюдать?"),
      t("Определите ожидаемое поведение до начала сбора данных."),
    ],
    [
      t("Анализ результатов"),
      t("Сравните результаты"),
      t(
        "Сопоставьте подходы на одних и тех же наблюдениях и выберите следующий эксперимент.",
      ),
    ],
  ];
  const [topic, title, body] = slides[l.deck ? 0 : l.slide];
  app.innerHTML =
    '<main class="project">' +
    top(btn("fullscreen", t("На весь экран"), "small", "expand")) +
    (l.midWarning
      ? '<p class="warning">' +
        (l.midReady
          ? t("Проверка готова. Перелистните слайд для регистрации.")
          : t("Скоро промежуточная проверка. Приготовьте телефон.")) +
        "</p>"
      : "") +
    (l.deck
      ? '<section class="slide uploaded"><div class="pdf-page"></div>'
      : '<section class="slide"><p>' +
        topic +
        "</p><h1>" +
        title +
        "</h1><p>" +
        body +
        "</p>") +
    (qr
      ? '<div class="qrpanel"><img src="' +
        qr +
        ('" alt="' + t("QR-код для регистрации") + '"><div>') +
        pill(t("Регистрация открыта"), "green") +
        ("<h2>" + t("Проверка") + " ") +
        (i + 1) +
        (" " +
          t("из 3") +
          "</h2><p>" +
          t("Отсканируйте код камерой телефона.") +
          '</p><div class="clock">') +
        clock(l.checks[i].end - now) +
        "</div></div></div>"
      : "") +
    '</section><footer class="slidefoot spread"><strong>' +
    clean(l.course) +
    (l.deck ? " · " + clean(l.deck.name) : "") +
    '</strong><div class="inline">' +
    (l.ended ? pill(t("Лекция завершена")) : "") +
    (" " + t("Слайд") + " ") +
    (l.slide + 1) +
    " / " +
    (l.deck?.count ?? 3) +
    " " +
    (st.canNavigate && !qr && !l.ended
      ? btn("slide", t("Назад"), "small", "", "-1") +
        btn("slide", t("Далее"), "small", "", "1")
      : "") +
    "</div></footer></main>";
  if (l.deck && !qr)
    showPage(
      app.querySelector(".pdf-page"),
      "/api/deck?" + params,
      l.slide,
      t,
    ).catch(problem);
}
async function navigateSlide(direction) {
  if (!screen || !st?.canNavigate || st.qr || st.lecture.ended) return;
  await api("slide", {
    id: st.lecture.id,
    revision: st.lecture.slideRevision,
    direction,
  });
  await refresh();
}
document.addEventListener("keydown", (e) => {
  if (screen && ["ArrowLeft", "ArrowRight"].includes(e.key) && !e.repeat) {
    e.preventDefault();
    navigateSlide(e.key === "ArrowLeft" ? -1 : 1).catch(problem);
  }
});
function render() {
  const active = document.activeElement;
  const caret = active?.id === "roster-search" ? active.selectionStart : null;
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
  if (caret !== null) {
    const input = document.querySelector("#roster-search");
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(caret, caret);
  }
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
        timer.textContent = clock(open.end - now) + (" " + t("осталось"));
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
      result: t(
        "Нет связи. Повторите попытку после подключения или попросите преподавателя поставить резервную отметку.",
      ),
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
    ? errorText(err.message)
    : t("Связь прервана. Повторное подключение…");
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
      accountCount = me.accountCount;
      if (scanCode && (!user || user === "lecturer"))
        await api("scan", { code: scanCode });
      if (!user) {
        login();
        return;
      }
      if (scanCode && user === "lecturer") {
        app.innerHTML =
          header() +
          ('<main class="center"><h2>' +
            t("Требуется вход студента") +
            "</h2><p>" +
            t("Выйдите и выберите аккаунт студента для регистрации.") +
            "</p></main>");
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
document.addEventListener("input", (e) => {
  if (e.target.name === "demo")
    document.querySelector("#duration-label").textContent = e.target.checked
      ? t("1 мин 30 с")
      : "1:20";
  if (e.target.id === "roster-search") {
    search = e.target.value;
    render();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.name === "deck")
    document.querySelector("#file-name").textContent =
      e.target.files[0]?.name || t("Файл не выбран");
  if (e.target.name === "network" && e.target.value === "on")
    e.target.form.elements.simulation.value = "pass";
  if (e.target.id === "archive") {
    selected = e.target.value;
    revision++;
    refresh().catch(problem);
  }
});
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const a = el.dataset.action,
    v = el.dataset.value,
    l = st?.lecture;
  try {
    if (a === "language") {
      setLanguage(v);
      if (st && (screen || user)) render();
      else if (screen) await refresh();
      else if (!user) login();
      return;
    }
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
    if (a === "filter") {
      showAll = !showAll;
      dashboard();
    }
    if (a === "create") newLecture();
    if (a === "finish")
      modal(
        t("Завершить лекцию?"),
        '<p class="foot">' +
          t(
            "Окна регистрации закроются. Вы сможете исправить отдельные отметки после завершения лекции.",
          ) +
          "</p>",
        t("Завершить лекцию"),
        "finish",
      );
    if (a === "network")
      modal(
        t("Настройки проверки сети"),
        select(
          t("Ограничение для этой лекции"),
          "network",
          [
            ["on", t("Включено")],
            ["off", t("Отключено")],
          ],
          l.network ? "on" : "off",
        ) +
          ("<details><summary>" + t("Служебные настройки") + "</summary>") +
          select(
            t("Результат имитации"),
            "simulation",
            [
              ["pass", t("Успешно")],
              ["fail", t("Отказ")],
              ["unavailable", t("Сбой — на рассмотрении")],
            ],
            l.simulation,
          ) +
          ("<small>" +
            t(
              "Проверка сети имитируется для всех участников. Изменения сохраняются в журнале.",
            ) +
            "</small></details>"),
        t("Сохранить настройки"),
        "network",
      );
    if (a === "check") {
      const open = l.checks[Number(v) - 1].state === "Open";
      modal(
        checkNames()[Number(v) - 1],
        '<input type="hidden" name="n" value="' +
          Number(v) +
          '">' +
          select(
            t("Действие"),
            "action",
            open
              ? [["close", t("Закрыть регистрацию")]]
              : [
                  ["open", t("Открыть регистрацию")],
                  ["reschedule", t("Перенести")],
                  ["cancel", t("Отменить проверку")],
                ],
          ) +
          '<div id="delay" hidden>' +
          field(
            t("Начать через (с)"),
            "delay",
            30,
            "number",
            'min="1" max="28800"',
          ) +
          "</div>",
        t("Применить"),
        "check",
      );
    }
    if (a === "correct")
      modal(
        t("Исправление отметки"),
        '<p class="foot">' +
          clean(v) +
          '</p><input type="hidden" name="student" value="' +
          clean(v) +
          '">' +
          select(
            t("Проверка"),
            "n",
            checkNames().map((t, i) => [i + 1, t]),
          ) +
          select(t("Исправление"), "state", [
            ["reserve", t("Поставить резервную отметку")],
            ["review", t("Отправить на рассмотрение из-за сбоя")],
            ["removed", t("Снять отметку")],
          ]) +
          ('<label class="field">' +
            t("Причина (необязательно)") +
            '<textarea name="reason" maxlength="400" rows="3"></textarea></label>'),
        t("Сохранить исправление"),
        "correct",
      );
    if (a === "slide") await navigateSlide(Number(v));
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
    notice(errorText(err.message));
  }
});
document.addEventListener("change", (e) => {
  if (e.target.form?.id === "check" && e.target.name === "action")
    document.querySelector("#delay").hidden = e.target.value !== "reschedule";
});
dialog.addEventListener("cancel", (e) => {
  if (dialog.getAttribute("aria-busy") === "true") e.preventDefault();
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
      const demo = d.demo === "on";
      Object.assign(d, {
        mode: demo ? "Demo" : "Standard",
        control: "Automatic",
        duration: demo ? 90 : 4800,
        window: demo ? 15 : 60,
        warning: demo ? 5 : 300,
        interval: 5,
        grace: 1,
      });
      const file = form.elements.deck.files[0];
      delete d.deck;
      let created;
      if (file) {
        if (file.size > 12 * 1024 * 1024) throw new Error("Deck too large");
        dialog.setAttribute("aria-busy", "true");
        form.querySelector('[data-action="dismiss"]').disabled = true;
        submit.textContent = t("Подготовка презентации…");
        const query = new URLSearchParams({
          file: file.name,
          settings: JSON.stringify(d),
        });
        const response = await fetch("/api/lectures?" + query, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
        created = await response.json();
        if (!response.ok) throw new Error(created.error);
      } else created = await api("lectures", d);
      selected = created.id;
      showAll = false;
      logOpen = false;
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
    form.querySelector(".error").textContent = errorText(err.message);
  } finally {
    dialog.removeAttribute("aria-busy");
    const cancel = form.querySelector('[data-action="dismiss"]');
    if (cancel) cancel.disabled = false;
    submit.disabled = false;
    if (form.id === "create") submit.textContent = t("Начать лекцию");
  }
});
await start();
setTimeout(poll, 700);
