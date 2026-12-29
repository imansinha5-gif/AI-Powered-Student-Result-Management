import os, re, json, uuid, hmac, secrets, threading, datetime as dt
from pathlib import Path
from functools import wraps
from flask import Flask, request, session, redirect, url_for, render_template, flash, abort, send_file, g
from werkzeug.security import generate_password_hash, check_password_hash
from jinja2 import DictLoader
from pages import PAGES

ROOT = Path(__file__).parent / "storage"
INSTITUTE = os.getenv("INSTITUTE_NAME", "Your College Name")
DEPTS = ["CSE", "ECE", "EE", "ME", "CE", "IT"]
EXAMS = ["Semester Examination", "Mid-Term", "Internal Assessment"]
GRADES = [(90,"O",10),(80,"E",9),(70,"A",8),(60,"B",7),(50,"C",6),(40,"D",5),(0,"F",0)]  # min %, grade, points
LOCK = threading.Lock()

app = Flask(__name__)
app.jinja_loader = DictLoader(PAGES)
app.config.update(SECRET_KEY=os.getenv("SECRET_KEY") or secrets.token_hex(32),
    MAX_CONTENT_LENGTH=25*1024*1024, SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("HTTPS") == "1")

def load(name):
    p = ROOT / f"{name}.json"
    return json.loads(p.read_text("utf-8")) if p.exists() else []

def save(name, data):
    p = ROOT / f"{name}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), "utf-8")
    os.replace(tmp, p)

def log(action):
    rows = load("metadata/audit_log")
    rows.append({"time": dt.datetime.now().isoformat(timespec="seconds"), "who": session.get("uid", "guest"), "action": action})
    save("metadata/audit_log", rows)

@app.before_request
def guard():
    if request.method == "POST":
        if not hmac.compare_digest(request.form.get("csrf", "").encode(), session.get("csrf", "-").encode()):
            abort(400)
        LOCK.acquire(); g.locked = True
    session.setdefault("csrf", secrets.token_hex(16))
    g.user, g.role = None, session.get("role")
    if g.role == "admin":
        g.user = {"name": session["uid"]}
    elif g.role:
        g.user = next((u for u in load(f"users/{g.role}s") if u["id"] == session.get("uid") and u["active"]), None)
        if not g.user:
            g.role = None

@app.teardown_request
def unlock(_):
    if g.pop("locked", False):
        LOCK.release()

@app.context_processor
def shared():
    return dict(INSTITUTE=INSTITUTE, DEPTS=DEPTS, EXAMS=EXAMS)

def need(role):
    def deco(f):
        @wraps(f)
        def inner(*a, **k):
            if not g.user: return redirect(url_for("login"))
            if g.role != role: abort(403)
            return f(*a, **k)
        return inner
    return deco

@app.route("/")
def index():
    if g.user: return redirect(url_for(f"{g.role}_home"))
    return render_template("index.html")

@app.route("/register/<role>", methods=["GET", "POST"])
def register(role):
    if role not in ("student", "teacher"): abort(404)
    fields = ["name", "id", "department", "contact", "email", "gender"]
    if role == "student":
        fields += ["year", "semester", "father_name", "father_contact", "mother_name", "mother_contact"]
    if request.method == "POST":
        u = {k: request.form.get(k, "").strip() for k in fields}
        pw = request.form.get("password", "")
        users = load(f"users/{role}s")
        err = None
        if not all(u.values()) or u.get("department") not in DEPTS: err = "Fill in every field."
        elif not re.fullmatch(r"[A-Za-z0-9_-]{1,20}", u["id"]): err = "ID may use letters, digits, - and _ (max 20)."
        elif any(x["id"].lower() == u["id"].lower() for x in users): err = "That ID is already registered."
        elif not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", u["email"]): err = "Enter a valid email."
        elif any(not re.fullmatch(r"\+?\d{10,13}", u[k]) for k in fields if "contact" in k): err = "Contact numbers need 10 to 13 digits."
        elif len(pw) < 8 or pw != request.form.get("confirm"): err = "Passwords must match and have 8+ characters."
        if not err:
            u.update(password=generate_password_hash(pw), active=True)
            save(f"users/{role}s", users + [u]); log(f"registered {role} {u['id']}")
            flash("Account created. Sign in."); return redirect(url_for("login"))
        flash(err)
    return render_template("register.html", role=role, fields=fields)

def sign_in(uid, role):
    session.clear(); session.update(uid=uid, role=role)
    return redirect(url_for(f"{role}_home"))

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        f = request.form
        for role in ("student", "teacher"):
            for u in load(f"users/{role}s"):
                if (u["active"] and u["email"].lower() == f["email"].strip().lower()
                        and u["name"].lower() == f["name"].strip().lower()
                        and check_password_hash(u["password"], f["password"])):
                    return sign_in(u["id"], role)
        flash("Name, email or password is incorrect, or the account is inactive.")
    return render_template("login.html", admin=False)

