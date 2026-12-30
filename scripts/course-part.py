#!/usr/bin/env python3
"""As unidades de uma parte de um curso, para o provar em várias máquinas ao mesmo tempo (`course-images.yml`).

    python3 scripts/course-part.py courses/odoo 2/3

Escreve um id por linha: uma em cada T unidades, a começar na N. As T partes juntas são o curso inteiro. Recusa um id que
seja o começo de outro, porque `dxt plugin test --only` escolhe pelo começo e provava os dois.
"""
import json
import pathlib
import sys
import tomllib


def units(plugin: pathlib.Path) -> list[str]:
    manifest = json.loads((plugin / "dxtutor-plugin.json").read_text(encoding="utf-8"))
    files = [plugin / c for c in manifest["courses"]]
    return [u["id"] for f in files for u in tomllib.loads(f.read_text(encoding="utf-8"))["unit"]]


def part(ids: list[str], text: str) -> list[str]:
    n, total = (int(x) for x in text.split("/"))
    if not 1 <= n <= total:
        raise SystemExit(f"{text}: the part must be between 1 and {total}")
    for a in ids:
        if any(b != a and b.startswith(a) for b in ids):
            raise SystemExit(f"{a}: another unit starts with this id")
    chosen = ids[n - 1 :: total]
    if not chosen:
        raise SystemExit(f"{text}: no units")
    return chosen


if __name__ == "__main__":
    print("\n".join(part(units(pathlib.Path(sys.argv[1])), sys.argv[2])))
