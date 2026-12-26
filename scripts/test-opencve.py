#!/usr/bin/env python3
"""Tests the version logic and the report of the opencve skill. No network, no browser."""
import datetime
import json
import pathlib
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "skills/in-progress/opencve"))
from libraries import EXCEPTIONS, comparable, names_of
from opencve import compare, judge, judge_record, version_key, withdrawn
from report import TEMPLATES, build, changes, contradicted, css_string, destination, differences, forgotten, latest, load, names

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

# The official CVE record, for a CVE without a usable range in OpenCVE
def record(version, versions, packages=(), default="unaffected", **entry):
    entry = {"vendor": "acme", "product": "app", "defaultStatus": default, "versions": versions, **entry}
    other = {"vendor": "Red Hat", "product": "RHEL", "packageName": "app-core", "defaultStatus": "affected", "versions": []}
    return judge_record(version, ["acme/app"], packages, {"containers": {"cna": {"affected": [entry]}, "adp": [{"affected": [other]}]}})[0]


bad = lambda version, **bounds: {"version": version, "status": "affected", **bounds}
assert record("2.18.11", [bad("2.10.0", lessThan="2.18.12"), {"version": "2.18.12", "status": "unaffected"}]) == "affected"
assert record("2.18.12", [bad("2.10.0", lessThan="2.18.12")]) == "not affected"
assert record("4.9", [bad("4.0", lessThan="4.*")]) == record("1.0", [bad("0", lessThan="*")]) == "affected"
assert record("5.0", [bad("4.0", lessThan="4.*")]) == "not affected"
assert record("2.5", [bad(">= 2.0, < 3.1")]) == record("5.1.40", [bad("5.1.41 and earlier")]) == "affected"
assert record("20.11.1", [bad("20.19.6", lessThanOrEqual="20.19.6")]) == record("4.7.2", [bad("4.13.0")]) == "unknown"
assert record("20.11.1", [bad("22.1.0")]) == "not affected"
assert record("1.0", [bad("n/a")]) == record("1.0", []) == record("1.0", [bad("1.0")], product="other") == "unknown"
core = {"com.acme:app-core-jakarta"}
assert record("1.5", [bad("1.0", lessThan="2.0")], core, packageName="com.acme:app-core") == "affected"
assert record("1.5", [bad("1.0", lessThan="2.0")], core, packageName="com.acme:app-server") == "unknown"  # not installed

for text in ("This CVE ID has been rejected or withdrawn by its CVE Numbering Authority.", "Rejected reason: duplicate", "** REJECT ** Do not use", "This Record was REJECTED after determining it is not in compliance"):
    assert withdrawn({"description": text}), text
assert not withdrawn({"description": "The server accepts requests that must be rejected"}) and not withdrawn({"description": None})

# Libraries: the same package always gets the same OpenCVE names
products = {"apache": ["commons_lang", "commons_io", "tika", "http_server"], "java-json-tools": ["json-patch", "jackson-coreutils"]}
for package, expected in {
    "org.apache.commons:commons-lang3": ("apache/commons_lang",),
    "org.apache.tika:tika-parser-pdf-module": ("apache/tika",),
    "com.github.java-json-tools:json-patch": ("java-json-tools/json-patch",),
    "org.apache.commons:commons-csv": (),
    "org.jboss.logging:jboss-logging": (),
    "org.postgresql:postgresql": ("postgresql/postgresql_jdbc_driver", "pgjdbc/pgjdbc"),
}.items():
    assert names_of(package, products) == expected, package
assert all("/" in name for names_ in EXCEPTIONS.values() for name in names_)
assert [comparable(v) for v in ("2.4.1-acme", "7.74.1.Final", "6.4-sp1", "", "unknown")] == ["2.4.1", "7.74.1", "6.4-sp1", "?", "?"]

# Report: text is escaped, a CVE in two products counts once, CVEs are sorted by score
day = datetime.date(2026, 1, 5)
item = {"name": "<b>x", "installed": "1", "fixed_in": None, "where": "a:1", "risk": "r", "recommendation": "d", "unclear": [], "not_used": []}
found = {"project": "P", "not_checked": [], "excluded": [], "summary": ["<script>"], "products": [
    {**item, "used": ["CVE-2026-1111", "CVE-2026-2222"]},
    {**item, "used": [], "not_used": ["CVE-2026-2222", {"id": "GHSA-aaaa-bbbb-cccc", "score": None}]}]}