@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if request.method == "POST":
        name, pw = os.getenv("ADMIN_NAME"), os.getenv("ADMIN_PASSWORD")
        if name and pw and hmac.compare_digest(request.form["name"].encode(), name.encode()) \
                and hmac.compare_digest(request.form["password"].encode(), pw.encode()):
            return sign_in(name, "admin")
        flash("Incorrect admin credentials.")
    return render_template("login.html", admin=True)

@app.route("/logout", methods=["POST"])
def logout():
    session.clear(); return redirect(url_for("index"))

def grade(obt, total):
    return next(x for x in GRADES if obt * 100 / total >= x[0])

def results():
    """Complete results only, keyed by (department, semester, exam)."""
    subjects, marks = load("metadata/subjects"), load("metadata/marksheet_index")
    students = {s["id"]: s for s in load("users/students") if s["active"]}
    by = {}
    for m in marks:
        if m["roll"] in students:
            by.setdefault((m["department"], m["semester"], m["exam"]), {}).setdefault(m["roll"], {})[m["code"]] = m
    out = {}
    for key, rolls in by.items():
        req = {s["code"]: s for s in subjects if (s["department"], s["semester"]) == key[:2]}
        rows = []
        for roll, got in rolls.items():
            if not req or not set(req) <= set(got): continue
            total = sum(got[c]["total"] for c in req)
            obt = sum(got[c]["obtained"] for c in req)
            cgpa = sum(grade(got[c]["obtained"], got[c]["total"])[2] * req[c]["credits"] for c in req) / sum(s["credits"] for s in req.values())
            rows.append(dict(roll=roll, name=students[roll]["name"], year=students[roll]["year"], total=total,
                             obtained=obt, pct=round(obt * 100 / total, 2), cgpa=round(cgpa, 2)))
        for r in rows:
            below = sum(x["pct"] < r["pct"] for x in rows); same = sum(x["pct"] == r["pct"] for x in rows)
            r["percentile"] = round((below + same / 2) * 100 / len(rows), 2)
            r["rank"] = 1 + sum(x["pct"] > r["pct"] for x in rows)
        out[key] = sorted(rows, key=lambda r: r["rank"])
    return out

@app.route("/student")
@need("student")
def student_home():
    mine = [m for m in load("metadata/marksheet_index") if m["roll"] == g.user["id"]]
    finals = [(k, r) for k, rows in results().items() for r in rows if r["roll"] == g.user["id"]]
    return render_template("student.html", marks=mine, finals=finals)

def owned(mid):
    """A marksheet the signed-in person may see; anything else looks missing."""
    if not g.user: abort(403)
    m = next((m for m in load("metadata/marksheet_index") if m["mid"] == mid), None)
    ok = m and (g.role == "admin" or (g.role == "student" and m["roll"] == g.user["id"])
                or (g.role == "teacher" and m["teacher_id"] == g.user["id"]))
    if not ok: abort(404)
    return m

@app.route("/marksheet/<mid>")
def marksheet(mid):
    m = owned(mid)
    s = next((s for s in load("users/students") if s["id"] == m["roll"]), None) or abort(404)
    return render_template("marksheet.html", m=m, s=s)

@app.route("/marksheet/<mid>/pdf")
def pdf(mid):
    m = owned(mid)
    return send_file(ROOT / m["path"], as_attachment=True, download_name=f"{m['roll']}_{m['code']}.pdf")

@app.route("/teacher")
@need("teacher")
def teacher_home():
    subs = [s for s in load("metadata/subjects") if s["teacher_id"] == g.user["id"]]
    sel = next((s for s in subs if s["sid"] == request.args.get("sid")), None)
    students = [s for s in load("users/students") if sel and s["active"]
                and (s["department"], s["semester"]) == (sel["department"], sel["semester"])]
    mine = [m for m in load("metadata/marksheet_index") if m["teacher_id"] == g.user["id"]]
    return render_template("teacher.html", subs=subs, sel=sel, students=sorted(students, key=lambda s: s["id"]), marks=mine)

