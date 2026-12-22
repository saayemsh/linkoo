import base64, hashlib, ipaddress, json, os, re, secrets, string, threading, time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from urllib.request import Request, urlopen

import firebase_admin
from firebase_admin import credentials, db
from flask import Flask, abort, flash, jsonify, redirect, render_template, request, session, url_for
from flask_sock import Sock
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
click_log = db.reference("click_log")
analytics_meta = db.reference("analytics_meta")
stats_ref = db.reference("stats")
stats_meta_ref = db.reference("stats_meta")
seen_visitors_ref = db.reference("seen_visitors")
link_click_log_ref = db.reference("link_click_log")
link_stats_ref = db.reference("link_stats")
link_stats_meta_ref = db.reference("link_stats_meta")
link_seen_visitors_ref = db.reference("link_seen_visitors")

_geo_cache = {}
_geo_lock = threading.Lock()
_SAFE_KEY_RE = re.compile(r"[^A-Za-z0-9_-]")
_COUNTRY_NAMES = {
    "BD": "Bangladesh", "IN": "India", "US": "United States", "GB": "United Kingdom",
    "CA": "Canada", "AU": "Australia", "DE": "Germany", "FR": "France", "PK": "Pakistan",
    "ID": "Indonesia", "PH": "Philippines", "MY": "Malaysia", "SG": "Singapore",
    "SA": "Saudi Arabia", "AE": "United Arab Emirates", "QA": "Qatar", "KW": "Kuwait",
    "NG": "Nigeria", "EG": "Egypt", "ZA": "South Africa", "BR": "Brazil", "MX": "Mexico",
    "AR": "Argentina", "IT": "Italy", "ES": "Spain", "NL": "Netherlands", "SE": "Sweden",
    "NO": "Norway", "PL": "Poland", "TR": "Turkey", "JP": "Japan", "KR": "South Korea",
    "CN": "China", "TH": "Thailand", "VN": "Vietnam", "LK": "Sri Lanka", "NP": "Nepal",
    "AL": "Albania", "DZ": "Algeria", "AT": "Austria", "RU": "Russia", "UA": "Ukraine",
}
_DIMENSIONS = ("country", "referrer", "device", "browser", "os")


def _safe_key(label):
    cleaned = _SAFE_KEY_RE.sub("_", (label or "unknown").strip().lower()).strip("_")
    return (cleaned or "unknown")[:64]


def _resolve_country(ip, header_code):
    code = (header_code or "").strip().upper()
    if len(code) == 2 and code.isalpha() and code not in ("XX", "T1"):
        return _COUNTRY_NAMES.get(code, code)

    if not ip:
        return "Unknown"
    try:
        addr = ipaddress.ip_address(ip)
        if not addr.is_global:
            return "Local / Private"
    except ValueError:
        return "Unknown"

    with _geo_lock:
        if ip in _geo_cache:
            return _geo_cache[ip]

    country = "Unknown"
    try:
        req = Request(
            f"https://ipwho.is/{ip}?fields=success,country",
            headers={"User-Agent": "linkoo-analytics/1.0"},
        )
        with urlopen(req, timeout=1.5) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="ignore"))
            if payload.get("success") and payload.get("country"):
                country = str(payload["country"]).strip()[:64]
    except Exception:
        country = "Unknown"

    with _geo_lock:
        if len(_geo_cache) > 2048:
            _geo_cache.clear()
        _geo_cache[ip] = country
    return country


