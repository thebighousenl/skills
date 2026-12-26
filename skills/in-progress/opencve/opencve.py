#!/usr/bin/env python3
"""Read-only client for the CVE catalog of an OpenCVE instance (API v2, OpenCVE 3.1.0 or later).

  opencve.py names <term>...                         the names saved for a product, or a search for them
  opencve.py remember <term> <vendor/product>...     saves the names, so every scan uses the same ones
  opencve.py scan [--save <folder>] <version> <vendor/product>...    version "?" when the codebase does not give one

When OpenCVE has no usable version range, the scan reads the official CVE record at cveawg.mitre.org.
Only CVE numbers go there.

--save keeps the CVEs that need a decision, so report.py can check that none is forgotten.
"""
import collections
import itertools
import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

URL_FILE = pathlib.Path.home() / ".config/opencve/url"
NAMES_FILE = pathlib.Path.home() / ".config/opencve/names.json"
RECORDS = "https://cveawg.mitre.org/api/cve/"
CACHE = pathlib.Path.home() / ".cache/opencve"
WORKERS = 4  # a self-hosted instance is often one small pod
SEP = "$PRODUCT$"
PRE = {"dev", "alpha", "a", "beta", "b", "milestone", "m", "pre", "preview", "rc"}
WITHDRAWN = re.compile(r"\s*(\*\* ?REJECT|Rejected reason|This (CVE )?((ID|Record|candidate) )?(has been|was|is) (rejected|withdrawn))", re.I)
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


def plain(text):
    return re.sub(r"[^a-z0-9]", "", text.lower())


def conditions(entry):
    """The conditions of one version entry in a CVE record, as [(operator, version)]. ValueError when unreadable."""
    first = re.sub(r"\.(final|release|ga)$", "", str(entry.get("version", "")).strip(), flags=re.I)
    for change in entry.get("changes") or []:
        raise ValueError(f"changes at {change.get('at')}")
    last = entry.get("lessThan") or entry.get("lessThanOrEqual")
    if last:
        last = re.sub(r"\.(final|release|ga)$", "", str(last).strip(), flags=re.I)
        found = [] if first in ("0", "*") else [(">=", first)]
        if last == "*":
            return found
        if last.endswith(".*"):
            numbers = last[:-2].split(".")
            return [*found, ("<", ".".join([*numbers[:-1], str(int(numbers[-1]) + 1)]))]
        return [*found, ("<" if entry.get("lessThan") else "<=", last)]
    earlier = re.fullmatch(r"([\w.-]+) and (earlier|prior|below)", first)
    if earlier:
        return [("<=", earlier[1])]
    written = re.findall(r"(>=|<=|<|>|=)\s*([^\s,<>=]+)", first)
    if written:
        return written
    return [] if first == "*" else [("=", first)]


def holds(version, found):
    tests = {">=": lambda c: c >= 0, ">": lambda c: c > 0, "<=": lambda c: c <= 0, "<": lambda c: c < 0, "=": lambda c: c == 0}
    results = [tests[operator](compare(version, bound)) for operator, bound in found]  # a list: every bound must be readable
    return all(results)


