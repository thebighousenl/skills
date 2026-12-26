#!/usr/bin/env python3
"""Make the PDF report of /opencve.

  report.py <template> <findings.json> [repo]    saves docs/cve-reports/<date>.pdf in the repo, kept out of Git
  report.py templates                            lists the templates

A template is a folder in templates/ with a report.css and optionally a cover.png and a template.json:
"footer" (default: ~/.config/opencve/footer) and "links", the site that CVEs link to (default: your instance).

findings.json ("not_checked" may be empty, "fixed_in" may be null):
  {"project": "name",
   "products": [{"name": "", "installed": "", "fixed_in": "", "where": "file:line", "risk": "",
                 "recommendation": "", "cves": ["CVE-2026-1", {"id": "GHSA-...", "score": 7.5}]}],
   "not_checked": [{"what": "", "reason": "", "helps": ""}],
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
from opencve import CACHE, URL_FILE, Client, score

TEMPLATES = pathlib.Path(__file__).resolve().parent / "templates"
FONTS = pathlib.Path.home() / ".config/opencve/fonts"  # fonts that may not be published
FOOTER_FILE = pathlib.Path.home() / ".config/opencve/footer"
FOLDER = "docs/cve-reports"
LEVELS = ["critical", "high", "medium", "low", "unscored"]
e = lambda text: html.escape(str(text))


def level(value):
    if value is None:
        return "unscored"
    return "critical" if value >= 9 else "high" if value >= 7 else "medium" if value >= 4 else "low"


def lookup(cve_id):
    """Score from OpenCVE. Exits when OpenCVE does not know the CVE, so a mistyped one never gets in."""
    file = CACHE / f"{cve_id}.json"
    return score(json.loads(file.read_text()) if file.exists() else Client().get(f"cves/{cve_id}"))


def resolve(entry, find_score):
    """Return (id, score) of a CVE from OpenCVE, or of an advisory from a package audit."""
    cve_id = entry["id"] if isinstance(entry, dict) else entry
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


def build(findings, date, base_url, footer, template="thebighouse", find_score=lookup):
    template = TEMPLATES / template
    settings = json.loads((template / "template.json").read_text()) if (template / "template.json").exists() else {}
    footer, base_url = settings.get("footer", footer), settings.get("links", base_url)
    cover = template / "cover.png"
    image = f'<img src="{cover.as_uri()}" alt="">' if cover.exists() else ""
    products = []
    for product in findings["products"]:
        cves = [resolve(entry, find_score) for entry in product["cves"]]
        products.append((product, sorted(cves, key=lambda c: -1 if c[1] is None else c[1], reverse=True)))
    scores = {cve_id: value for _, cves in products for cve_id, value in cves}  # a CVE can hit two products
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
    size = max(28, min(66, 66 * 13 / max(len(project), 1)))
    numbers = "".join(
        f"<div><b>{counts[name]}</b><span class=label>{dot(name)}{name}</span></div>" for name in LEVELS if counts[name]
    )
    body = [
        # Chromium only loads fonts the body uses, and the page margins need this one.
        '<span class=label style="position:absolute;visibility:hidden">.</span>'
        f'<section class=cover style="--size:{size:.0f}pt"><div class=title><h1>{e(project)}</h1>'
        f"<p class=lede>CVE Report, dated <span class=hl>{date.day} {date:%B %Y}</span>.<br>"
        f'<span class=hl>{total}</span> found.{critical}</p></div>{image}'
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
            f"<h4>CVEs found</h4><ul>{''.join(cve_item(*cve) for cve in cves)}</ul>"
            f"<h4>Recommendation</h4><p class=recommendation>{e(product['recommendation'])}</p></div></article>"
        )
    rows = "".join(
        f"<tr><td>{e(r['what'])}</td><td>{e(r['reason'])}</td><td>{e(r['helps'])}</td></tr>" for r in findings["not_checked"]
    )
    table = f"<table><thead><tr><th>What</th><th>Reason</th><th>What helps</th></tr></thead>{rows}</table>"
    body.append(
        f"<section class=end><h2>Not checked</h2>{table if rows else '<p>All products found in the codebase were checked.</p>'}"
        "<p class=muted>No result is no proof of safety: distributions backport fixes without changing the version, "
        "and new CVEs can lack version data.</p></section>"
        f"<section class=end><h2>Summary</h2><div class=summary>{''.join(f'<p>{e(p)}</p>' for p in findings['summary'])}</div></section>"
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


def main():
    if sys.argv[1:] == ["templates"]:
        return print(*names(), sep="\n")
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    template, source_file = sys.argv[1:3]
    if template not in names():
        sys.exit(f"error: no template {template!r}. Choose one of: {', '.join(names())}")
    if not URL_FILE.exists():
        sys.exit(f"error: put the URL of the OpenCVE instance in {URL_FILE}")
    findings = json.loads(pathlib.Path(source_file).read_text())
    footer = FOOTER_FILE.read_text().strip() if FOOTER_FILE.exists() else ""
    date = datetime.date.today()
    try:
        page = build(findings, date, URL_FILE.read_text().strip().rstrip("/"), footer, template)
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
        file = destination(sys.argv[3] if len(sys.argv) == 4 else ".", date)
        file.write_bytes(pdf.read_bytes())
    print(file)


if __name__ == "__main__":
    main()
