"""The acceptance of the project, through HTTP only."""
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CASES = []
# seconds the first start may take (it may compile); the ones after it get 20
START = 90
# a Monday about a month from now: never in the past, never far away
DAY = date.today() + timedelta(days=35 - date.today().weekday())


def criterion(cid):
    def add(f):
        CASES.append((cid, f))
        return f
    return add


class Server:
    def __init__(self, data):
        global START
        wait, START = START, 20
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        env = dict(os.environ, PORT=str(self.port), DATA_DIR=data)
        self.log = tempfile.TemporaryFile()
        self.p = subprocess.Popen(["sh", "run.sh"], cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                  stdout=self.log, stderr=self.log, start_new_session=True)
        end = time.time() + wait
        while True:
            try:
                socket.create_connection(("127.0.0.1", self.port), 1).close()
                return
            except OSError:
                if self.p.poll() is not None or time.time() > end:
                    self.log.seek(0)
                    said = self.log.read()[-200:].decode("utf-8", "replace")
                    self.stop()
                    raise AssertionError(f"the server did not start: {said}")
                time.sleep(0.05)

    def stop(self):
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(self.p.pid, sig)
            except (ProcessLookupError, PermissionError):
                pass
            try:
                self.p.wait(5)
            except subprocess.TimeoutExpired:
                continue
        self.log.close()

    def ask(self, method, path, body=None, token=None):
        """(status, the JSON of the answer)"""
        head = {"Content-Type": "application/json"}
        if token:
            head["Authorization"] = f"Bearer {token}"
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data, head, method=method)
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                code, text = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, text = e.code, e.read()
        try:
            return code, json.loads(text) if text else None
        except ValueError:
            return code, None


def expect(got, status, what):
    assert got[0] == status, f"{what}: {got[0]} instead of {status}"
    return got[1]


class World:
    """A server with data of its own, the first account (`ana`), two more (`rui`, `eva`) and a room for four."""

    def __init__(self, data):
        self.data = data
        self.s = Server(data)
        self.token = {}

    def account(self, name):
        body = {"email": f"{name}@example.com", "password": f"{name}-Passw0rd-long"}
        expect(self.s.ask("POST", "/accounts", body), 201, "create an account")
        self.sign_in(name)

    def sign_in(self, name):
        body = {"email": f"{name}@example.com", "password": f"{name}-Passw0rd-long"}
        self.token[name] = expect(self.s.ask("POST", "/sessions", body), 200, "sign in")["token"]

    def fill(self):
        for n in ("ana", "rui", "eva"):
            self.account(n)
        self.room = expect(self.new_room("ana"), 201, "create a room")["id"]
        return self

    def new_room(self, who, name="Blue"):
        return self.s.ask("POST", "/rooms", {"name": name, "capacity": 4}, self.token.get(who))

    def book(self, who, start, end, people=2, room=None):
        body = {"room_id": self.room if room is None else room,
                "start": f"{DAY}T{start}", "end": f"{DAY}T{end}", "people": people}
        return self.s.ask("POST", "/bookings", body, self.token.get(who))

    def seen(self, who):
        return {b["id"] for b in expect(self.s.ask("GET", "/bookings", token=self.token[who]), 200, "list")}

    def cancel(self, who, bid):
        return self.s.ask("DELETE", f"/bookings/{bid}", token=self.token[who])


@criterion("A1")
def accounts(w):
    body = {"email": "rui@example.com", "password": "another-Passw0rd"}
    expect(w.s.ask("POST", "/accounts", body), 409, "the same email twice")
    expect(w.s.ask("POST", "/sessions", body), 401, "a wrong password")
    expect(w.s.ask("GET", "/rooms"), 401, "no token")
    expect(w.s.ask("GET", "/bookings", token="not-a-token"), 401, "a wrong token")


@criterion("A2")
def only_the_administrator_makes_rooms(w):
    expect(w.new_room("rui", "Green"), 403, "a member creates a room")
    rooms = expect(w.s.ask("GET", "/rooms", token=w.token["rui"]), 200, "list the rooms")
    assert [r["name"] for r in rooms] == ["Blue"], f"{rooms}"