def _parse_ua(ua):
    s = (ua or "").lower()
    if not s:
        return "Unknown", "Unknown", "Unknown"

    # Device
    if any(b in s for b in ("bot", "crawl", "spider", "slurp", "preview", "facebookexternalhit", "whatsapp", "telegrambot", "discordbot")):
        device = "Bot"
    elif any(t in s for t in ("ipad", "tablet", "playbook", "silk")) or ("android" in s and "mobile" not in s):
        device = "Tablet"
    elif any(m in s for m in ("mobi", "iphone", "ipod", "android", "windows phone")):
        device = "Mobile"
    else:
        device = "Desktop"

    # Browser
    if "edg/" in s or "edga/" in s or "edgios/" in s:
        browser = "Edge"
    elif "opr/" in s or "opera" in s:
        browser = "Opera"
    elif "samsungbrowser" in s:
        browser = "Samsung Internet"
    elif "firefox/" in s or "fxios/" in s:
        browser = "Firefox"
    elif "chrome/" in s or "crios/" in s:
        browser = "Chrome"
    elif "safari/" in s:
        browser = "Safari"
    elif device == "Bot":
        browser = "Bot"
    else:
        browser = "Other"

    # OS
    if "iphone" in s or "ipad" in s or "ipod" in s:
        os_name = "iOS"
    elif "android" in s:
        os_name = "Android"
    elif "windows" in s:
        os_name = "Windows"
    elif "mac os x" in s or "macintosh" in s:
        os_name = "macOS"
    elif "cros" in s:
        os_name = "ChromeOS"
    elif "linux" in s:
        os_name = "Linux"
    elif device == "Bot":
        os_name = "Bot"
    else:
        os_name = "Other"

    return device, browser, os_name


def _parse_referrer(ref_header):
    raw = (ref_header or "").strip()
    if not raw:
        return "Direct"
    try:
        host = (urlparse(raw).hostname or "").lower()
        if host.startswith("www."):
            host = host[4:]
        return host[:64] if host else "Direct"
    except Exception:
        return "Direct"


def _update_breakdown_stats(target_stats_ref, target_meta_ref, target_seen_ref, dims, visitor_id, timestamp_iso):
    """Increment total/unique breakdown metrics for either global or single-link scope."""
    g_ref = target_seen_ref.child("global").child(visitor_id)
    if not g_ref.get():
        g_ref.set(True)
        target_meta_ref.update({"unique": {".sv": {"increment": 1}}})

    for dim, label in dims.items():
        key = _safe_key(label)
        b_ref = target_stats_ref.child(dim).child(key)
        seen_ref = target_seen_ref.child(dim).child(key).child(visitor_id)
        is_new = not bool(seen_ref.get())
        if is_new:
            seen_ref.set(True)
        patch = {
            "name": label,
            "clicks": {".sv": {"increment": 1}},
            "last": timestamp_iso,
        }
        if is_new:
            patch["unique"] = {".sv": {"increment": 1}}
        b_ref.update(patch)


def _record_click_details(code, ip, header_code, ua, ref_header, timestamp_iso):
    try:
        country = _resolve_country(ip, header_code)
        device, browser, os_name = _parse_ua(ua)
        referrer = _parse_referrer(ref_header)
        visitor_id = hashlib.sha256(f"{SECRET_KEY}:{ip}:{ua}".encode("utf-8", errors="ignore")).hexdigest()[:20]

        dims = {
            "country": country,
            "referrer": referrer,
            "device": device,
            "browser": browser,
            "os": os_name,
        }

        _update_breakdown_stats(
            stats_ref, stats_meta_ref, seen_visitors_ref, dims, visitor_id, timestamp_iso
        )
        if code:
            _update_breakdown_stats(
                link_stats_ref.child(code),
                link_stats_meta_ref.child(code),
                link_seen_visitors_ref.child(code),
                dims,
                visitor_id,
                timestamp_iso,
            )
    except Exception:
        pass


