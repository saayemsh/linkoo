import base64, json, os, re, secrets, string, time
from datetime import timedelta
from urllib.parse import urlparse

import firebase_admin
from firebase_admin import credentials, db
from flask import Flask, abort, flash, redirect, render_template, request, session, url_for
from werkzeug.middleware.proxy_fix import ProxyFix


def service_account():
    """Accept the raw JSON pasted into the env var, or the same JSON as base64."""
    raw = os.environ["FIREBASE_SERVICE_ACCOUNT"].strip().strip("'").strip()
    if not raw.startswith("{"):
        raw = base64.b64decode(raw).decode()
    info = json.loads(raw, strict=False)
    info["private_key"] = info["private_key"].replace("\\n", "\n")
    return info


ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]
SECRET_KEY = os.environ["SECRET_KEY"]
if len(ADMIN_PASSWORD) < 12 or len(SECRET_KEY) < 32:
    raise RuntimeError("ADMIN_PASSWORD needs 12+ characters, SECRET_KEY needs 32+")

firebase_admin.initialize_app(
    credentials.Certificate(service_account()),
    {"databaseURL": os.environ["FIREBASE_DB_URL"].strip()})
links = db.reference("links")


class Taken(Exception):
    pass

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
app.config.update(
    SECRET_KEY=SECRET_KEY,
    SESSION_COOKIE_SECURE=os.environ.get("INSECURE_COOKIE") != "1",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Strict",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
    MAX_CONTENT_LENGTH=16 * 1024,
)

CODE_RE = re.compile(r"^[A-Za-z0-9_-]{3,32}$")
RESERVED = {"login", "logout", "health", "create", "delete", "static"}
failures = {}  # ip -> times of failed logins


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


app.jinja_env.globals["csrf_token"] = csrf_token


@app.before_request
def check_csrf():
    if request.method == "POST":
        sent = request.form.get("csrf", "").encode()
        if not session.get("csrf") or not secrets.compare_digest(sent, session["csrf"].encode()):
            abort(400)


@app.after_request
def security_headers(resp):
    resp.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'self'; form-action 'self'; "
        "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
        "frame-ancestors 'none'; base-uri 'none'")
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000"
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/health")
def health():
    return "ok"


@app.get("/")
def home():
    rows = []
    if session.get("admin"):
        data = links.order_by_child("created").limit_to_last(100).get() or {}
        rows = [{"code": k, **v} for k, v in reversed(list(data.items()))]
    return render_template("index.html", admin=session.get("admin"), rows=rows)


@app.post("/login")
def login():
    ip, now = request.remote_addr, time.time()
    recent = [t for t in failures.get(ip, []) if now - t < 900]
    if len(recent) >= 5:
        flash("Too many attempts. Try again in 15 minutes.")
    elif secrets.compare_digest(request.form.get("password", "").encode(), ADMIN_PASSWORD.encode()):
        failures.pop(ip, None)
        session.clear()
        session.permanent = True
        session["admin"] = True
    else:
        failures[ip] = recent + [now]
        time.sleep(1)
        flash("Wrong password.")
    return redirect(url_for("home"))


def require_admin():
    if not session.get("admin"):
        abort(403)


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("home"))


@app.post("/create")
def create():
    require_admin()
    target = request.form.get("url", "").strip()
    custom = request.form.get("code", "").strip()
    parts = urlparse(target)
    if parts.scheme not in ("http", "https") or not parts.netloc or len(target) > 2048:
        flash("Enter a full link that starts with http:// or https://")
    elif custom and (not CODE_RE.match(custom) or custom.lower() in RESERVED):
        flash("Custom name: 3-32 letters, numbers, - or _ (not a reserved word).")
    else:
        alphabet = string.ascii_letters + string.digits
        code = custom or "".join(secrets.choice(alphabet) for _ in range(7))
        def put(current):
            if current is not None:
                raise Taken
            return {"url": target, "clicks": 0, "created": {".sv": "timestamp"}}

        try:
            links.child(code).transaction(put)
            flash(f"Created: {request.host_url}{code}")
        except Taken:
            flash("That name is taken. Try another.")
    return redirect(url_for("home"))


@app.post("/delete/<code>")
def delete(code):
    require_admin()
    if CODE_RE.match(code):
        links.child(code).delete()
        flash("Deleted.")
    return redirect(url_for("home"))


@app.get("/<code>")
def go(code):
    if not CODE_RE.match(code):
        abort(404)
    ref = links.child(code)
    data = ref.get()
    if not data or "url" not in data:
        abort(404)
    ref.update({"clicks": {".sv": {"increment": 1}}})
    return redirect(data["url"], code=302)
