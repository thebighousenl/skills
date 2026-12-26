#!/usr/bin/env python3
"""Make the PDF report of /opencve.

  report.py [--clean] <template> <findings.json> <scan folder> [repo]
      saves docs/cve-reports/<date>.pdf in the repo, with its findings as .json next to it, and keeps both out of Git
  report.py templates                            lists the templates

A template is a folder in templates/ with a report.css and optionally a cover.png and a template.json:
"footer" (default: ~/.config/opencve/footer) and "links", the site that CVEs link to (default: your instance).

Stops when a CVE from the scan folder or from the previous report is nowhere in the findings.
--clean leaves the previous report out of the check and the PDF, and prints the differences with it afterwards.

Also stops when the scan says that a version is affected, and the CVE is under not_checked, or excluded without "proof".

findings.json, or a folder with several of them, which are joined and sorted by urgency (lists may be empty, "fixed_in" may be null, a CVE goes in one list per product):
  {"project": "name",
   "products": [{"name": "", "installed": "", "fixed_in": "", "where": "file:line", "risk": "",
                 "recommendation": "", "used": ["CVE-2026-1"], "unclear": [], "not_used": [{"id": "GHSA-...", "score": 7.5}]}],
   "not_checked": [{"what": "", "reason": "", "helps": "", "cves": ["CVE-2026-2"]}],     "cves" is optional
   "excluded": [{"reason": "", "cves": ["CVE-2026-3"], "proof": "the file you checked, and what it shows"}],
   "summary": ["paragraph"]}
"""
import collections
import datetime
import html
import json
import pathlib
import re
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
from opencve import URL_FILE, Client, score, withdrawn

TEMPLATES = pathlib.Path(__file__).resolve().parent / "templates"
FONTS = pathlib.Path.home() / ".config/opencve/fonts"  # fonts that may not be published
FOOTER_FILE = pathlib.Path.home() / ".config/opencve/footer"
FOLDER = "docs/cve-reports"
USE = {"used": "used here", "unclear": "unclear", "not_used": "not used here"}
LEVELS = ["critical", "high", "medium", "low", "unscored"]
e = lambda text: html.escape(str(text))


def level(value):
    if value is None:
        return "unscored"
    return "critical" if value >= 9 else "high" if value >= 7 else "medium" if value >= 4 else "low"


def lookup(cve_id):
    """Score from OpenCVE. Exits when OpenCVE does not know the CVE, so a mistyped one never gets in."""
    cve = Client().known(cve_id)
    if not cve or withdrawn(cve):
        sys.exit(f"error: {cve_id} is {'withdrawn' if cve else 'not in OpenCVE'}")
    return score(cve)


def number(entry):
    return entry["id"] if isinstance(entry, dict) else entry


def placed(findings):
    """Where the findings mention each CVE: {number: (place, reason)}. A product wins over the other lists."""
    places = {}
    for kind in ("excluded", "not_checked"):
        for row in findings[kind]:
            places.update({number(entry): (kind, row["reason"]) for entry in row.get("cves", [])})
    for product in findings["products"]:
        places.update({number(entry): ("found", product["name"]) for use in USE for entry in product[use]})
    return places


def load(path):
    """Findings from a file, or joined from every file in a folder. Only one of those has project and summary."""
    path = pathlib.Path(path)
    if path.is_file():
        return json.loads(path.read_text())
    joined = {"products": [], "not_checked": [], "excluded": []}
    for file in sorted(path.glob("*.json")):
        part = json.loads(file.read_text())
        for name in ("products", "not_checked", "excluded"):
            joined[name] += part.pop(name, [])
        joined.update(part)
    return joined


def urgency(product, find_score):
    """Highest score in use, then unclear, then not used: the sort key for joined findings."""
    return [max([resolve(entry, find_score)[1] or 0 for entry in product[use]], default=-1) for use in USE]


def contradicted(findings, folder):
    """CVEs that the scan calls affected, and that the findings put aside without proof."""
    affected = {cve_id for file in pathlib.Path(folder).glob("*.json") for cve_id in json.loads(file.read_text()).get("affected", [])}
    aside = {number(entry) for kind in ("excluded", "not_checked") for row in findings[kind]
             if kind == "not_checked" or not (row.get("proof") or "").strip() for entry in row.get("cves", [])}
    listed = {cve_id for cve_id, (kind, _) in placed(findings).items() if kind == "found"}
    return sorted((affected & aside) - listed)


