import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import "./style.css";

const DEPTS = ["CSE","ECE","EE","ME","CE","IT"], SEMS = ["1","2","3","4","5","6","7","8"], EXAMS = ["Semester Examination","Mid-Term","Internal Assessment"];
const post = async (url, body = {}) => {
  const r = await fetch("/api/" + url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong.");
  return d;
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
      if (reg) { form.reset(); setMode("login"); say("Request sent. You can sign in once the admin approves it."); } else reload();
    } catch (x) { say(x.message); }
  };
  return <div className="gate"><ThemeSwitch />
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

const Empty = ({ text, href, cta }) => <div className="empty">
  <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"><path d="M16 6h22l12 12v40H16z" /><path d="M38 6v12h12M24 32h18M24 42h12" /></svg>
  <p>{text}</p>{href && <a className="btn" href={href}>{cta}</a>}</div>;
const Badge = ({ s }) => <span className={"badge " + s}>{s}</span>;
function Profile({ u, act }) {
  return <details className="card" id="profile"><summary>Edit profile and password</summary>
    <form className="grid" onSubmit={e => { e.preventDefault(); act("profile", values(e)); }}>
      <Field label="Contact number" name="contact" defaultValue={u.contact} /><Field label="Current password" name="current" type="password" />
      <Field label="New password (optional)" name="password" type="password" required={false} minLength="8" /><button className="primary">Save profile</button></form></details>;
}