@app.route("/teacher/upload/<sid>", methods=["POST"])
@need("teacher")
def upload(sid):
    sub = next((s for s in load("metadata/subjects") if s["sid"] == sid and s["teacher_id"] == g.user["id"]), None) or abort(403)
    f = request.form
    try:
        exam_date = dt.date.fromisoformat(f["date"])
    except ValueError:
        abort(400)
    if f["exam"] not in EXAMS: abort(400)
    index, history, done, bad = load("metadata/marksheet_index"), load("metadata/upload_history"), 0, []
    for s in load("users/students"):
        if not s["active"] or (s["department"], s["semester"]) != (sub["department"], sub["semester"]): continue
        score, file = f.get(f"marks_{s['id']}", "").strip(), request.files.get(f"file_{s['id']}")
        if not score and not (file and file.filename): continue
        try:
            obt = float(score); data = file.read()
            if not (0 <= obt <= sub["max"] and file.filename.lower().endswith(".pdf")
                    and data.startswith(b"%PDF-") and len(data) <= 5 * 1024 * 1024): raise ValueError
        except (ValueError, AttributeError):
            bad.append(s["id"]); continue
        mid = uuid.uuid4().hex
        rel = f"marksheets/{exam_date.year}/{s['id']}/Semester_{sub['semester']}/{mid}.pdf"
        (ROOT / rel).parent.mkdir(parents=True, exist_ok=True)
        (ROOT / rel).write_bytes(data)
        # A re-upload replaces the index entry; the old PDF stays on disk as a backup.
        index = [m for m in index if (m["roll"], m["code"], m["exam"], m["semester"]) != (s["id"], sub["code"], f["exam"], sub["semester"])]
        rec = dict(mid=mid, roll=s["id"], student=s["name"], exam=f["exam"], paper=sub["name"], code=sub["code"],
            teacher=g.user["name"], teacher_id=g.user["id"], date=f["date"], total=sub["max"], obtained=obt,
            grade=grade(obt, sub["max"])[1], department=sub["department"], year=s["year"], semester=sub["semester"], path=rel)
        index.append(rec); history.append({**rec, "uploaded": dt.datetime.now().isoformat(timespec="seconds")}); done += 1
    save("metadata/marksheet_index", index); save("metadata/upload_history", history); log(f"uploaded {done} for {sub['code']}")
    flash(f"Published {done} marksheet(s)." + (f" Skipped {', '.join(bad)}: each needs valid marks and a PDF under 5 MB." if bad else ""))
    return redirect(url_for("teacher_home", sid=sid))

@app.route("/delete/<mid>", methods=["POST"])
def delete(mid):
    m = owned(mid)
    if g.role == "student": abort(403)
    if g.role == "teacher" and not any(s["teacher_id"] == g.user["id"] and s["code"] == m["code"]
            and s["department"] == m["department"] for s in load("metadata/subjects")): abort(403)
    save("metadata/marksheet_index", [x for x in load("metadata/marksheet_index") if x["mid"] != mid])
    log(f"deleted {m['code']} of {m['roll']}"); flash("Marksheet removed.")
    return redirect(url_for(f"{g.role}_home"))

@app.route("/rankers")
def rankers():
    if not g.user: return redirect(url_for("login"))
    q = request.args
    boards = [(k, [r for r in rows if r["rank"] <= 3 and q.get("year", "") in ("", r["year"])])
              for k, rows in results().items()
              if q.get("department", "") in ("", k[0]) and q.get("semester", "") in ("", k[1]) and q.get("exam", "") in ("", k[2])]
    return render_template("rankers.html", boards=boards)

@app.route("/admin")
@need("admin")
def admin_home():
    return render_template("admin.html", students=load("users/students"), teachers=load("users/teachers"),
        subjects=load("metadata/subjects"), marks=load("metadata/marksheet_index"), audit=load("metadata/audit_log")[-20:][::-1])

@app.route("/admin/subject", methods=["POST"])
@need("admin")
def add_subject():
    f, subs = request.form, load("metadata/subjects")
    try:
        s = {k: f[k].strip() for k in ("name", "code", "department", "semester", "teacher_id")}
        s.update(sid=uuid.uuid4().hex, credits=float(f["credits"]), max=float(f["max"]))
        t = next(t for t in load("users/teachers") if t["id"] == s["teacher_id"])
        assert all(s.values()) and s["credits"] > 0 and s["max"] > 0 and t["department"] == s["department"]
        assert not any((x["code"], x["department"], x["semester"]) == (s["code"], s["department"], s["semester"]) for x in subs)
        save("metadata/subjects", subs + [s]); log(f"added subject {s['code']}"); flash("Subject assigned.")
    except (ValueError, StopIteration, AssertionError):
        flash("Check the values: the teacher must exist in that department and the code must be new.")
    return redirect(url_for("admin_home"))

@app.route("/admin/toggle/<role>/<uid>", methods=["POST"])
@need("admin")
def toggle(role, uid):
    if role not in ("student", "teacher"): abort(404)
    users = load(f"users/{role}s")
    for u in users:
        if u["id"] == uid: u["active"] = not u["active"]
    save(f"users/{role}s", users); log(f"toggled {role} {uid}")
    return redirect(url_for("admin_home"))

if __name__ == "__main__":
    app.run(debug=False)
