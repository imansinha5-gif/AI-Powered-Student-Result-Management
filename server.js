import express from "express";
import session from "express-session";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.resolve("storage");
fs.mkdirSync(path.join(ROOT, "pdf"), { recursive: true });
const load = n => { const p = path.join(ROOT, n + ".json"); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p)) : []; };
const save = (n, d) => { const p = path.join(ROOT, n + ".json"); fs.writeFileSync(p + ".tmp", JSON.stringify(d, null, 2)); fs.renameSync(p + ".tmp", p); };
const hash = (pw, salt = crypto.randomBytes(16).toString("hex")) => salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const grade = p => [[90,"O",10],[80,"E",9],[70,"A",8],[60,"B",7],[50,"C",6],[40,"D",5],[0,"F",0]].find(g => p >= g[0]);
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });

const app = express();
app.set("trust proxy", 1); // needed for secure cookies behind Render
app.use(express.json({ limit: "8mb" }));
app.use(session({ secret: process.env.SECRET_KEY || crypto.randomBytes(32).toString("hex"), resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "strict", secure: process.env.HTTPS === "1" } }));
// JSON-only writes plus a same-site cookie block cross-site form posts.
app.use("/api", (req, res, next) => req.method === "POST" && !req.is("application/json") ? fail(res, "Bad request") : next());

const current = req => {
  const s = req.session;
  if (s.role === "admin") return { role: "admin", id: s.uid, name: s.uid };
  const u = s.role && load(s.role + "s").find(x => x.id === s.uid && x.active);
  if (!u) return null;
  const { password, ...rest } = u;
  return { ...rest, role: s.role };
};
const need = (...roles) => (req, res, next) => {
  req.user = current(req);
  return req.user && roles.includes(req.user.role) ? next() : fail(res, "Not allowed", 403);
};

app.post("/api/register/:role", (req, res) => {
  const { role } = req.params, b = req.body;
  if (!["student", "teacher"].includes(role)) return fail(res, "Unknown role");
  const keys = ["id","name","department","contact","email","gender", ...(role === "student" ? ["year","semester","fatherName","fatherContact","motherName","motherContact"] : [])];
  const u = Object.fromEntries(keys.map(k => [k, String(b[k] || "").trim()]));
  const users = load(role + "s");
  if (keys.some(k => !u[k])) return fail(res, "Fill in every field.");
  if (!/^[\w-]{1,20}$/.test(u.id)) return fail(res, "ID may use letters, digits, - and _.");
  if (users.some(x => x.id.toLowerCase() === u.id.toLowerCase())) return fail(res, "That ID is already registered.");
  if (!/^\S+@\S+\.\S+$/.test(u.email)) return fail(res, "Enter a valid email.");
  if (keys.filter(k => /contact/i.test(k)).some(k => !/^\+?\d{10,13}$/.test(u[k]))) return fail(res, "Contact numbers need 10 to 13 digits.");
  if (String(b.password || "").length < 8 || b.password !== b.confirm) return fail(res, "Passwords must match and have 8+ characters.");
  save(role + "s", [...users, { ...u, password: hash(b.password), active: true }]);
  res.json({ ok: true });
});

