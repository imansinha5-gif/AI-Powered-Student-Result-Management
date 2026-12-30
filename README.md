# The Result Register (React + Node.js)
Needs Node 20+.

    npm install
    npm run build
    ADMIN_NAME=admin ADMIN_PASSWORD='choose-one' npm start
    # Windows PowerShell:
    # $env:ADMIN_NAME="admin"; $env:ADMIN_PASSWORD="choose-one"; npm start

Open http://localhost:5000. Rebuild after changing anything in src/.

Order: register a teacher and students, admin assigns subjects, teacher publishes marks, students view and download.

Data lives in storage/ (JSON files and PDFs), no database. It is separate from the Flask version's data.
Sessions are kept in memory, so a restart signs everyone out. Set SECRET_KEY, and HTTPS=1 when served over HTTPS.

Not built yet: forgot password/OTP, generated result PDF, CSV export, backups, audit log, login rate limiting, AI features.