def forgotten(findings, folder, previous):
    """CVEs that the scan or the previous report has, and these findings do not mention."""
    decide = {cve_id for file in pathlib.Path(folder).glob("*.json") for cve_id in json.loads(file.read_text()).get("decide", [])}
    if previous:
        decide |= {cve_id for cve_id, (kind, _) in placed(previous).items() if kind != "excluded"}
    return sorted(decide - placed(findings).keys())


def verdicts(findings):
    """The list that each CVE is in: {number: "used"}. With more than one, the most serious."""
    lists = {cve_id: kind for cve_id, (kind, _) in placed(findings).items()}
    for use in reversed(USE):
        lists.update({number(entry): use for product in findings["products"] for entry in product[use]})
    return lists


def differences(findings, previous):
    """Lines that say which CVEs are judged differently than in the previous report."""
    now, before = verdicts(findings), verdicts(previous)
    rows = collections.defaultdict(list)
    for cve_id in sorted(now.keys() | before.keys()):
        old, new = before.get(cve_id, "absent"), now.get(cve_id, "absent")
        if old != new:
            rows[old, new].append(cve_id)
    same = sum(before.get(cve_id) == kind for cve_id, kind in now.items())
    return [f"compared with the report of {previous['date']}: {same} CVEs judged the same, {sum(map(len, rows.values()))} differently",
            *(f"  {old} -> {new} ({len(cves)}): {' '.join(cves)}" for (old, new), cves in sorted(rows.items()))]


def homes(findings):
    """The products that have each CVE: {number: [(name, installed version)]}."""
    products = collections.defaultdict(list)
    for product in findings["products"]:
        for cve_id in {number(entry) for use in USE for entry in product[use]}:
            products[cve_id].append((product["name"], product["installed"]))
    return products


def extra(products, others):
    """Names in products that others lacks. A product that only got another name or version is not extra."""
    if len(products) <= len(others):
        return []
    known = {text for product in others for text in product}
    return [name for name, installed in products if name not in known and installed not in known]


def changes(findings, previous):
    """Rows for the PDF: what the previous report did not have, and what is gone, with the reason."""
    now, before = placed(findings), placed(previous)
    rows = collections.defaultdict(list)
    for cve_id, (kind, reason) in sorted(now.items()):
        old = before.get(cve_id, (None, ""))[0]
        if kind == "found" and old != "found":
            rows["Added", reason].append(cve_id)
        if kind != "found" and old == "found":
            rows["Removed", reason].append(cve_id)
    here, there = homes(findings), homes(previous)
    for cve_id in sorted(here.keys() & there.keys()):
        for name in extra(here[cve_id], there[cve_id]):
            rows["Also found in", name].append(cve_id)
        for name in extra(there[cve_id], here[cve_id]):
            rows["No longer in", name].append(cve_id)
    return [(*key, cves) for key, cves in sorted(rows.items())]


def resolve(entry, find_score):
    """Return (id, score) of a CVE from OpenCVE, or of an advisory from a package audit."""
    cve_id = number(entry)
    if not re.fullmatch(r"CVE-\d{4}-\d{4,}|GHSA(-[a-z0-9]{4}){3}", cve_id):
        sys.exit(f"error: {cve_id!r} is not a CVE or GHSA number")
    if isinstance(entry, dict):
        return cve_id, None if entry.get("score") is None else float(entry["score"])
    return cve_id, find_score(cve_id)


def css_string(text):
    return '"' + "".join(c if c.isalnum() or c in " -_." else f"\\{ord(c):x} " for c in text) + '"'


def names():
    return sorted(p.parent.name for p in TEMPLATES.glob("*/report.css"))


def stylesheet(template):
    """base.css and the CSS of the template, with absolute paths."""

    def absolute(match):
        file = template / match[1]
        file = file if file.exists() else FONTS / match[1]
        if not file.exists():
            print(f"note: {match[1]} is not in {FONTS}, so another font replaces it", file=sys.stderr)
        return f'url("{file.resolve().as_uri()}")'

    css = (TEMPLATES / "base.css").read_text() + (template / "report.css").read_text()
    return re.sub(r"url\((.+?)\)", absolute, css)