page = build(found, day, "https://cve.example", "me", find_score={"CVE-2026-1111": 5.0, "CVE-2026-2222": 9.8}.get)
assert "3 CVEs</span> found. <span class=hl>1 critical" in page and "5 January 2026" in page
assert "<span class=hl>2</span> used here, <span class=hl>1</span> not used here." in page  # used once is used
assert "<script>" not in page and "&lt;b&gt;x" in page and "no full fix yet" in page
assert page.index("CVE-2026-2222") < page.index("CVE-2026-1111")
assert 'href="https://cve.example/cve/CVE-2026-1111"' in page and "github.com/advisories/GHSA-aaaa-bbbb-cccc" in page
assert "No CVEs</span> found.</p>" in build({**found, "products": []}, day, "https://cve.example", "me")
assert css_string('a"} </style>') == '"a\\22 \\7d  \\3c \\2f style\\3e "'
try:
    build({**found, "products": [{**item, "used": ["CVE-x"]}]}, day, "", "", find_score={}.get)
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

# No CVE disappears: not from the scan, and not since the previous report
with tempfile.TemporaryDirectory() as folder:
    assert latest(pathlib.Path(folder)) is None
    pathlib.Path(folder, "a.json").write_text(json.dumps({"decide": ["CVE-2026-1111", "CVE-2026-3333"]}))
    assert forgotten(found, folder, None) == ["CVE-2026-3333"]
    judged = {**found, "excluded": [{"reason": "another product", "cves": ["CVE-2026-3333"]}]}
    assert forgotten(judged, folder, None) == []
    assert forgotten({**judged, "products": []}, folder, found) == ["CVE-2026-1111", "CVE-2026-2222", "GHSA-aaaa-bbbb-cccc"]
    before = {**found, "date": "1 January 2026", "products": [{**item, "name": "old", "used": ["CVE-2026-3333", "CVE-2026-1111"]}]}
    assert changes(judged, before) == [("Added", "<b>x", ["CVE-2026-2222", "GHSA-aaaa-bbbb-cccc"]), ("Removed", "another product", ["CVE-2026-3333"])]
    # The same CVE in one more product is a change, another name or version for the same product is not
    one = {**found, "date": "1 January 2026", "products": [{**item, "name": "editor", "installed": "47", "used": ["CVE-2026-1111"]}]}
    renamed = {**item, "name": "editor (own build)", "installed": "47", "used": ["CVE-2026-1111"]}
    two = {**one, "products": [renamed, {**item, "name": "editor (in JAR)", "installed": "48", "unclear": ["CVE-2026-1111"], "used": []}]}
    assert changes({**one, "products": [renamed]}, one) == []
    assert changes(two, one) == [("Also found in", "editor (in JAR)", ["CVE-2026-1111"])]
    assert changes(one, two) == [("No longer in", "editor (in JAR)", ["CVE-2026-1111"])]
    assert differences(two, one) == ["compared with the report of 1 January 2026: 1 CVEs judged the same, 0 differently"]
    assert differences(judged, before)[1:] == [
        "  absent -> not_used (1): GHSA-aaaa-bbbb-cccc", "  absent -> used (1): CVE-2026-2222", "  used -> excluded (1): CVE-2026-3333"]
    page = build(judged, day, "https://cve.example", "me", previous=before, find_score=lambda _: 5.0)
    assert "Changes since 1 January 2026" in page and "Removed (1)" in page and "Changes since" not in build(judged, day, "", "", find_score=lambda _: 5.0)

# An affected CVE is only put aside with proof, and the parts of the sub-agents are joined
with tempfile.TemporaryDirectory() as folder:
    pathlib.Path(folder, "scan.json").write_text(json.dumps({"decide": [], "affected": ["CVE-2026-1111", "CVE-2026-3333", "CVE-2026-4444"]}))
    aside = {**found, "excluded": [{"reason": "r", "cves": ["CVE-2026-3333"]}], "not_checked": [{"reason": "r", "cves": ["CVE-2026-1111", "CVE-2026-4444"]}]}
    assert contradicted(aside, folder) == ["CVE-2026-3333", "CVE-2026-4444"]
    aside["excluded"][0]["proof"] = "app.jar has no such module"
    assert contradicted(aside, folder) == ["CVE-2026-4444"]
with tempfile.TemporaryDirectory() as folder:
    for name, part in {"java": {"products": [item], "excluded": [1]}, "npm": {"products": [item]}, "main": {"project": "P", "summary": ["s"]}}.items():
        pathlib.Path(folder, f"{name}.json").write_text(json.dumps(part))
    assert load(folder) == {"products": [item, item], "excluded": [1], "not_checked": [], "project": "P", "summary": ["s"]}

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
