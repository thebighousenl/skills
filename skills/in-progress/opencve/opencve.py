#!/usr/bin/env python3
"""Read-only client for the CVE catalog of an OpenCVE instance (API v2, OpenCVE 3.1.0 or later).

  opencve.py names <term>...
  opencve.py scan <version> <vendor/product>...    version "?" when the codebase does not give one
"""
import collections
import itertools
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

URL_FILE = pathlib.Path.home() / ".config/opencve/url"
CACHE = pathlib.Path.home() / ".cache/opencve"
WORKERS = 4  # a self-hosted instance is often one small pod
SEP = "$PRODUCT$"
PRE = {"dev", "alpha", "a", "beta", "b", "milestone", "m", "pre", "preview", "rc"}
POST = {"p", "sp", "patch", "update", "u"}


def version_key(text):
    """Sortable key, or ValueError: a wrong guess here would hide a CVE."""
    text = re.sub(r"\+.*$", "", text.strip().lower().lstrip("v"))
    if not re.match(r"\d", text) or re.search(r"[^a-z0-9._-]", text):
        raise ValueError(f"not a comparable version: {text!r}")
    key = []
    for part in re.findall(r"\d+|[a-z]+", text):
        if part.isdigit():
            key.append((2, int(part)))
        elif part in PRE:
            key.append((0, part))
        elif part in POST or len(part) == 1:
            key.append((3, part))
        else:
            raise ValueError(f"not a comparable version: {text!r}")
    return key


def compare(a, b):
    for x, y in itertools.zip_longest(version_key(a), version_key(b), fillvalue=(2, 0)):
        if x != y:
            return -1 if x < y else 1
    return 0


BOUNDS = [
    ("versionStartIncluding", ">=", lambda c: c >= 0),
    ("versionStartExcluding", ">", lambda c: c > 0),
    ("versionEndIncluding", "<=", lambda c: c <= 0),
    ("versionEndExcluding", "<", lambda c: c < 0),
]


def cpe_matches(configurations):
    """Yield (vendor/product, version, update, match) for each vulnerable CPE."""
    for configuration in configurations or []:
        for node in configuration.get("nodes", []):
            for match in node.get("cpeMatch", []):
                if not match.get("vulnerable"):
                    continue
                parts = [re.sub(r"\\(.)", r"\1", p) for p in re.split(r"(?<!\\):", match["criteria"])]
                update = "" if parts[6] in "*-" else "-" + parts[6]
                yield f"{parts[3]}/{parts[4]}", parts[5], update, match


def judge(version, names, configurations):
    """Return (affected | unknown | not affected, the ranges that decided it)."""
    hits, unclear, relevant = [], [], False
    for name, cpe_version, update, match in cpe_matches(configurations):
        if name not in names:
            continue
        relevant = True
        bounds = [(op + match[key], match[key], test) for key, op, test in BOUNDS if match.get(key)]
        if cpe_version not in "*-":
            exact = cpe_version + update
            bounds = [("=" + exact, exact, lambda c: c == 0)]
        label = " ".join(b[0] for b in bounds) or "all versions"
        try:
            if version == "?" or cpe_version == "-":
                raise ValueError
            if cpe_version != "*" and update and compare(version, re.split("[-_a-z]", cpe_version)[0]) != 0:
                continue  # another release, so an unreadable update such as "src1" does not matter
            if all(test(compare(version, bound)) for _, bound, test in bounds):
                hits.append(label)
        except ValueError:
            unclear.append(label)
    if hits:
        return "affected", hits
    if unclear or not relevant:
        return "unknown", unclear or ["no version range"]
    return "not affected", []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None  # never send the token to another host


