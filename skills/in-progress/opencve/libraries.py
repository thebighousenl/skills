#!/usr/bin/env python3
"""Every library in a codebase, checked against Trivy's local database and OpenCVE. Sends no package names out.

  libraries.py <folder> <repo or built .war/.jar>...    writes libraries.txt and libraries.json to the folder

The same input always checks the same libraries: a rule finds the OpenCVE names, not a person or a model.
libraries.json next to this file holds the exceptions: names that the rule cannot find, or [] for none.
"""
import collections
import fnmatch
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
from opencve import CACHE, WORKERS, Client, find, group, lines, score, version_key, withdrawn, write

EXCEPTIONS = json.loads(pathlib.Path(__file__).resolve().with_name("libraries.json").read_text())
GENERIC = set("com org net io co de nl ch info dev eu fr uk me us github gitlab java javax jakarta".split())
plain = lambda text: re.sub(r"[^a-z0-9]", "", text.lower())


def vendor_of(package):
    """org.apache.commons:commons-lang3 -> apache"""
    words = package.split(":")[0].lower().split(".")
    return next((word for word in words if word not in GENERIC), words[-1])


def matches(package, product):
    """Whether an OpenCVE product is this package or its family: batik-css is batik, commons-lang3 is commons_lang."""
    words = re.split(r"[-_.]", package.split(":")[1].lower())
    stems = {plain("".join(words[:i])) for i in range(1, len(words) + 1)}
    return plain(product) in stems | {re.sub(r"\d+$", "", stem) for stem in stems}


def names_of(package, products):
    """OpenCVE names of a package. products gives the product names of a vendor."""
    for pattern, names in EXCEPTIONS.items():
        if fnmatch.fnmatchcase(package, pattern):
            return tuple(names)
    vendor = vendor_of(package)
    return tuple(f"{vendor}/{product}" for product in products.get(vendor, []) if matches(package, product))


def comparable(version):
    """2.4.1-acme -> 2.4.1, because a vendor suffix has no order."""
    try:
        version_key(version)
        return version
    except ValueError:
        number = re.match(r"\d+(\.\d+)*", version)
        return number[0] if number else "?"


def trivy(path):
    program = shutil.which("trivy")
    if not program:
        sys.exit("error: Trivy is not installed. Install it with: brew install trivy")
    path = pathlib.Path(path).resolve()
    if not path.exists():
        sys.exit(f"error: {path} does not exist")
    kind = ["fs", "--include-dev-deps", "--skip-dirs", "**/node_modules", "--skip-dirs", "**/target"] if path.is_dir() else ["rootfs"]
    with tempfile.TemporaryDirectory() as temporary:
        output = pathlib.Path(temporary, "trivy.json")
        run = subprocess.run(
            [program, *kind, "--scanners", "vuln", "--offline-scan", "--disable-telemetry", "--skip-version-check",
             "--list-all-pkgs", "--quiet", "--format", "json", "--output", output, path],
            capture_output=True, text=True,
        )
        if run.returncode:
            sys.exit(f"error: Trivy failed on {path}: {run.stderr[-500:]}")
        return json.loads(output.read_text()).get("Results") or []


def vendor_products(client, pool, vendors):
    """Product names per vendor, cached for 30 days."""
    file = CACHE / "products.json"
    cached = json.loads(file.read_text()) if file.exists() else {}
    now = time.time()

    def load(vendor):
        path, products, page = f"vendors/{urllib.parse.quote(vendor, safe='')}/products", [], 1
        while True:
            found = client.get(path, optional=True, page_size=100, page=page)
            products += [p["name"] for p in found["results"]] if found else []
            if not found or len(products) >= found["count"] or not found["results"]:
                return vendor, [now, products]
            page += 1

    old = [v for v in sorted(vendors) if v not in cached or now - cached[v][0] > 30 * 86400]
    cached.update(pool.map(load, old))
    write(file, cached)
    return {vendor: cached[vendor][1] for vendor in vendors}


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    folder = pathlib.Path(sys.argv[1])
    results = [(path, result) for path in sys.argv[2:] for result in trivy(path)]
    if any(pathlib.Path(path).is_file() for path in sys.argv[2:]):
        # A built file has the versions that ship. Trivy can only estimate them from a pom.xml.
        results = [(path, result) for path, result in results if result.get("Type") != "pom"]
    packages, hits = collections.defaultdict(set), {}
    dev = collections.defaultdict(lambda: True)
    for path, result in results:
        where = result["Target"] if pathlib.Path(path).is_dir() else pathlib.Path(path).name
        for package in result.get("Packages") or []:
            key = package["Name"], package.get("Version", "")
            packages[key].add(where)
            dev[key] &= bool(package.get("Dev"))
        for hit in result.get("Vulnerabilities") or []:
            hits[hit["VulnerabilityID"], hit["PkgName"], hit["InstalledVersion"]] = hit.get("FixedVersion") or "none"
    client = Client()
    # Two pools: a task in the first one waits for tasks in the second one.
    with ThreadPoolExecutor(WORKERS) as outer, ThreadPoolExecutor(WORKERS) as pool:
        # shortcut: only Maven, because Trivy found all npm audit findings itself; add ecosystems when it misses some
        java = [name for name, _ in packages if ":" in name]
        products = vendor_products(client, pool, {vendor_of(name) for name in java})
        wanted = collections.defaultdict(lambda: collections.defaultdict(set))
        for name, version in packages:
            names = names_of(name, products) if ":" in name else ()
            if names:
                wanted[names][comparable(version)].add(f"{name} {version}")
        found = dict(zip(wanted, outer.map(lambda names: find(client, pool, names), wanted)))
        ids = sorted({cve_id for cve_id, *_ in hits if cve_id.startswith("CVE")})
        known = dict(zip(ids, pool.map(client.known, ids)))
    gone = {cve_id for cve_id, cve in known.items() if cve and withdrawn(cve)}
    text, decide = ["# Trivy: these versions are affected"], set()
    for (cve_id, name, version), fixed in sorted(hits.items(), key=lambda h: (h[0][1], h[0][2], h[0][0])):
        if cve_id in gone:
            continue
        decide.add(cve_id)
        cve = known.get(cve_id) or {}
        about = " ".join((cve.get("description") or "").split())[:300]
        text.append(
            f"affected {cve_id} {name} {version}{' dev' if dev[name, version] else ''} cvss={(score(cve) if cve else None) or '-'} "
            f"fixed={fixed} in {', '.join(sorted(packages[name, version]))} | {about}"
        )
    text.append("\n# OpenCVE: CVEs that Trivy does not have")
    seen = set(decide)
    for names, versions in sorted(wanted.items()):
        for version, labels in sorted(versions.items()):
            groups = group(version, names, [cve for cve in found[names] if cve["cve_id"] not in seen])
            new = list(lines(groups))
            if new:
                text += [f"## {' '.join(names)} {version}: {', '.join(sorted(labels)[:6])}", *new]
            if version != "?":
                decide |= {cve["cve_id"] for k in ("affected", "unknown") for cve, _ in groups[k]}
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "libraries.txt").write_text("\n".join(text) + "\n")
    write(folder / "libraries.json", {"scan": "libraries", "decide": sorted(decide)})
    named = {label for versions in wanted.values() for labels in versions.values() for label in labels}
    print(f"{len(packages)} libraries checked with Trivy, {len(named)} of them also with OpenCVE")
    print(f"{len(decide)} CVEs need a decision, {len(gone)} withdrawn CVEs left out: read {folder / 'libraries.txt'}")


if __name__ == "__main__":
    main()