app.post("/api/login", (req, res) => {
  const { name = "", email = "", password = "", admin } = req.body;
  let found;
  if (admin) {
    const { ADMIN_NAME: n, ADMIN_PASSWORD: p } = process.env;
    if (n && p && same(String(name), n) && same(String(password), p)) found = ["admin", n];
  } else for (const role of ["student", "teacher"]) {
    const u = load(role + "s").find(x => x.active && x.email.toLowerCase() === String(email).toLowerCase() && x.name.toLowerCase() === String(name).trim().toLowerCase()
      && same(hash(String(password), x.password.split(":")[0]), x.password));
    if (u) { found = [role, u.id]; break; }
  }
  if (!found) return fail(res, "Those details don't match an active account.", 401);
  req.session.regenerate(() => { [req.session.role, req.session.uid] = found; res.json({ ok: true }); });
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

// Only students with marks in every assigned subject are ranked.
function boards() {
  const subs = load("subjects"), students = load("students").filter(s => s.active), groups = {};
  for (const m of load("marks")) ((groups[`${m.department}|${m.semester}|${m.exam}`] ??= {})[m.roll] ??= {})[m.code] = m;
  return Object.entries(groups).map(([key, rolls]) => {
    const [dept, sem, exam] = key.split("|"), req = subs.filter(s => s.department === dept && s.semester === sem);
    const rows = students.filter(s => rolls[s.id] && req.length && req.every(q => rolls[s.id][q.code])).map(s => {
      const got = req.map(q => [q, rolls[s.id][q.code]]);
      const total = got.reduce((a, [, m]) => a + m.total, 0), obtained = got.reduce((a, [, m]) => a + m.obtained, 0);
      const cgpa = got.reduce((a, [q, m]) => a + grade(m.obtained * 100 / m.total)[2] * q.credits, 0) / req.reduce((a, q) => a + q.credits, 0);
      return { roll: s.id, name: s.name, total, obtained, pct: +(obtained * 100 / total).toFixed(2), cgpa: +cgpa.toFixed(2) };
    });
    for (const r of rows) {
      const below = rows.filter(x => x.pct < r.pct).length, tied = rows.filter(x => x.pct === r.pct).length;
      r.percentile = +((below + tied / 2) * 100 / rows.length).toFixed(2);
      r.rank = 1 + rows.filter(x => x.pct > r.pct).length;
    }
    return { title: `${dept}, semester ${sem}, ${exam}`, rows: rows.sort((a, b) => a.rank - b.rank) };
  }).filter(b => b.rows.length);
}

app.get("/api/data", (req, res) => {
  const user = current(req);
  if (!user) return res.json({ user: null });
  const all = boards(), marks = load("marks"), subjects = load("subjects");
  const strip = list => list.map(({ password, ...u }) => u);
  const out = { user, boards: all.map(b => ({ title: b.title, rows: b.rows.filter(r => r.rank <= 3).map(({ roll, ...r }) => r) })) };
  if (user.role === "student") Object.assign(out, { marks: marks.filter(m => m.roll === user.id),
    finals: all.flatMap(b => b.rows.filter(r => r.roll === user.id).map(r => ({ ...r, title: b.title }))) });
  if (user.role === "teacher") {
    const mine = subjects.filter(s => s.teacher === user.id);
    Object.assign(out, { subjects: mine, marks: marks.filter(m => m.teacherId === user.id),
      students: strip(load("students")).filter(s => s.active && mine.some(q => q.department === s.department && q.semester === s.semester))
        .map(({ id, name, department, semester }) => ({ id, name, department, semester })) });
  }
  if (user.role === "admin") Object.assign(out, { marks, subjects, students: strip(load("students")), teachers: strip(load("teachers")) });
  res.json(out);
});

app.post("/api/subjects", need("admin"), (req, res) => {
  const b = req.body, s = Object.fromEntries(["code","name","department","semester","teacher"].map(k => [k, String(b[k] || "").trim()]));
  Object.assign(s, { id: crypto.randomUUID(), credits: +b.credits, max: +b.max });
  const subs = load("subjects");
  if (Object.values(s).some(v => !v) || s.credits < 0 || s.max < 0) return fail(res, "Fill in every field.");
  if (!load("teachers").some(t => t.id === s.teacher && t.department === s.department)) return fail(res, "No such teacher in that department.");
  if (subs.some(x => x.code === s.code && x.department === s.department && x.semester === s.semester)) return fail(res, "That code is already assigned.");
  save("subjects", [...subs, s]); res.json({ ok: true });
});

app.post("/api/marks", need("teacher"), (req, res) => {
  const { subject, roll, exam, date, obtained, pdf } = req.body;
  const q = load("subjects").find(s => s.id === subject && s.teacher === req.user.id);
  const st = q && load("students").find(s => s.id === roll && s.active && s.department === q.department && s.semester === q.semester);
  const data = Buffer.from(String(pdf || ""), "base64"), n = Number(obtained);
  if (!st || !["Semester Examination","Mid-Term","Internal Assessment"].includes(exam) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, "Check the subject, student, exam and date.");
  if (obtained === "" || !(n >= 0 && n <= q.max)) return fail(res, `Marks must be between 0 and ${q.max}.`);
  if (data.subarray(0, 5).toString() !== "%PDF-" || data.length > 5e6) return fail(res, "Attach a PDF under 5 MB.");
  const id = crypto.randomUUID();
  fs.writeFileSync(path.join(ROOT, "pdf", id + ".pdf"), data);
  const rest = load("marks").filter(m => !(m.roll === roll && m.code === q.code && m.exam === exam && m.semester === q.semester));
  save("marks", [...rest, { id, roll, student: st.name, code: q.code, paper: q.name, exam, date, obtained: n, total: q.max,
    grade: grade(n * 100 / q.max)[1], department: q.department, semester: q.semester, year: st.year, teacherId: req.user.id, teacher: req.user.name }]);
  res.json({ ok: true });
});

const owns = (u, m) => m && (u.role === "admin" || (u.role === "student" && m.roll === u.id) || (u.role === "teacher" && m.teacherId === u.id));
app.get("/api/pdf/:id", need("student", "teacher", "admin"), (req, res) => {
  const m = load("marks").find(x => x.id === req.params.id);
  return owns(req.user, m) ? res.download(path.join(ROOT, "pdf", m.id + ".pdf"), `${m.roll}_${m.code}.pdf`) : fail(res, "Not found", 404);
});
app.post("/api/delete/:id", need("teacher", "admin"), (req, res) => {
  const marks = load("marks");
  if (!owns(req.user, marks.find(x => x.id === req.params.id))) return fail(res, "Not found", 404);
  save("marks", marks.filter(x => x.id !== req.params.id)); res.json({ ok: true });
});
app.post("/api/toggle/:role/:id", need("admin"), (req, res) => {
  const { role, id } = req.params;
  if (!["student", "teacher"].includes(role)) return fail(res, "Unknown role");
  save(role + "s", load(role + "s").map(u => u.id === id ? { ...u, active: !u.active } : u)); res.json({ ok: true });
});

app.use(express.static("dist"));
app.get("*", (_, res) => res.sendFile(path.resolve("dist/index.html")));
app.listen(process.env.PORT || 5000, () => console.log("http://localhost:" + (process.env.PORT || 5000)));