class Client:
    def __init__(self):
        if not URL_FILE.exists():
            sys.exit(f"error: put the URL of the OpenCVE instance in {URL_FILE}")
        self.base = URL_FILE.read_text().strip().rstrip("/")
        if not self.base.startswith("https://"):
            sys.exit(f"error: the URL in {URL_FILE} must start with https://")
        found = subprocess.run(
            ["security", "find-generic-password", "-s", "opencve-token", "-w"], capture_output=True, text=True
        )
        if found.returncode:
            sys.exit("error: no token in the Keychain under the service name opencve-token")
        self.token = found.stdout.strip()
        self.opener = urllib.request.build_opener(NoRedirect)

    def get(self, path, **params):
        url = f"{self.base}/api/v2/{path}?{urllib.parse.urlencode(params)}"
        headers = {"Authorization": f"Bearer {self.token}", "User-Agent": "opencve-skill"}
        for attempt in range(3):
            try:
                with self.opener.open(urllib.request.Request(url, headers=headers), timeout=30) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                if error.code < 500 and error.code != 429 or attempt == 2:
                    sys.exit(f"error: HTTP {error.code} for {path}: {error.read()[:300].decode(errors='replace')}")
            except (urllib.error.URLError, TimeoutError) as error:
                if attempt == 2:
                    sys.exit(f"error: {self.base} is not reachable: {error}")
            time.sleep(2 ** attempt)

    def search(self, pool, query):
        """Every CVE in the list for a query."""
        first = self.get("cves", q=query, page_size=100)
        pages = range(2, -(-first["count"] // 100) + 1)
        rest = pool.map(lambda page: self.get("cves", q=query, page_size=100, page=page), pages)
        return [cve for page in [first, *rest] for cve in page["results"]]

    def detail(self, listed):
        """CVE details, cached until OpenCVE updates the CVE."""
        file = CACHE / f"{listed['cve_id']}.json"
        try:
            cached = json.loads(file.read_text())
            if cached["updated_at"] == listed["updated_at"]:
                return cached
        except (OSError, ValueError, KeyError):
            pass
        cve = self.get(f"cves/{listed['cve_id']}", include="nvd_cpe_configurations")
        CACHE.mkdir(parents=True, exist_ok=True)
        temporary = file.with_suffix(f".{os.getpid()}.tmp")
        temporary.write_text(json.dumps(cve))
        temporary.replace(file)
        return cve


def names(client, pool, terms):
    for term in terms:
        # Vendor pages return 404 for names with a dot, so search CVEs instead.
        found = {}
        for field in ("product", "description"):
            listed = client.get("cves", q=f'{field}:"{term}"', page_size=100)["results"]
            # Old CVEs often use another vendor name than new ones.
            found.update({c["cve_id"]: c for c in listed[:12] + listed[-4:]})
        count = collections.Counter(
            vendor.replace(SEP, "/") for cve in pool.map(client.detail, found.values()) for vendor in cve["vendors"]
        )
        print(f"{term}: names in {len(found)} sampled CVEs")
        for name, number in count.most_common(25):
            print(f"  {number:3} {name}")


def score(cve):
    metrics = cve.get("metrics") or {}
    for key in ("cvssV4_0", "cvssV3_1", "cvssV3_0", "cvssV2_0"):
        value = ((metrics.get(key) or {}).get("data") or {}).get("score")
        if value is not None:
            return float(value)
    return None


def scan(client, pool, version, wanted):
    if version != "?":
        try:
            version_key(version)
        except ValueError as error:
            sys.exit(f"error: {error}. Pass only the version number, or ?")
    listed = {}
    for name in wanted:
        vendor, _, product = name.partition("/")
        if not product:
            sys.exit(f"error: {name!r} is not vendor/product")
        results = client.search(pool, f'vendor:"{vendor}" AND product:"{product}"')
        if not results:
            print(f"warning: OpenCVE has no CVEs for {name}; check the name", file=sys.stderr)
        listed.update({c["cve_id"]: c for c in results})
    keys = {name.replace("/", SEP, 1) for name in wanted}
    groups = {"affected": [], "unknown": [], "not affected": []}
    for cve in pool.map(client.detail, listed.values()):
        if keys & set(cve["vendors"]):  # product search also matches longer names
            verdict, why = judge(version, wanted, cve.get("nvd_cpe_configurations"))
            groups[verdict].append((cve, why))
    print(f"{' '.join(wanted)} {version}: " + ", ".join(f"{len(v)} {k}" for k, v in groups.items()))
    for verdict in ("affected", "unknown"):
        for cve, why in sorted(groups[verdict], key=lambda g: -(score(g[0]) or 0)):
            kev = " KEV" if (((cve["metrics"] or {}).get("kev") or {}).get("data") or {}).get("dateAdded") else ""
            text = " ".join((cve["description"] or cve["title"] or "").split())
            print(f"{verdict} {cve['cve_id']} cvss={score(cve) or '-'}{kev} [{'; '.join(why[:4])}] {text[:400]}")


def main():
    args = sys.argv[1:]
    if len(args) >= 2 and args[0] == "names":
        run = lambda pool: names(Client(), pool, args[1:])
    elif len(args) >= 3 and args[0] == "scan":
        run = lambda pool: scan(Client(), pool, args[1], args[2:])
    else:
        sys.exit(__doc__)
    with ThreadPoolExecutor(WORKERS) as pool:
        run(pool)


if __name__ == "__main__":
    main()