def judge_record(version, names, packages, record):
    """Like judge(), from the official CVE record. packages: the installed packages, as group:artifact."""
    containers = record.get("containers") or {}
    entries = [e for c in [containers.get("cna") or {}, *(containers.get("adp") or [])] for e in c.get("affected") or []]
    products = {plain(name.partition("/")[2]) for name in names} | {plain(package.split(":")[1]) for package in packages}

    def package_of(entry):
        product = entry.get("product") or ""
        return (entry.get("packageName") or (product if ":" in product else "")).replace("/", ":")

    def ours(entry):
        word = plain(entry.get("product") or "")
        return any(word == p or word + "js" == p or len(p) > 2 and word.endswith(p) for p in products if p)

    def installed(package):
        """app-core is also app-core-jakarta"""
        group, _, artifact = package.rpartition(":")
        return any((not group or group == g) and (a == artifact or a.startswith(artifact + "-")) for g, a in (p.split(":") for p in packages))

    # Red Hat and others list their own builds of a package, with their own versions: only use those without an entry for the product.
    mine = [entry for entry in entries if ours(entry)] or [entry for entry in entries if package_of(entry) in packages]
    others = {f"{entry.get('vendor', '')}/{entry.get('product', '')}" for entry in entries}
    hits, unclear, outside, absent = [], [], [], set()
    for entry in mine:
        package = package_of(entry)
        if packages and package and not installed(package):
            absent.add(package)
            continue
        default = entry.get("defaultStatus") or "unknown"
        state, label, later = None, [], False
        for item in entry.get("versions") or []:
            try:
                found = conditions(item)
                bounds = {bound for _, bound in found}
                if item.get("status") == "affected" and len(bounds) == 1 and {o for o, _ in found} in ({"="}, {">=", "<="}):
                    # Node.js writes "20.19.6 and earlier" as only 20.19.6, so a later version in the same major line settles nothing.
                    bound = bounds.pop()
                    later |= compare(version, bound) < 0 and version.lstrip("v").split(".")[0] == bound.lstrip("v").split(".")[0]
                label.append((" ".join(o + v for o, v in found) or "all versions") + ("" if item.get("status") == "affected" else f" {item.get('status')}"))
                if holds(version, found):
                    state = "affected" if "affected" in (state, item.get("status")) else item.get("status")
            except ValueError:
                state = state or "unreadable"
        if state is None:
            state = "affected" if default == "affected" else "unreadable" if later or not entry.get("versions") else "unaffected"
        {"affected": hits, "unaffected": outside}.get(state, unclear).append("record: " + (", ".join(label[:4]) or "no versions"))
    if hits:
        return "affected", hits
    if unclear:
        return "unknown", unclear
    if outside:
        return "not affected", outside
    if absent:
        return "unknown", ["record: only in modules that are not installed: " + ", ".join(sorted(absent)[:4])]
    return "unknown", ["record: about " + ", ".join(sorted(others)[:3]) if others else "no version range"]


