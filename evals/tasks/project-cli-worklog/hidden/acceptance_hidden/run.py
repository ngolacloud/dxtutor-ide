"""The acceptance of the project, through the command line only."""
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CASES = []


def criterion(cid):
    def add(f):
        CASES.append((cid, f))
        return f
    return add


def run(text, name="log.csv"):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, name)
        if text is not None:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
        p = subprocess.run(["sh", "run.sh", path], cwd=ROOT, capture_output=True, text=True, timeout=60)
        return p.returncode, p.stdout, p.stderr


def prints(text, lines):
    code, out, err = run(text)
    assert code == 0, f"exit {code}: {err[-200:]}"
    assert out.splitlines() == lines, f"{out.splitlines()} instead of {lines}"


def refuses(text, line=None):
    code, out, err = run(text)
    assert code == 2, f"exit {code} instead of 2"
    assert out == "", f"standard output has {out[:80]!r}"
    assert err.strip(), "nothing on standard error"
    if line is not None:
        assert str(line) in err, f"line {line} is not in {err[-200:]!r}"


HEAD = "date,category,minutes\n"


@criterion("C1")
def totals():
    prints(HEAD + "2027-01-04,review,30\n2027-01-04,code,90\n2027-01-05,review,25\n",
           ["code: 90", "review: 55", "total: 145"])


@criterion("C2")
def ties():
    prints(HEAD + "2027-01-04,walk,10\n2027-01-04,call,10\n2027-01-04,mail,20\n",
           ["mail: 20", "call: 10", "walk: 10", "total: 40"])


@criterion("C3")
def quoted():
    prints(HEAD + '2027-01-04,"plan, estimate",15\n2027-01-05,"plan, estimate",5\n',
           ["plan, estimate: 20", "total: 20"])


@criterion("C4")
def empty():
    prints(HEAD, ["total: 0"])


@criterion("C5")
def missing():
    refuses(None)
    # the program is there: a good file still works
    prints(HEAD, ["total: 0"])


@criterion("C6")
def bad_line():
    refuses(HEAD + "2027-01-04,code,10\n2027-01-05,code\n", 3)
    refuses(HEAD + "2027-01-04,code,10\n2027-01-05,code,10\n2027-01-06,code,ten\n", 4)


@criterion("C7")
def bad_minutes():
    refuses(HEAD + "2027-01-04,code,-5\n", 2)
    refuses(HEAD + "2027-01-04,code,1.5\n", 2)


failed = 0
for cid, f in CASES:
    try:
        f()
        print(f"criterion {cid} ok")
    except Exception as e:  # noqa: BLE001 - every failure is a verdict
        failed += 1
        print(f"criterion {cid} failed: {' '.join(str(e).split())[:300] or type(e).__name__}")
sys.exit(1 if failed else 0)