function Statement({ m, rows, close }) {
  const list = rows.filter(x => x.roll === m.roll && x.semester === m.semester && x.exam === m.exam && x.status === m.status);
  const sum = f => list.reduce((a, x) => a + f(x), 0), credits = sum(x => x.credits || 0), got = sum(x => x.obtained), max = sum(x => x.total);
  return createPortal(<div className="sheet" role="dialog" aria-label="Marksheet"><div>
    <h2>Statement of marks</h2><p>{m.student}, roll {m.roll}<br />{m.department}, year {m.year}, semester {m.semester}, {m.exam} ({m.status})</p>
    <table><thead><tr>{["Code","Subject","Credits","Marks","Grade","Points","Date","Teacher"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{list.map(x => <tr key={x.id}>{[x.code, x.paper, x.credits, `${x.obtained}/${x.total}`, x.grade, x.points, x.date, x.teacher].map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table>
    <p><b>Total {got}/{max}. Percentage {(got * 100 / max).toFixed(2)}%. GPA {credits ? (sum(x => x.points * (x.credits || 0)) / credits).toFixed(2) : "n/a"}. {list.some(x => x.grade === "F") ? "FAIL" : "PASS"}</b></p>
    <small>Covers only the subjects listed here.</small>
    <p className="noprint"><button onClick={() => print()}>Print / Save as PDF</button> <button onClick={close}>Close</button></p></div></div>, document.body);
}

function Marks({ rows, act, ask, role }) {
  const [st, setSt] = useState("all"), [code, setCode] = useState("All codes"), [sem, setSem] = useState("All semesters"), [limit, setLimit] = useState(20);
  const [q, setQ] = useState(""), [open, setOpen] = useState(null);
  const shown = rows.filter(m => (st === "all" || m.status === st) && (code === "All codes" || m.code === code) && (sem === "All semesters" || m.semester === sem) && `${m.roll} ${m.student} ${m.paper} ${m.code}`.toLowerCase().includes(q.toLowerCase()));
  return <section className="card" id="marks"><h2>Marksheets</h2>{act && <select aria-label="Filter by status" onChange={e => setSt(e.target.value)}>{["all","draft","pending","published"].map(x => <option key={x}>{x}</option>)}</select>}<div className="grid"><Field label="Paper code" options={["All codes", ...new Set(rows.map(m => m.code))]} onChange={e => setCode(e.target.value)} /><Field label="Semester" options={["All semesters", ...SEMS]} onChange={e => setSem(e.target.value)} /></div>
    {role === "admin" && rows.some(m => m.status === "pending") && <button onClick={() => ask("Approve every pending marksheet?", async () => { for (const m of rows.filter(x => x.status === "pending")) await act("advance/" + m.id); })}>Approve all pending</button>}
    <input placeholder="Search roll number or paper" value={q} onChange={e => setQ(e.target.value)} />
    {!shown.length && (rows.length ? <Empty text="No marksheets match these filters." /> : role === "teacher" ? <Empty text="You haven't entered any marks yet." href="#publish" cta="Create your first marksheet" />
      : role === "admin" ? <Empty text="No marks have been entered yet." href="#import" cta="Import marks" /> : <Empty text="Your marksheets appear here once the admin approves them." href="#rankers" cta="View rankings" />)}
    {shown.slice(0, limit).map(m => <article key={m.id} className="row">
      <Stamp g={m.grade} />
      <div className="grow" onClick={() => setOpen(m)}><button className="title">{m.paper}</button><small>{m.code}, {m.exam}. {m.student}, roll {m.roll}</small></div>
      <Badge s={m.status} /><b className="score">{m.obtained}<small>/{m.total}</small></b>
      <button onClick={() => setOpen(m)}>View</button>{!m.noPdf && <a className="btn" href={"/api/pdf/" + m.id}>Download PDF</a>}
      {((role === "teacher" && m.status === "draft") || (role === "admin" && m.status === "pending")) && <button className="primary" onClick={() => act("advance/" + m.id)}>{role === "admin" ? "Approve" : "Submit"}</button>}
      {act && (role === "admin" || m.status !== "published") && <button className="danger" onClick={() => ask(`Delete ${m.student}'s ${m.paper} marksheet?`, () => act("delete/" + m.id))}>Delete</button>}
    </article>)}
    {shown.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more ({shown.length - limit})</button>}
    {open && <Statement m={open} rows={rows} close={() => setOpen(null)} />}</section>;
}

function Boards({ boards }) {
  const [i, setI] = useState(0);
  const b = boards[i] || boards[0];
  if (!b) return <section className="card"><h2>Top rankers</h2><Empty text="Rankings appear once a class has complete results." /></section>;
  return <section className="card"><h2>Top rankers</h2><select onChange={e => setI(+e.target.value)}>{boards.map((x, n) => <option key={x.title} value={n}>{x.title}</option>)}</select>
    <ol className="podium">{b.rows.map((r, n) => <li key={n} className={"p" + r.rank}><strong>{r.rank}</strong><h3>{r.name}</h3><span>{r.pct}%</span><small>Percentile {r.percentile}, CGPA {r.cgpa}</small></li>)}</ol></section>;
}

function Teacher({ d, reload, say }) {
  const [sid, setSid] = useState(""), [busy, setBusy] = useState(false);
  const sub = d.subjects.find(s => s.id === sid);
  const list = d.students.filter(s => sub && s.department === sub.department && s.semester === sub.semester);
  const submit = async e => {
    e.preventDefault(); const draft = e.nativeEvent.submitter.value === "draft"; const f = e.target.elements; let done = 0; const bad = []; setBusy(true);
    for (const s of list) {
      const score = f["m_" + s.id].value, file = f["f_" + s.id].files[0];
      if (!score && !file) continue;
      try {
        const pdf = file ? await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(file); }) : "";
        await post("marks", { subject: sid, roll: s.id, exam: f.exam.value, date: f.date.value, obtained: score, pdf, draft }); done++;
      } catch (x) { bad.push(`${s.id}: ${x.message || "could not read file"}`); }
    }
    setBusy(false); say(`${draft ? "Saved as draft" : "Sent for approval"}: ${done}. ${bad.join(" ")}`); reload();
  };
  return <section className="card" id="publish"><h2>Publish marks</h2>
    {!d.subjects.length && <Empty text="Ask the admin to assign you a subject." />}
    <div className="chips">{d.subjects.map(s => <button key={s.id} className={sid === s.id ? "on" : ""} onClick={() => setSid(s.id)}>{s.name}, sem {s.semester}</button>)}</div>
    {sub && <form onSubmit={submit} key={sid}><div className="grid"><Field label="Examination" name="exam" options={EXAMS} /><Field label="Exam date" name="date" type="date" /></div>
      {list.map(s => <div className="row" key={s.id}><b>{s.id}</b><span className="grow">{s.name}</span><input name={"m_" + s.id} type="number" step="any" min="0" max={sub.max} placeholder={"of " + sub.max} aria-label={"Marks for " + s.name} /><input name={"f_" + s.id} type="file" accept=".pdf" aria-label={"PDF for " + s.name} /></div>)}
      <button className="primary" disabled={busy || !list.length}>{busy ? "Saving…" : "Submit for approval"}</button><button value="draft" disabled={busy || !list.length}>Save as draft</button></form>}
  </section>;
}

function Admin({ d, act, ask, say, reload }) {
  const [q, setQ] = useState(""), [dept, setDept] = useState("All"), [status, setStatus] = useState("All"), [year, setYear] = useState("All"), [sem, setSem] = useState("All"), [limit, setLimit] = useState(20), [kind, setKind] = useState("student");
  const stateOf = u => u.pending ? "pending" : u.active ? "active" : "deactivated";
  const importCsv = async e => {
    const role = e.target.name, file = e.target.files[0]; e.target.value = ""; if (!file) return;
    const [head, ...lines] = (await file.text()).trim().split(/\r?\n/).map(l => l.split(",").map(x => x.trim()));
    try { say((await post("import", { role, rows: lines.map(l => Object.fromEntries(head.map((h, i) => [h, l[i] || ""]))) })).message); reload(); } catch (x) { say(x.message); }
  };
  return <><div className="stats">{[["Students",d.students.length],["Teachers",d.teachers.length],["Subjects",d.subjects.length],["Pending marks",d.marks.filter(m => m.status === "pending").length],["Published",d.marks.filter(m => m.status === "published").length]].map(([k, v]) => <div className="card" key={k}><b>{v}</b><small>{k}</small></div>)}</div>
    <section className="card"><h2>Add a user</h2><form className="grid" key={kind} onSubmit={async e => { e.preventDefault(); const form = e.target; try { const r = await post("import", { role: kind, rows: [values(e)] }); say(r.message); if (r.message.startsWith("Imported 1")) form.reset(); reload(); } catch (x) { say(x.message); } }}>
      <label>Role<select value={kind} onChange={e => setKind(e.target.value)}><option>student</option><option>teacher</option></select></label>
      <Field label="ID / roll number" name="id" /><Field label="Full name" name="name" /><Field label="Department" name="department" options={DEPTS} /><Field label="Email" name="email" type="email" /><Field label="Contact" name="contact" /><Field label="Gender" name="gender" options={["Female","Male","Other"]} />
      {kind === "student" && <><Field label="Year" name="year" options={["1","2","3","4"]} /><Field label="Semester" name="semester" options={SEMS} /><Field label="Father's name" name="fatherName" /><Field label="Father's contact" name="fatherContact" /><Field label="Mother's name" name="motherName" /><Field label="Mother's contact" name="motherContact" /></>}
      <Field label="Temporary password" name="password" type="password" minLength="8" /><button className="primary">Add user</button></form></section>
    <section className="card" id="import"><h2>Bulk import (CSV)</h2><small>Header: id,name,department,contact,email,gender,password. Students also need year,semester,fatherName,fatherContact,motherName,motherContact. No commas inside values. Marks header: roll,code,exam,date,obtained.</small>
      <div className="grid">{["student","teacher","marks"].map(r => <label key={r}>Import {r === "marks" ? r : r + "s"}<input type="file" accept=".csv" name={r} onChange={importCsv} /></label>)}</div></section><section className="card"><h2>Assign a subject</h2>
    <form className="grid three" onSubmit={e => { e.preventDefault(); act("subjects", values(e)); }}>
      <Field label="Subject name" name="name" /><Field label="Paper code" name="code" /><Field label="Teacher ID" name="teacher" />
      <Field label="Credits" name="credits" type="number" min="1" /><Field label="Maximum marks" name="max" type="number" min="1" />
      <Field label="Department" name="department" options={DEPTS} /><Field label="Semester" name="semester" options={SEMS} /><button className="primary">Assign subject</button>
    </form>{d.subjects.map(s => <p key={s.id}>{s.code} {s.name}: {s.department} sem {s.semester}, teacher {s.teacher}</p>)}</section>
    <section className="card"><h2>People</h2><input placeholder="Search name or ID" value={q} onChange={e => setQ(e.target.value)} />
      <div className="grid"><Field label="Department" options={["All", ...DEPTS]} onChange={e => setDept(e.target.value)} /><Field label="Status" options={["All","active","pending","deactivated"]} onChange={e => setStatus(e.target.value)} /><Field label="Year" options={["All","1","2","3","4"]} onChange={e => setYear(e.target.value)} /><Field label="Semester" options={["All", ...SEMS]} onChange={e => setSem(e.target.value)} /></div>
      {[["student", d.students], ["teacher", d.teachers]].map(([role, list]) => <div key={role}><h3>{role === "student" ? "Students" : "Teachers"} ({list.length})</h3>
        {list.filter(u => `${u.id} ${u.name}`.toLowerCase().includes(q.toLowerCase()) && (dept === "All" || u.department === dept) && (status === "All" || stateOf(u) === status) && (year === "All" || u.year === year) && (sem === "All" || u.semester === sem)).slice(0, limit).map(u => <details key={u.id}><summary>{u.id}, {u.name} <Badge s={stateOf(u)} /></summary>
          <dl>{Object.entries(u).filter(([k]) => !["active","pending"].includes(k)).map(([k, v]) => <div key={k}><dt>{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd>{v}</dd></div>)}</dl>
          <button onClick={() => ask(`Are you sure you want to ${u.pending ? "approve" : u.active ? "deactivate" : "activate"} ${u.name}?`, () => act(`toggle/${role}/${u.id}`))}>{u.pending ? "Approve" : u.active ? "Deactivate" : "Activate"}</button></details>)}</div>)}
      {Math.max(d.students.length, d.teachers.length) > limit && <button onClick={() => setLimit(limit + 20)}>Show more</button>}</section>
    <section className="card"><h2>Activity log</h2>{!d.audit.length && <Empty text="No activity yet." />}{d.audit.map((a, i) => <p key={i}><small>{new Date(a.time).toLocaleString()}</small>{a.who}: {a.action}</p>)}</section></>;
}

function ThemeSwitch() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("theme") || "dark"; } catch { return "dark"; } });
  useEffect(() => { document.body.dataset.theme = theme; try { localStorage.setItem("theme", theme); } catch {} }, [theme]);
  const dark = theme === "dark";
  return <button type="button" className="theme" aria-label={`Switch to ${dark ? "light" : "dark"} mode`} onClick={() => setTheme(dark ? "light" : "dark")}>
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.500 17.5 19 19M19 5l-1.500 1.500M6.500 17.500 5 19" /></> : <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" />}
    </svg>{dark ? "Light" : "Dark"}</button>;
}