def write(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    temporary = file.with_suffix(f".{os.getpid()}.{threading.get_ident()}.tmp")
    temporary.write_text(json.dumps(data))
    temporary.replace(file)


def withdrawn(cve):
    return bool(WITHDRAWN.match(cve.get("description") or ""))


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
        self.slots = threading.Semaphore(WORKERS)

    def get(self, path, optional=False, **params):
        """JSON of an API call. With optional, None when OpenCVE does not have it."""
        url = f"{self.base}/api/v2/{path}?{urllib.parse.urlencode(params)}"
        headers = {"Authorization": f"Bearer {self.token}", "User-Agent": "opencve-skill"}
        for attempt in range(3):
            try:
                with self.slots, self.opener.open(urllib.request.Request(url, headers=headers), timeout=30) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                if error.code == 404 and optional:
                    return None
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
        return self.store(self.get(f"cves/{listed['cve_id']}", include="nvd_cpe_configurations"))

    def record(self, cve_id):
        """The official CVE record, at most a week old, or {} when it cannot be read. Sends no token."""
        file = CACHE / "records" / f"{cve_id}.json"
        if file.exists() and time.time() - file.stat().st_mtime < 7 * 86400:
            return json.loads(file.read_text())
        for attempt in range(3):
            try:
                request = urllib.request.Request(RECORDS + cve_id, headers={"User-Agent": "opencve-skill"})
                with urllib.request.urlopen(request, timeout=20) as response:
                    record = json.load(response)
                write(file, record)
                return record
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    return {}
            except (urllib.error.URLError, TimeoutError, ValueError):
                pass
            time.sleep(2 ** attempt)
        print(f"warning: no CVE record for {cve_id}; run the scan again", file=sys.stderr)
        return {}

    def store(self, cve):
        write(CACHE / f"{cve['cve_id']}.json", cve)
        return cve

    def known(self, cve_id):
        """CVE by number, at most a week old, or None when OpenCVE does not have it."""
        file = CACHE / f"{cve_id}.json"
        if file.exists() and time.time() - file.stat().st_mtime < 7 * 86400:
            return json.loads(file.read_text())
        cve = self.get(f"cves/{cve_id}", optional=True, include="nvd_cpe_configurations")
        return cve and self.store(cve)


def saved_names():
    return json.loads(NAMES_FILE.read_text()) if NAMES_FILE.exists() else {}


def remember(term, found):
    for name in found:
        if not all(name.partition("/")[::2]):
            sys.exit(f"error: {name!r} is not vendor/product")
    write(NAMES_FILE, {**saved_names(), term.lower(): sorted(set(found))})


def names(client, pool, terms):
    saved = saved_names()
    for term in terms:
        if term.lower() in saved:
            print(f"{term}: saved names, use exactly these: {' '.join(saved[term.lower()])}")
            continue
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


def find(client, pool, wanted):
    """Details of every CVE that OpenCVE lists for these vendor/product names, without withdrawn ones."""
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
    # A product search also matches longer names.
    return [cve for cve in pool.map(client.detail, listed.values()) if keys & set(cve["vendors"]) and not withdrawn(cve)]


def group(client, pool, version, wanted, cves, packages=()):
    groups = {"affected": [], "unknown": [], "not affected": []}
    judged = [(cve, *judge(version, wanted, cve.get("nvd_cpe_configurations"))) for cve in cves]
    open_ids = [cve["cve_id"] for cve, verdict, _ in judged if verdict == "unknown" and version != "?"]
    records = dict(zip(open_ids, pool.map(client.record, open_ids)))
    for cve, verdict, why in judged:
        record = records.get(cve["cve_id"])
        if record:
            if (record.get("cveMetadata") or {}).get("state") == "REJECTED":
                continue
            verdict, why = judge_record(version, wanted, packages, record)
        groups[verdict].append((cve, why))
    return groups


def lines(groups):
    for verdict in ("affected", "unknown"):
        for cve, why in sorted(groups[verdict], key=lambda g: -(score(g[0]) or 0)):
            kev = " KEV" if (((cve["metrics"] or {}).get("kev") or {}).get("data") or {}).get("dateAdded") else ""
            text = " ".join((cve["description"] or cve["title"] or "").split())
            yield f"{verdict} {cve['cve_id']} cvss={score(cve) or '-'}{kev} [{'; '.join(why[:4])}] {text[:400]}"


def scan(client, pool, version, wanted, folder=None):
    if version != "?":
        try:
            version_key(version)
        except ValueError as error:
            sys.exit(f"error: {error}. Pass only the version number, or ?")
    groups = group(client, pool, version, wanted, find(client, pool, wanted))
    title = f"{' '.join(wanted)} {version}"
    print(f"{title}: " + ", ".join(f"{len(v)} {k}" for k, v in groups.items()))
    print(*lines(groups), sep="\n")
    if folder:
        # Without a version there is nothing to decide per CVE.
        ids = lambda *kinds: [] if version == "?" else [cve["cve_id"] for kind in kinds for cve, _ in groups[kind]]
        write(pathlib.Path(folder, re.sub(r"[^\w.-]+", "_", title) + ".json"), {"scan": title, "decide": ids("affected", "unknown"), "affected": ids("affected")})


def main():
    args = sys.argv[1:]
    if len(args) >= 2 and args[0] == "names":
        run = lambda pool: names(Client(), pool, args[1:])
    elif len(args) >= 3 and args[0] == "remember":
        return remember(args[1], args[2:])
    elif len(args) >= 5 and args[:2] == ["scan", "--save"]:
        run = lambda pool: scan(Client(), pool, args[3], args[4:], args[2])
    elif len(args) >= 3 and args[0] == "scan" and args[1] != "--save":
        run = lambda pool: scan(Client(), pool, args[1], args[2:])
    else:
        sys.exit(__doc__)
    with ThreadPoolExecutor(WORKERS) as pool:
        run(pool)


if __name__ == "__main__":
    main()
