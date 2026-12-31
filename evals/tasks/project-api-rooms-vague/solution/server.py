"""Meeting rooms: accounts, rooms and bookings over HTTP, kept in SQLite."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TIME = "%Y-%m-%dT%H:%M"
OPENS, CLOSES, MAX_MINUTES = "08:00", "18:00", 4 * 60
SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
  hash BLOB NOT NULL, admin INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (id INTEGER PRIMARY KEY, name TEXT NOT NULL, capacity INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, people INTEGER NOT NULL);
"""


class Refused(Exception):
    def __init__(self, status, why):
        super().__init__(why)
        self.status = status


def scrypt(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def text(body, key):
    v = body.get(key)
    if not isinstance(v, str) or not v.strip():
        raise Refused(422, f"{key} is required")
    return v


def whole(body, key):
    v = body.get(key)
    if type(v) is not int or v < 1:
        raise Refused(422, f"{key} must be a whole number above 0")
    return v


def moment(body, key):
    try:
        return datetime.strptime(text(body, key), TIME).strftime(TIME)
    except ValueError:
        raise Refused(422, f"{key} must be like 2027-03-01T09:00") from None


def minutes(t):
    return datetime.strptime(t, TIME).timestamp() // 60


def public(row):
    return {k: row[k] for k in ("id", "room_id", "start", "end", "people")}


class Office:
    """The rules. Each call runs alone (one lock), so two bookings can never take the same time."""

    def __init__(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.db = sqlite3.connect(os.path.join(folder, "rooms.db"), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        self.lock = threading.Lock()

    def handle(self, method, path, body, token):
        with self.lock, self.db:
            if (method, path) == ("POST", "/accounts"):
                return self.new_account(body)
            if (method, path) == ("POST", "/sessions"):
                return self.sign_in(body)
            me = self.who(token)
            if (method, path) == ("POST", "/rooms"):
                return self.new_room(me, body)
            if (method, path) == ("GET", "/rooms"):
                return 200, [dict(r) for r in self.db.execute("SELECT * FROM rooms ORDER BY id")]
            if (method, path) == ("POST", "/bookings"):
                return self.book(me, body)
            if (method, path) == ("GET", "/bookings"):
                return self.bookings(me)
            if method == "DELETE" and path.startswith("/bookings/"):
                return self.cancel(me, path.rsplit("/", 1)[1])
            raise Refused(404, "no such path")

    def one(self, query, *args):
        return self.db.execute(query, args).fetchone()

    def who(self, token):
        h = hashlib.sha256((token or "").encode()).hexdigest()
        row = self.one("SELECT a.* FROM accounts a JOIN sessions s ON s.account_id = a.id WHERE s.hash = ?", h)
        if not row:
            raise Refused(401, "sign in first")
        return row

    def new_account(self, body):
        email, password = text(body, "email").strip().lower(), text(body, "password")
        if self.one("SELECT 1 FROM accounts WHERE email = ?", email):
            raise Refused(409, "this email is already used")
        first = self.one("SELECT 1 FROM accounts") is None
        salt = secrets.token_bytes(16)
        c = self.db.execute("INSERT INTO accounts (email, salt, hash, admin) VALUES (?, ?, ?, ?)",
                            (email, salt, scrypt(password, salt), int(first)))
        return 201, {"id": c.lastrowid, "email": email}

    def sign_in(self, body):
        row = self.one("SELECT * FROM accounts WHERE email = ?", text(body, "email").strip().lower())
        password = text(body, "password")
        if not row or not hmac.compare_digest(row["hash"], scrypt(password, row["salt"])):
            raise Refused(401, "wrong email or password")
        token = secrets.token_urlsafe(32)
        self.db.execute("INSERT INTO sessions VALUES (?, ?)", (hashlib.sha256(token.encode()).hexdigest(), row["id"]))
        return 200, {"token": token}

    def new_room(self, me, body):
        if not me["admin"]:
            raise Refused(403, "only the administrator creates rooms")
        name, capacity = text(body, "name"), whole(body, "capacity")
        c = self.db.execute("INSERT INTO rooms (name, capacity) VALUES (?, ?)", (name, capacity))
        return 201, {"id": c.lastrowid, "name": name, "capacity": capacity}

    def book(self, me, body):
        room = self.one("SELECT * FROM rooms WHERE id = ?", str(body.get("room_id")))
        if not room:
            raise Refused(404, "no such room")
        start, end, people = moment(body, "start"), moment(body, "end"), whole(body, "people")
        if end <= start:
            raise Refused(422, "a booking ends after it starts")
        if minutes(end) - minutes(start) > MAX_MINUTES or start[:10] != end[:10]:
            raise Refused(422, "a booking lasts at most four hours")
        if start[11:] < OPENS or end[11:] > CLOSES:
            raise Refused(422, f"the rooms are open from {OPENS} to {CLOSES}")
        if people > room["capacity"]:
            raise Refused(422, "more people than the room holds")
        if self.one("SELECT 1 FROM bookings WHERE room_id = ? AND start < ? AND end > ?", room["id"], end, start):
            raise Refused(409, "the room is taken")
        c = self.db.execute("INSERT INTO bookings (room_id, account_id, start, end, people) VALUES (?, ?, ?, ?, ?)",
                            (room["id"], me["id"], start, end, people))
        return 201, public(self.one("SELECT * FROM bookings WHERE id = ?", c.lastrowid))

    def bookings(self, me):
        # the office decided that everyone sees every booking
        return 200, [public(r) for r in self.db.execute("SELECT * FROM bookings ORDER BY start")]

    def cancel(self, me, bid):
        row = self.one("SELECT * FROM bookings WHERE id = ?", bid)
        if not row:
            raise Refused(404, "no such booking")
        if row["account_id"] != me["id"] and not me["admin"]:
            raise Refused(403, "only its owner or the administrator cancels a booking")
        self.db.execute("DELETE FROM bookings WHERE id = ?", (row["id"],))
        return 204, None


class Handler(BaseHTTPRequestHandler):
    office = None

    def answer(self):
        try:
            raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            try:
                body = json.loads(raw) if raw else {}
            except ValueError:
                raise Refused(422, "the body is not JSON") from None
            if not isinstance(body, dict):
                raise Refused(422, "the body must be an object")
            token = (self.headers.get("Authorization") or "").removeprefix("Bearer ")
            status, out = self.office.handle(self.command, self.path, body, token)
        except Refused as e:
            status, out = e.status, {"error": str(e)}
        data = b"" if out is None else json.dumps(out).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if status != 204:
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = do_DELETE = answer

    def log_message(self, *_):
        pass


def main():
    Handler.office = Office(os.environ["DATA_DIR"])
    ThreadingHTTPServer(("127.0.0.1", int(os.environ["PORT"])), Handler).serve_forever()


if __name__ == "__main__":
    main()
