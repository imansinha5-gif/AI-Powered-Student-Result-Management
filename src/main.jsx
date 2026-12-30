import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const DEPTS = ["CSE","ECE","EE","ME","CE","IT"], SEMS = ["1","2","3","4","5","6","7","8"], EXAMS = ["Semester Examination","Mid-Term","Internal Assessment"];
const post = async (url, body = {}) => {
  const r = await fetch("/api/" + url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong.");
};
const values = e => Object.fromEntries(new FormData(e.target));
const Field = ({ label, name, options, ...p }) => <label>{label}{options
  ? <select name={name} {...p}>{options.map(o => <option key={o}>{o}</option>)}</select>
  : <input name={name} required {...p} />}</label>;
const Stamp = ({ g }) => <span className={"stamp" + (g === "F" ? " bad" : "")}>{g}</span>;

function Auth({ reload, say }) {
  const [mode, setMode] = useState("login");
  const reg = mode === "student" || mode === "teacher";
  const submit = async e => {
    e.preventDefault(); const form = e.target;
    try {
      await post(reg ? "register/" + mode : "login", { ...values(e), admin: mode === "admin" });
      if (reg) { form.reset(); setMode("login"); say("Account created. Sign in."); } else reload();
    } catch (x) { say(x.message); }
  };
  return <div className="gate">
    <section className="cover"><h1>The Result<br />Register</h1><p>Every paper, mark and marksheet, filed under your roll number.</p><div className="seal">Verified<br />records</div></section>
    <section className="slip">
      <nav>{[["login","Sign in"],["student","New student"],["teacher","New teacher"],["admin","Admin"]].map(([k, l]) =>
        <button key={k} className={mode === k ? "on" : ""} onClick={() => setMode(k)}>{l}</button>)}</nav>
      <form key={mode} onSubmit={submit} className={reg ? "grid" : ""}>
        <Field label={mode === "admin" ? "Admin name" : "Full name"} name="name" />
        {mode === "login" && <Field label="Email" name="email" type="email" />}
        {reg && <>
          <Field label={mode === "student" ? "Roll number" : "Teacher ID"} name="id" />
          <Field label="Department" name="department" options={DEPTS} />
          <Field label="Email" name="email" type="email" /><Field label="Contact number" name="contact" />
          <Field label="Gender" name="gender" options={["Female","Male","Other"]} />
          {mode === "student" && <><Field label="Year" name="year" options={["1","2","3","4"]} /><Field label="Semester" name="semester" options={SEMS} />
            <Field label="Father's name" name="fatherName" /><Field label="Father's contact" name="fatherContact" />
            <Field label="Mother's name" name="motherName" /><Field label="Mother's contact" name="motherContact" /></>}
        </>}
        <Field label="Password" name="password" type="password" />
        {reg && <Field label="Confirm password" name="confirm" type="password" />}
        <button className="primary">{reg ? "Create account" : "Sign in"}</button>
      </form>
    </section></div>;
}

function Marks({ rows, act }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(null);
  const shown = rows.filter(m => `${m.roll} ${m.student} ${m.paper} ${m.code}`.toLowerCase().includes(q.toLowerCase()));
  return <section className="card"><h2>Marksheets</h2><input placeholder="Search roll number or paper" value={q} onChange={e => setQ(e.target.value)} />
    {!shown.length && <p>No marksheets to show.</p>}
    {shown.map(m => <article key={m.id} className="row">
      <Stamp g={m.grade} />
      <div className="grow" onClick={() => setOpen(open === m.id ? null : m.id)}><button className="title">{m.paper}</button><small>{m.code}, {m.exam}. {m.student}, roll {m.roll}</small></div>
      <b className="score">{m.obtained}<small>/{m.total}</small></b>
      <a className="btn" href={"/api/pdf/" + m.id}>Download PDF</a>
      {act && <button className="danger" onClick={() => confirm("Delete this marksheet?") && act("delete/" + m.id)}>Delete</button>}
      {open === m.id && <dl>{[["Student",m.student],["Roll number",m.roll],["Department",m.department],["Year",m.year],["Semester",m.semester],["Teacher",`${m.teacher} (${m.teacherId})`],["Exam date",m.date],["Grade",m.grade]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </article>)}</section>;
}

function Boards({ boards }) {
  const [i, setI] = useState(0);
  const b = boards[i] || boards[0];
  if (!b) return <section className="card"><h2>Top rankers</h2><p>Rankings appear once a class has complete results.</p></section>;
  return <section className="card"><h2>Top rankers</h2><select onChange={e => setI(+e.target.value)}>{boards.map((x, n) => <option key={x.title} value={n}>{x.title}</option>)}</select>
    <ol className="podium">{b.rows.map((r, n) => <li key={n} className={"p" + r.rank}><strong>{r.rank}</strong><h3>{r.name}</h3><span>{r.pct}%</span><small>Percentile {r.percentile}, CGPA {r.cgpa}</small></li>)}</ol></section>;
}

function Teacher({ d, reload, say }) {
  const [sid, setSid] = useState(""), [busy, setBusy] = useState(false);
  const sub = d.subjects.find(s => s.id === sid);
  const list = d.students.filter(s => sub && s.department === sub.department && s.semester === sub.semester);
  const submit = async e => {
    e.preventDefault(); const f = e.target.elements; let done = 0; const bad = []; setBusy(true);
    for (const s of list) {
      const score = f["m_" + s.id].value, file = f["f_" + s.id].files[0];
      if (!score && !file) continue;
      try {
        const pdf = file ? await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(file); }) : "";
        await post("marks", { subject: sid, roll: s.id, exam: f.exam.value, date: f.date.value, obtained: score, pdf }); done++;
      } catch (x) { bad.push(`${s.id}: ${x.message || "could not read file"}`); }
    }
    setBusy(false); say(`Published ${done}. ${bad.join(" ")}`); reload();
  };
  return <section className="card"><h2>Publish marks</h2>
    {!d.subjects.length && <p>Ask the admin to assign you a subject.</p>}
    <div className="chips">{d.subjects.map(s => <button key={s.id} className={sid === s.id ? "on" : ""} onClick={() => setSid(s.id)}>{s.name}, sem {s.semester}</button>)}</div>
    {sub && <form onSubmit={submit} key={sid}><div className="grid"><Field label="Examination" name="exam" options={EXAMS} /><Field label="Exam date" name="date" type="date" /></div>
      {list.map(s => <div className="row" key={s.id}><b>{s.id}</b><span className="grow">{s.name}</span><input name={"m_" + s.id} type="number" step="any" min="0" max={sub.max} placeholder={"of " + sub.max} aria-label={"Marks for " + s.name} /><input name={"f_" + s.id} type="file" accept=".pdf" aria-label={"PDF for " + s.name} /></div>)}
      <button className="primary" disabled={busy || !list.length}>{busy ? "Publishing…" : "Publish marksheets"}</button></form>}
  </section>;
}

function Admin({ d, act }) {
  const [q, setQ] = useState("");
  return <><section className="card"><h2>Assign a subject</h2>
    <form className="grid" onSubmit={e => { e.preventDefault(); act("subjects", values(e)); }}>
      <Field label="Subject name" name="name" /><Field label="Paper code" name="code" /><Field label="Teacher ID" name="teacher" />
      <Field label="Credits" name="credits" type="number" min="1" /><Field label="Maximum marks" name="max" type="number" min="1" />
      <Field label="Department" name="department" options={DEPTS} /><Field label="Semester" name="semester" options={SEMS} /><button className="primary">Assign subject</button>
    </form>{d.subjects.map(s => <p key={s.id}>{s.code} {s.name}: {s.department} sem {s.semester}, teacher {s.teacher}</p>)}</section>
    <section className="card"><h2>People</h2><input placeholder="Search name or ID" value={q} onChange={e => setQ(e.target.value)} />
      {[["student", d.students], ["teacher", d.teachers]].map(([role, list]) => <div key={role}><h3>{role === "student" ? "Students" : "Teachers"} ({list.length})</h3>
        {list.filter(u => `${u.id} ${u.name}`.toLowerCase().includes(q.toLowerCase())).map(u => <details key={u.id}><summary>{u.id}, {u.name}{!u.active && " (inactive)"}</summary>
          <dl>{Object.entries(u).filter(([k]) => k !== "active").map(([k, v]) => <div key={k}><dt>{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd>{v}</dd></div>)}</dl>
          <button onClick={() => act(`toggle/${role}/${u.id}`)}>{u.active ? "Deactivate" : "Activate"}</button></details>)}</div>)}</section></>;
}

function ThemeSwitch() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("theme") || "dark"; } catch { return "dark"; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("theme", theme); } catch {} }, [theme]);
  return <button className="theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☀ Light" : "☾ Dark"}</button>;
}