def build(findings, date, base_url, footer, template="thebighouse", previous=None, find_score=lookup):
    template = TEMPLATES / template
    settings = json.loads((template / "template.json").read_text()) if (template / "template.json").exists() else {}
    footer, base_url = settings.get("footer", footer), settings.get("links", base_url)
    cover = template / "cover.png"
    image = f'<img src="{cover.as_uri()}" alt="">' if cover.exists() else ""
    products = []
    for product in findings["products"]:
        cves = {use: [resolve(entry, find_score) for entry in product[use]] for use in USE}
        products.append((product, {use: sorted(found, key=lambda c: -1 if c[1] is None else c[1], reverse=True) for use, found in cves.items()}))
    scores, uses = {}, {}
    for use in reversed(USE):  # a CVE can hit two products: count it once, with its most serious use
        for _, cves in products:
            for cve_id, value in cves[use]:
                scores[cve_id], uses[cve_id] = value, use
    used = collections.Counter(uses.values())
    counts = collections.Counter(level(value) for value in scores.values())
    dot = lambda name: f'<i class="dot {name}"></i>'

    def link(cve_id):
        return f"{base_url}/cve/{cve_id}" if cve_id.startswith("CVE") else f"https://github.com/advisories/{cve_id}"

    def cve_item(cve_id, value):
        shown = "-" if value is None else f"{value:.1f}"
        return f'<li>{dot(level(value))}<a href="{e(link(cve_id))}">{cve_id}</a><b>{shown}</b></li>'

    project = findings["project"]
    total = f"{len(scores) or 'No'} CVE{'' if len(scores) == 1 else 's'}"
    critical = f' <span class=hl>{counts["critical"] or "None"} critical</span>.' if scores else ""
    in_use = "<br>" + ", ".join(
        f"<span class=hl>{used[use]}</span> {text}" for use, text in USE.items() if used[use]
    ) + "." if scores else ""
    size = max(28, min(66, 66 * 13 / max(len(project), 1)))
    numbers = "".join(
        f"<div><b>{counts[name]}</b><span class=label>{dot(name)}{name}</span></div>" for name in LEVELS if counts[name]
    )
    body = [
        # Chromium only loads fonts the body uses, and the page margins need this one.
        '<span class=label style="position:absolute;visibility:hidden">.</span>'
        f'<section class=cover style="--size:{size:.0f}pt"><div class=title><h1>{e(project)}</h1>'
        f"<p class=lede>CVE Report, dated <span class=hl>{date.day} {date:%B %Y}</span>.<br>"
        f'<span class=hl>{total}</span> found.{critical}{in_use}</p></div>{image}'
        f"<div class=nums>{numbers}</div></section>"
    ]
    if products:
        body.append("<h2>What to do, in order</h2>")
    for number, (product, cves) in enumerate(products, 1):
        fixed = f"<dd class=fixed>{e(product['fixed_in'])}</dd>" if product.get("fixed_in") else "<dd>no full fix yet</dd>"
        body.append(
            f"<article><div class=no>{number:02}</div><div><h3>{e(product['name'])}</h3><p class=risk>{e(product['risk'])}</p>"
            f"<dl><div><dt>Installed</dt><dd>{e(product['installed'])}</dd></div><div><dt>Fixed in</dt>{fixed}</div>"
            f"<div><dt>Where</dt><dd>{e(product['where'])}</dd></div></dl>"
            + "".join(
                f"<h4>CVEs found, {text}</h4><ul>{''.join(cve_item(*cve) for cve in cves[use])}</ul>"
                for use, text in USE.items() if cves[use]
            ) +
            f"<h4>Recommendation</h4><p class=recommendation>{e(product['recommendation'])}</p></div></article>"
        )
    rows = "".join(
        f"<tr><td>{e(r['what'])}</td><td>{e(r['reason'])}</td><td>{e(r['helps'])}</td></tr>" for r in findings["not_checked"]
    )
    table = f"<table><thead><tr><th>What</th><th>Reason</th><th>What helps</th></tr></thead>{rows}</table>"
    changed = ""
    if previous:
        changed = "".join(
            f"<tr><td>{what} ({len(cves)})</td><td>{e(reason)}</td><td>{', '.join(cves)}</td></tr>"
            for what, reason, cves in changes(findings, previous)
        )
        changed = (
            f"<table><thead><tr><th>What</th><th>Product or reason</th><th>CVEs</th></tr></thead>{changed}</table>"
            if changed else "<p>The same CVEs apply.</p>"
        )
        changed = f"<section class=changes><h2>Changes since {e(previous['date'])}</h2>{changed}</section>"
    body.append(
        f"<section class=end><h2>Not checked</h2>{table if rows else '<p>All products found in the codebase were checked.</p>'}"
        "<p class=muted>No result is no proof of safety: distributions backport fixes without changing the version, "
        "and new CVEs can lack version data.</p></section>"
        f"{changed}<section class=end><h2>Summary</h2><div class=summary>{''.join(f'<p>{e(p)}</p>' for p in findings['summary'])}</div></section>"
    )
    css = stylesheet(template) + f"@page {{ @top-left {{ content: {css_string('CVE REPORT · ' + project.upper())} }} @bottom-left {{ content: {css_string(footer)} }} }}"
    return f"<!doctype html><html lang=en><meta charset=utf-8><title>CVE report {e(project)}</title><style>{css}</style><body>{''.join(body)}"