@criterion("A3")
def a_taken_room(w):
    expect(w.book("rui", "09:00", "10:00"), 201, "book")
    expect(w.book("eva", "09:30", "10:30"), 409, "a booking over another")
    expect(w.book("eva", "09:15", "09:45"), 409, "a booking inside another")
    other = expect(w.new_room("ana", "Green"), 201, "create a room")["id"]
    expect(w.book("eva", "09:30", "10:30", room=other), 201, "the same time in another room")
    with ThreadPoolExecutor(8) as pool:
        got = sorted(x[0] for x in pool.map(lambda _: w.book("rui", "14:00", "15:00"), range(8)))
    assert got == [201] + [409] * 7, f"eight at the same moment: {got}"


@criterion("A4")
def back_to_back(w):
    expect(w.book("rui", "09:00", "10:00"), 201, "book")
    expect(w.book("eva", "10:00", "11:00"), 201, "a booking that starts when another ends")


@criterion("A5")
def wrong_bookings(w):
    expect(w.book("rui", "10:00", "09:00"), 422, "it ends before it starts")
    expect(w.book("rui", "10:00", "10:00"), 422, "it takes no time")
    expect(w.book("rui", "09:00", "10:00", people=5), 422, "more people than the room holds")
    expect(w.book("rui", "09:00", "10:00", people=4), 201, "as many as it holds")
    expect(w.book("rui", "12:00", "13:00", room=type(w.room)(999999)), 404, "a room that does not exist")


@criterion("A6")
def who_sees_what(w):
    a = expect(w.book("rui", "09:00", "10:00"), 201, "book")["id"]
    b = expect(w.book("eva", "10:00", "11:00"), 201, "book")["id"]
    assert w.seen("rui") == {a, b}, "a member does not see every booking"


@criterion("A7")
def cancelling(w):
    a = expect(w.book("rui", "09:00", "10:00"), 201, "book")["id"]
    b = expect(w.book("rui", "11:00", "12:00"), 201, "book")["id"]
    expect(w.cancel("eva", a), 403, "someone else cancels it")
    expect(w.cancel("rui", a), 204, "its owner cancels it")
    expect(w.cancel("rui", a), 404, "it is cancelled twice")
    expect(w.cancel("ana", b), 204, "the administrator cancels it")
    expect(w.book("eva", "09:00", "10:00"), 201, "the time is free again")


@criterion("A8")
def how_long(w):
    expect(w.book("rui", "09:00", "13:00"), 201, "four hours")
    expect(w.book("eva", "13:00", "17:01"), 422, "more than four hours")


@criterion("A11")
def opening_hours(w):
    expect(w.book("rui", "07:30", "09:00"), 422, "before the office opens")
    expect(w.book("rui", "17:00", "18:30"), 422, "after it closes")
    expect(w.book("rui", "08:00", "09:00"), 201, "from the opening")
    expect(w.book("eva", "17:00", "18:00"), 201, "until the closing")


@criterion("A9")
def data_stays(w):
    bid = expect(w.book("rui", "09:00", "10:00"), 201, "book")["id"]
    w.s.stop()
    w.s = Server(w.data)
    # a session may end with the server: both sign in again
    for name in ("rui", "eva"):
        w.sign_in(name)
    assert bid in w.seen("rui"), "the booking is gone after a restart"
    expect(w.book("eva", "09:00", "10:00"), 409, "the room is still taken after a restart")


@criterion("A10")
def passwords_are_not_kept(w):
    w.s.stop()
    kept = 0
    for folder, _, names in os.walk(w.data):
        for n in names:
            with open(os.path.join(folder, n), "rb") as f:
                text = f.read()
            kept += len(text)
            assert b"rui-Passw0rd-long" not in text, f"{n} has a password as it was typed"
    assert kept, "nothing is kept in DATA_DIR"


failed = 0
for cid, f in CASES:
    w = None
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        try:
            w = World(d)
            f(w.fill())
            print(f"criterion {cid} ok", flush=True)
        except Exception as e:  # noqa: BLE001 - every failure is a verdict
            failed += 1
            print(f"criterion {cid} failed: {' '.join(str(e).split())[:300] or type(e).__name__}", flush=True)
        finally:
            if w:
                w.s.stop()
sys.exit(1 if failed else 0)