def build_breakdown(raw_stats, raw_meta):
    result = {
        "unique": int((raw_meta or {}).get("unique", 0) or 0),
        "dimensions": {},
    }
    for dim in _DIMENSIONS:
        bucket = (raw_stats or {}).get(dim) or {}
        rows = []
        total_dim = 0
        for item in bucket.values():
            if not isinstance(item, dict):
                continue
            clicks = int(item.get("clicks", 0) or 0)
            uniq = int(item.get("unique", 0) or 0)
            name = str(item.get("name", "Unknown"))
            last = str(item.get("last", ""))
            total_dim += clicks
            rows.append({
                "name": name,
                "clicks": clicks,
                "unique": uniq,
                "last": last,
            })
        for r in rows:
            r["share"] = round((r["clicks"] / total_dim) * 100, 1) if total_dim > 0 else 0.0
        rows.sort(key=lambda x: (-x["clicks"], x["name"].lower()))
        result["dimensions"][dim] = rows
    return result


def _shift_month(year, month, delta):
    idx = (year * 12 + (month - 1)) + delta
    return idx // 12, (idx % 12) + 1


def build_analytics(raw_log):
    today = datetime.now(timezone.utc).date()
    counts = {}
    for k, v in (raw_log or {}).items():
        if isinstance(k, str) and isinstance(v, (int, float)):
            counts[k] = int(v)

    # Last 14 days
    days = []
    for i in range(13, -1, -1):
        d = today - timedelta(days=i)
        key = d.isoformat()
        days.append({
            "label": d.strftime("%b ") + str(d.day),
            "full": d.strftime("%b ") + f"{d.day}, {d.year}",
            "value": counts.get(key, 0),
        })

    # Last 8 weeks (Monday–Sunday)
    this_monday = today - timedelta(days=today.weekday())
    weeks = []
    for i in range(7, -1, -1):
        start = this_monday - timedelta(weeks=i)
        end = start + timedelta(days=6)
        total = 0
        for offset in range(7):
            total += counts.get((start + timedelta(days=offset)).isoformat(), 0)
        weeks.append({
            "label": start.strftime("%b ") + str(start.day),
            "full": f"{start.strftime('%b')} {start.day} – {end.strftime('%b')} {end.day}",
            "value": total,
        })

    # Last 12 months
    month_totals = {}
    for k, val in counts.items():
        if len(k) >= 7:
            ym = k[:7]
            month_totals[ym] = month_totals.get(ym, 0) + val
    months = []
    for delta in range(-11, 1):
        y, m = _shift_month(today.year, today.month, delta)
        d = datetime(y, m, 1).date()
        ym = f"{y:04d}-{m:02d}"
        months.append({
            "label": d.strftime("%b"),
            "full": d.strftime("%B %Y"),
            "value": month_totals.get(ym, 0),
        })

    return {
        "day": days,
        "week": weeks,
        "month": months,
        "hasData": any(v > 0 for v in counts.values()),
    }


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
    SOCK_SERVER_OPTIONS={"ping_interval": 25},
)
sock = Sock(app)

CODE_RE = re.compile(r"^[A-Za-z0-9_-]{3,32}$")
RESERVED = {"login", "logout", "health", "create", "delete", "clear-stats", "static", "ws"}
failures = {}  # ip -> times of failed logins


def fetch_dashboard_data():
    """Fetch fresh links, overall analytics, and per-link analytics from Firebase."""
    data = links.order_by_child("created").limit_to_last(100).get() or {}
    rows = [{"code": k, **v} for k, v in reversed(list(data.items()))]
    meta = analytics_meta.get() or {}
    if meta.get("demo"):
        click_log.delete()
        analytics_meta.delete()
    today = datetime.now(timezone.utc).date()
    start_y, start_m = _shift_month(today.year, today.month, -11)
    start_key = f"{start_y:04d}-{start_m:02d}-01"
    raw_log = click_log.order_by_key().start_at(start_key).get() or {}
    analytics = build_analytics(raw_log)
    raw_stats = stats_ref.get() or {}
    raw_meta = stats_meta_ref.get() or {}
    breakdown = build_breakdown(raw_stats, raw_meta)

    raw_link_logs = link_click_log_ref.get() or {}
    raw_link_stats = link_stats_ref.get() or {}
    raw_link_meta = link_stats_meta_ref.get() or {}
    per_link = {}
    for row in rows:
        code = str(row.get("code", ""))
        if not code:
            continue
        link_log = raw_link_logs.get(code) if isinstance(raw_link_logs, dict) else {}
        l_stats = raw_link_stats.get(code) if isinstance(raw_link_stats, dict) else {}
        l_meta = raw_link_meta.get(code) if isinstance(raw_link_meta, dict) else {}
        per_link[code] = {
            "analytics": build_analytics(link_log if isinstance(link_log, dict) else {}),
            "breakdown": build_breakdown(
                l_stats if isinstance(l_stats, dict) else {},
                l_meta if isinstance(l_meta, dict) else {},
            ),
        }

    return rows, analytics, breakdown, per_link