function App() {
  const [d, setD] = useState(null), [msg, setMsg] = useState("");
  const reload = () => fetch("/api/data").then(r => r.json()).then(setD).catch(() => setMsg("Can't reach the server."));
  useEffect(() => { reload(); }, []);
  const act = async (url, body) => { try { await post(url, body); setMsg("Saved."); reload(); } catch (x) { setMsg(x.message); } };
  const toast = msg && <button className="toast" role="status" onClick={() => setMsg("")}>{msg} ✕</button>;
  if (!d) return toast || <p>Loading…</p>;
  const u = d.user;
  if (!u) return <><Auth reload={reload} say={setMsg} />{toast}</>;
  return <><header><b>The Result Register</b><span>{u.name}</span><button onClick={() => act("logout")}>Sign out</button></header>
    <div className="shell"><aside className="idcard"><div className="avatar">{u.name[0]}</div><h2>{u.name}</h2>
      {[["ID",u.id],["Role",u.role],["Department",u.department],["Year",u.year],["Semester",u.semester],["Contact",u.contact],["Email",u.email],["Gender",u.gender]].filter(x => x[1]).map(([k, v]) => <p key={k}><small>{k}</small>{v}</p>)}</aside>
      <main>
        {u.role === "student" && <>{d.finals.map(f => <section className="card final" key={f.title}><h2>{f.title}</h2>
          <div className="ring" style={{ "--p": f.pct }}><b>{f.pct}%</b></div>
          {[["CGPA",f.cgpa],["Percentile",f.percentile],["Marks",`${f.obtained}/${f.total}`]].map(([k, v]) => <p key={k}><b>{v}</b><small>{k}</small></p>)}</section>)}
          <Marks rows={d.marks} /></>}
        {u.role === "teacher" && <><Teacher d={d} reload={reload} say={setMsg} /><Marks rows={d.marks} act={act} /></>}
        {u.role === "admin" && <><Admin d={d} act={act} /><Marks rows={d.marks} act={act} /></>}
        <Boards boards={d.boards} />
      </main></div>{toast}</>;
}
createRoot(document.getElementById("root")).render(<><div className="sky" aria-hidden="true" /><ThemeSwitch /><App /></>);
