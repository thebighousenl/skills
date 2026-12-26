#!/usr/bin/env python3
"""Tests the version logic and the report of the opencve skill. No network, no browser."""
import datetime
import pathlib
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "skills/in-progress/opencve"))
from opencve import compare, judge, version_key
from report import TEMPLATES, build, css_string, destination, names

for low, high in [("1.9", "1.10"), ("1.0-rc1", "1.0"), ("1.0-beta2", "1.0-rc1"), ("1.0.2", "1.0.2k"), ("9.6", "9.6p1"), ("2.0.0-rc.1", "2.0.1")]:
    assert compare(low, high) < 0 < compare(high, low), (low, high)
assert compare("v1.2", "1.2.0") == compare("1.2+build5", "1.2") == 0
for bad in ("latest", "1.26-alpine", "", "?", "18.6-bookworm"):
    try:
        version_key(bad)
    except ValueError:
        continue
    raise AssertionError(f"{bad!r} must be refused")


def config(cpe="acme:app:*:*", vulnerable=True, **bounds):
    return [{"nodes": [{"cpeMatch": [{"vulnerable": vulnerable, "criteria": f"cpe:2.3:a:{cpe}:*:*:*:*:*:*", **bounds}]}]}]


def verdict(version, configurations):
    return judge(version, ["acme/app"], configurations)[0]


fixed = config(versionStartIncluding="2.0", versionEndExcluding="2.4")
assert verdict("2.3.9", fixed) == "affected"
assert verdict("2.4", fixed) == verdict("1.9", fixed) == "not affected"
assert verdict("2.4", config(versionEndIncluding="2.4")) == "affected"
assert verdict("2.0", config(versionStartExcluding="2.0")) == "not affected"
assert verdict("2.1", config("acme:app:2.1:*")) == "affected"
assert verdict("2.1", config("acme:app:2.1:rc1")) == "not affected"
assert verdict("2.1", config()) == "affected"
assert verdict("2.1", config("acme:app:0.95:src1")) == "not affected"
assert verdict("0.95", config("acme:app:0.95:src1")) == "unknown"
# Never "not affected" without proof
assert verdict("?", fixed) == "unknown"
assert verdict("2.1", []) == verdict("2.1", None) == "unknown"
assert verdict("2.1", config("other:thing:*:*")) == "unknown"
assert verdict("2.1", config(vulnerable=False)) == "unknown"
assert verdict("2.1", config("acme:app:-:*")) == "unknown"
assert verdict("2.1", config(versionEndExcluding="r2024-winter")) == "unknown"
assert judge("1.0", ["node/node.js"], config(r"node:node\.js:*:*"))[0] == "affected"

# Report: text is escaped, a CVE in two products counts once, CVEs are sorted by score
day = datetime.date(2026, 1, 5)
item = {"name": "<b>x", "installed": "1", "fixed_in": None, "where": "a:1", "risk": "r", "recommendation": "d"}
found = {"project": "P", "not_checked": [], "summary": ["<script>"], "products": [
    {**item, "cves": ["CVE-2026-1111", "CVE-2026-2222"]},
    {**item, "cves": ["CVE-2026-2222", {"id": "GHSA-aaaa-bbbb-cccc", "score": None}]}]}
page = build(found, day, "https://cve.example", "me", find_score={"CVE-2026-1111": 5.0, "CVE-2026-2222": 9.8}.get)
assert "3 CVEs</span> found. <span class=hl>1 critical" in page and "5 January 2026" in page
assert "<script>" not in page and "&lt;b&gt;x" in page and "no full fix yet" in page
assert page.index("CVE-2026-2222") < page.index("CVE-2026-1111")
assert 'href="https://cve.example/cve/CVE-2026-1111"' in page and "github.com/advisories/GHSA-aaaa-bbbb-cccc" in page
assert "No CVEs</span> found.</p>" in build({**found, "products": []}, day, "https://cve.example", "me")
assert css_string('a"} </style>') == '"a\\22 \\7d  \\3c \\2f style\\3e "'
try:
    build({**found, "products": [{**item, "cves": ["CVE-x"]}]}, day, "", "", find_score={}.get)
except SystemExit:
    pass
else:
    raise AssertionError("a bad CVE number must stop the report")

# Templates: only thebighouse uses my own instance and footer, and paid fonts stay out of this repo
assert names() == ["blank", "thebighouse", "trimm"]
for name in names():
    page = build(found, day, "https://cve.example", "my footer", name, find_score=lambda _: 5.0)
    own = name == "thebighouse"
    assert ("https://cve.example/cve/CVE-2026-1111" in page) == ("my footer" in page) == own, name
    assert ("https://app.opencve.io/cve/CVE-2026-1111" in page) == (not own), name
    assert ("<img" in page) == (name != "blank"), name
assert not list(TEMPLATES.rglob("*otham*"))

# The report never shows up in Git, and never overwrites an earlier one
with tempfile.TemporaryDirectory() as folder:
    subprocess.run(["git", "init", "-q", folder], check=True)
    pathlib.Path(folder, "sub").mkdir()
    for name in ("2026-01-05.pdf", "2026-01-05-2.pdf"):
        file = destination(f"{folder}/sub", day)
        assert file == pathlib.Path(folder).resolve() / "docs/cve-reports" / name, file
        file.write_text("x")
    status = subprocess.run(["git", "-C", folder, "status", "--porcelain"], capture_output=True, text=True, check=True)
    assert status.stdout == "", status.stdout
    assert pathlib.Path(folder, ".git/info/exclude").read_text().count("cve-reports") == 1
print("ok")