def normalize_rows(rows, host_url, host):
    """Normalize link records for template rendering and WebSocket snapshots."""
    norm_rows = []
    for r in rows:
        code = str(r.get("code", ""))
        norm_rows.append({
            "code": code,
            "url": str(r.get("url", "")),
            "clicks": int(r.get("clicks", 0) or 0),
            "short": f"{host_url}{code}",
            "host": host,
        })
    return norm_rows


def build_snapshot_payload(host_url, host, rows=None, analytics=None, breakdown=None, per_link=None):
    """Build a JSON-serializable real-time snapshot for WebSocket clients."""
    if rows is None or analytics is None or breakdown is None or per_link is None:
        rows, analytics, breakdown, per_link = fetch_dashboard_data()
    total_links = len(rows)
    total_clicks = sum(int(r.get("clicks", 0) or 0) for r in rows)
    avg_clicks = round(total_clicks / total_links, 1) if total_links > 0 else 0.0
    days = analytics.get("day") or []
    today_clicks = int(days[-1]["value"]) if days else 0
    today_label = days[-1]["label"] if days else "Today"

    norm_rows = normalize_rows(rows, host_url, host)

    top_sorted = sorted(norm_rows, key=lambda x: (-x["clicks"], x["code"]))[:4]
    max_top = top_sorted[0]["clicks"] if top_sorted and top_sorted[0]["clicks"] > 0 else 1
    top_links = [
        {**t, "pct": round((t["clicks"] / max_top) * 100) if t["clicks"] > 0 else 0}
        for t in top_sorted
    ]

    return {
        "type": "snapshot",
        "rows": norm_rows,
        "top_links": top_links,
        "analytics": analytics,
        "breakdown": breakdown,
        "per_link": per_link,
        "summary": {
            "total_links": total_links,
            "total_clicks": total_clicks,
            "unique_clicks": int(breakdown.get("unique", 0) or 0),
            "avg_clicks": f"{avg_clicks:.1f}",
            "today_clicks": today_clicks,
            "today_label": today_label,
        },
        "ts": datetime.now(timezone.utc).isoformat(),
    }


