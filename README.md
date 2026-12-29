# Student Result Management System
Flask app with JSON + PDF file storage, no database.

## Run (Python 3.10+)
    pip install -r requirements.txt
    # Linux/macOS
    export ADMIN_NAME=admin ADMIN_PASSWORD='choose-a-strong-one' SECRET_KEY='long-random-text' INSTITUTE_NAME='My College'
    # Windows PowerShell: $env:ADMIN_NAME="admin"  (same for the others)
    python app.py        # open http://127.0.0.1:5000

## Test accounts and workflow
No accounts or passwords ship with the code; create your own.
1. Register a teacher (e.g. T001, CSE) and students 001-010 (CSE, year 1, semester 1).
2. Sign in as admin and assign Mathematics to T001 (credits 4, max 100). Add every subject of the semester: final results need all of them.
3. Sign in as the teacher, pick the subject, enter marks and attach a PDF per student, publish.
4. Sign in as a student to view and download.

## Storage
storage/users/*.json, storage/metadata/*.json, storage/marksheets/<year>/<roll>/Semester_n/<id>.pdf.
Back up by copying the storage folder. Never put it under a public web directory.

## Grading
Edit GRADES, DEPTS and EXAMS in app.py. CGPA here is the credit-weighted grade point for one semester and exam; match it to your institution's rule.
Percentile = (students below + half of those tied) / cohort size x 100.

## Not yet built
Forgot password/OTP, generated result PDF (ReportLab), CSV export, automatic backup, charts, record deletion for users, login rate limiting, AI features.

## Deployment
Use one process (writes are locked in memory only), serve over HTTPS and set HTTPS=1.