def browser():
    cache = pathlib.Path.home() / "Library/Caches/ms-playwright"
    found = sorted(
        cache.glob("chromium_headless_shell-*/*/chrome-headless-shell"),
        key=lambda p: int(p.parts[-3].rsplit("-", 1)[1]),
    )
    chrome = pathlib.Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if not found and not chrome.exists():
        sys.exit("error: no Chromium found. Install it with: npx playwright install chromium-headless-shell")
    return found[-1] if found else chrome


def destination(repo, date):
    """A free file name in the repo. Keeps the folder out of Git first: a report lists open weaknesses."""
    git = lambda *args: subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True)
    top = git("rev-parse", "--show-toplevel")
    root = pathlib.Path(top.stdout.strip()) if top.returncode == 0 else pathlib.Path(repo).resolve()
    if top.returncode == 0 and git("-C", str(root), "check-ignore", "-q", f"{FOLDER}/x.pdf").returncode:
        exclude = pathlib.Path(git("-C", str(root), "rev-parse", "--path-format=absolute", "--git-path", "info/exclude").stdout.strip())
        exclude.parent.mkdir(parents=True, exist_ok=True)
        old = exclude.read_text() if exclude.exists() else ""
        exclude.write_text(old + ("" if not old or old.endswith("\n") else "\n") + f"/{FOLDER}/\n")
    folder = root / FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    file, number = folder / f"{date}.pdf", 2
    while file.exists():
        file, number = folder / f"{date}-{number}.pdf", number + 1
    return file


def latest(folder):
    """Findings of the previous report, or None."""
    files = sorted(folder.glob("*.json"), key=lambda file: file.stat().st_mtime)
    return json.loads(files[-1].read_text()) if files else None


def main():
    if sys.argv[1:] == ["templates"]:
        return print(*names(), sep="\n")
    args = sys.argv[1:]
    clean = args[:1] == ["--clean"]
    args = args[clean:]
    if len(args) not in (3, 4):
        sys.exit(__doc__)
    template, source_file, scans = args[:3]
    if template not in names():
        sys.exit(f"error: no template {template!r}. Choose one of: {', '.join(names())}")
    if not URL_FILE.exists():
        sys.exit(f"error: put the URL of the OpenCVE instance in {URL_FILE}")
    findings = load(source_file)
    footer = FOOTER_FILE.read_text().strip() if FOOTER_FILE.exists() else ""
    date = datetime.date.today()
    if not any(pathlib.Path(scans).glob("*.json")):
        sys.exit(f"error: no scans in {scans}. Run opencve.py scan with --save, and libraries.py")
    file = destination(args[3] if len(args) == 4 else ".", date)
    earlier = latest(file.parent)
    previous = None if clean else earlier
    try:
        missing = forgotten(findings, scans, previous)
        if missing:
            sys.exit(f"error: {len(missing)} CVEs from the scan or the previous report are not in the findings: {' '.join(missing)}")
        wrong = contradicted(findings, scans)
        if wrong:
            sys.exit(f"error: the scan says these versions are affected, so list them under a product, or exclude them with proof: {' '.join(wrong)}")
        if pathlib.Path(source_file).is_dir():
            findings["products"].sort(key=lambda product: urgency(product, lookup), reverse=True)
        page = build(findings, date, URL_FILE.read_text().strip().rstrip("/"), footer, template, previous)
    except KeyError as error:
        sys.exit(f"error: {error} is missing in {source_file}")
    chromium = browser()
    with tempfile.TemporaryDirectory() as temporary:
        source, pdf = pathlib.Path(temporary, "report.html"), pathlib.Path(temporary, "report.pdf")
        source.write_text(page)
        run = subprocess.run(
            [chromium, "--headless", "--no-pdf-header-footer", "--allow-file-access-from-files",
             f"--user-data-dir={temporary}/profile", f"--print-to-pdf={pdf}", source.as_uri()],
            capture_output=True, text=True, timeout=90,
        )
        if not pdf.exists():
            sys.exit(f"error: Chromium made no PDF: {run.stderr[-500:]}")
        file.write_bytes(pdf.read_bytes())
    findings["date"] = f"{date.day} {date:%B %Y}"
    file.with_suffix(".json").write_text(json.dumps(findings, indent=1))
    print(file)
    if clean and earlier:
        print(*differences(findings, earlier), sep="\n")


if __name__ == "__main__":
    main()