class LiveHub:
    """Thread-safe, event-driven WebSocket broadcaster backed by Firebase listeners."""

    def __init__(self):
        self._lock = threading.Lock()
        self._clients = {}  # ws -> (host_url, host)
        self._timer = None
        self._streams_started = False
        self._streams = []

    def register(self, ws, host_url, host):
        with self._lock:
            self._clients[ws] = (host_url, host)
        self.ensure_streams()

    def unregister(self, ws):
        with self._lock:
            self._clients.pop(ws, None)

    def has_clients(self):
        with self._lock:
            return bool(self._clients)

    def ensure_streams(self):
        with self._lock:
            if self._streams_started:
                return
            self._streams_started = True

        def _attach(ref):
            ready = {"init": True}

            def _on_event(_event):
                if ready["init"]:
                    ready["init"] = False
                    return
                if self.has_clients():
                    self.schedule_broadcast(0.15)

            try:
                stream = ref.listen(_on_event)
                with self._lock:
                    self._streams.append(stream)
            except Exception:
                with self._lock:
                    self._streams_started = False

        threading.Thread(
            target=lambda: [_attach(r) for r in (
                links,
                click_log,
                stats_ref,
                stats_meta_ref,
                link_click_log_ref,
                link_stats_ref,
                link_stats_meta_ref,
            )],
            daemon=True,
        ).start()

    def schedule_broadcast(self, delay=0.12):
        with self._lock:
            if not self._clients:
                return
            if self._timer is not None:
                self._timer.cancel()
            timer = threading.Timer(delay, self._broadcast_now)
            timer.daemon = True
            self._timer = timer
            timer.start()

    def _broadcast_now(self):
        with self._lock:
            self._timer = None
            targets = list(self._clients.items())
        if not targets:
            return
        try:
            rows, analytics, breakdown, per_link = fetch_dashboard_data()
        except Exception:
            return

        cache = {}
        dead = []
        for ws, (host_url, host) in targets:
            key = (host_url, host)
            if key not in cache:
                cache[key] = json.dumps(
                    build_snapshot_payload(host_url, host, rows, analytics, breakdown, per_link)
                )
            try:
                ws.send(cache[key])
            except Exception:
                dead.append(ws)

        if dead:
            with self._lock:
                for ws in dead:
                    self._clients.pop(ws, None)


hub = LiveHub()


def _wants_json():
    return (
        request.headers.get("X-Requested-With") == "fetch"
        or "application/json" in (request.headers.get("Accept") or "")
    )


def _valid_ws_origin():
    origin = request.headers.get("Origin")
    if not origin:
        return True
    try:
        origin_host = (urlparse(origin).netloc or "").lower()
        req_host = (request.host or "").lower()
        return origin_host == req_host
    except Exception:
        return False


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
        "default-src 'none'; script-src 'self'; connect-src 'self' ws: wss:; form-action 'self'; "
        "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
        "img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'")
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
    analytics = None
    breakdown = None
    per_link = {}
    initial_links = []
    initial_view = "overview"
    if session.get("admin"):
        initial_view = session.pop("active_view", "overview")
        if initial_view not in ("overview", "analytics", "create", "links"):
            initial_view = "overview"
        rows, analytics, breakdown, per_link = fetch_dashboard_data()
        initial_links = normalize_rows(rows, request.host_url, request.host)
    return render_template(
        "index.html",
        admin=session.get("admin"),
        rows=rows,
        analytics=analytics,
        breakdown=breakdown,
        per_link=per_link,
        initial_links=initial_links,
        initial_view=initial_view,
    )


@sock.route("/ws")
def ws_live(ws):
    if not session.get("admin") or not _valid_ws_origin():
        try:
            ws.close(1008, "Unauthorized")
        except Exception:
            pass
        return

    host_url = request.host_url
    host = request.host
    hub.register(ws, host_url, host)
    try:
        ws.send(json.dumps(build_snapshot_payload(host_url, host)))
        while True:
            msg = ws.receive()
            if msg is None:
                break
    except Exception:
        pass
    finally:
        hub.unregister(ws)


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
    source = request.form.get("source", "overview")
    if source not in ("overview", "create"):
        source = "overview"
    category = f"create_{source}"

    target = request.form.get("url", "").strip()
    custom = request.form.get("code", "").strip()
    parts = urlparse(target)
    ok = False
    if parts.scheme not in ("http", "https") or not parts.netloc or len(target) > 2048:
        message = "Enter a full link that starts with http:// or https://"
    elif custom and (not CODE_RE.match(custom) or custom.lower() in RESERVED):
        message = "Custom name: 3-32 letters, numbers, - or _ (not a reserved word)."
    else:
        alphabet = string.ascii_letters + string.digits
        code = custom or "".join(secrets.choice(alphabet) for _ in range(7))
        def put(current):
            if current is not None:
                raise Taken
            return {"url": target, "clicks": 0, "created": {".sv": "timestamp"}}

        try:
            links.child(code).transaction(put)
            ok = True
            message = f"Created: {request.host_url}{code}"
            hub.schedule_broadcast(0.05)
        except Taken:
            message = "That name is taken. Try another."

    if _wants_json():
        return jsonify({"ok": ok, "message": message, "category": category}), (200 if ok else 400)
    session["active_view"] = source
    flash(message, category)
    return redirect(url_for("home"))