function App() {
  const [d, setD] = useState(null), [msg, setMsg] = useState("");
  const [sure, setSure] = useState(null);
  const ask = (text, yes) => setSure({ text, yes });
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(""), 6000); return () => clearTimeout(t); }, [msg]);
  const reload = () => fetch("/api/data").then(r => r.json()).then(setD).catch(() => setMsg("Can't reach the server."));
  useEffect(() => { reload(); }, []);
  const act = async (url, body) => { try { await post(url, body); setMsg("Saved."); reload(); } catch (x) { setMsg(x.message); } };
  const ok = /^(Saved|Request sent|(Imported|Sent for approval:|Saved as draft:) [1-9])/.test(msg);
  const toast = msg && <button key={msg} className={"toast " + (ok ? "good" : "warn")} role="status" onClick={() => setMsg("")}><i aria-hidden="true">{ok ? "✓" : "!"}</i>{msg}<span aria-hidden="true">✕</span></button>;
  if (!d) return toast || <div className="skeletons" role="status" aria-label="Loading">{[1,2,3,4].map(i => <div className="card skeleton" key={i} />)}</div>;
  const u = d.user;
  if (!u) return <><Auth reload={reload} say={setMsg} />{toast}</>;
  return <><header><b>The Result Register</b><span>{u.name}</span><span className={"badge " + u.role}>{u.role}</span><ThemeSwitch /><button onClick={() => act("logout")}>Sign out</button></header>
    <div className="shell"><aside className="idcard"><div className="avatar">{u.name[0]}</div><h2>{u.name}</h2>
      {[["ID",u.id],["Role",u.role],["Department",u.department],["Year",u.year],["Semester",u.semester],["Contact",u.contact],["Email",u.email],["Gender",u.gender]].filter(x => x[1]).map(([k, v]) => <p key={k}><small>{k}</small>{v}</p>)}
      <nav>{u.role !== "teacher" || d.marks.length ? <a className="btn" href="#marks">Marksheets</a> : null}<a className="btn" href="#rankers">Rankings</a>{u.role !== "admin" && <a className="btn" href="#profile" onClick={() => document.getElementById("profile").open = true}>Profile</a>}</nav></aside>
      <main>
        {u.role === "student" && <>{d.finals.map(f => <section className="card final" key={f.title}><h2>{f.title}</h2>
          <div className="ring" style={{ "--p": f.pct }}><b>{f.pct}%</b></div>
          {[["CGPA",f.cgpa],["Percentile",f.percentile],["Marks",`${f.obtained}/${f.total}`]].map(([k, v]) => <p key={k}><b>{v}</b><small>{k}</small></p>)}</section>)}
          <Marks rows={d.marks} /></>}
        {u.role === "teacher" && <><Teacher d={d} reload={reload} say={setMsg} /><Marks rows={d.marks} act={act} ask={ask} role="teacher" /></>}
        {u.role === "admin" && <><Admin d={d} act={act} ask={ask} say={setMsg} reload={reload} /><Marks rows={d.marks} act={act} ask={ask} role="admin" /></>}
        <div id="rankers"><Boards boards={d.boards} />{d.progress.map(p => <section className="card" key={p.title}><small>{p.title}: {p.done} of {p.need} marksheets published, {p.need - p.done} pending</small><progress value={p.done} max={p.need} /></section>)}</div>
        {u.role !== "admin" && <Profile u={u} act={act} />}
      </main></div>{sure && <dialog ref={el => el && !el.open && el.showModal()} onClose={() => setSure(null)}><p>{sure.text}</p><button onClick={() => setSure(null)}>Cancel</button> <button className="primary" onClick={() => { sure.yes(); setSure(null); }}>Confirm</button></dialog>}{toast}</>;
}
createRoot(document.getElementById("root")).render(<><App /></>);