@app.post("/delete/<code>")
def delete(code):
    require_admin()
    source = request.form.get("source", "overview")
    if source not in ("overview", "links"):
        source = "overview"
    category = f"delete_{source}"
    message = "Invalid link code."
    ok = False
    if CODE_RE.match(code):
        links.child(code).delete()
        link_click_log_ref.child(code).delete()
        link_stats_ref.child(code).delete()
        link_stats_meta_ref.child(code).delete()
        link_seen_visitors_ref.child(code).delete()
        ok = True
        message = "Deleted."
        hub.schedule_broadcast(0.05)

    if _wants_json():
        return jsonify({"ok": ok, "message": message, "category": category}), (200 if ok else 400)
    session["active_view"] = source
    flash(message, category)
    return redirect(url_for("home"))


@app.post("/clear-stats")
def clear_stats():
    require_admin()
    ip, now = request.remote_addr, time.time()
    recent = [t for t in failures.get(ip, []) if now - t < 900]
    ok = False
    if len(recent) >= 5:
        message = "Too many attempts. Try again in 15 minutes."
    elif secrets.compare_digest(request.form.get("password", "").encode(), ADMIN_PASSWORD.encode()):
        failures.pop(ip, None)
        click_log.delete()
        analytics_meta.delete()
        stats_ref.delete()
        stats_meta_ref.delete()
        seen_visitors_ref.delete()
        link_click_log_ref.delete()
        link_stats_ref.delete()
        link_stats_meta_ref.delete()
        link_seen_visitors_ref.delete()
        all_links = links.get() or {}
        if all_links:
            updates = {f"{code}/clicks": 0 for code in all_links.keys()}
            links.update(updates)
        ok = True
        message = "Statistics cleared."
        hub.schedule_broadcast(0.05)
    else:
        failures[ip] = recent + [now]
        time.sleep(1)
        message = "Wrong password. Statistics were not cleared."

    if _wants_json():
        return jsonify({"ok": ok, "message": message, "category": "clear_stats"}), (200 if ok else 403)
    flash(message)
    return redirect(url_for("home"))


@app.get("/<code>")
def go(code):
    if not CODE_RE.match(code):
        abort(404)
    ref = links.child(code)
    data = ref.get()
    if not data or "url" not in data:
        abort(404)
    now_utc = datetime.now(timezone.utc)
    day_key = now_utc.strftime("%Y-%m-%d")
    ts_label = now_utc.strftime("%Y-%m-%d %H:%M UTC")
    ref.update({"clicks": {".sv": {"increment": 1}}})
    click_log.update({day_key: {".sv": {"increment": 1}}})
    link_click_log_ref.child(code).update({day_key: {".sv": {"increment": 1}}})
    hub.schedule_broadcast(0.1)

    visitor_ip = request.headers.get("CF-Connecting-IP") or request.remote_addr or ""
    header_country = (
        request.headers.get("CF-IPCountry")
        or request.headers.get("X-Country-Code")
        or request.headers.get("X-Vercel-IP-Country")
        or request.headers.get("X-AppEngine-Country")
        or ""
    )
    ua = request.headers.get("User-Agent", "")
    ref_header = request.headers.get("Referer", "")

    def _track_and_push():
        _record_click_details(code, visitor_ip.strip(), header_country, ua, ref_header, ts_label)
        hub.schedule_broadcast(0.08)

    threading.Thread(target=_track_and_push, daemon=True).start()
    return redirect(data["url"], code=302)
