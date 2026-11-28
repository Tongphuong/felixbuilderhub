#!/usr/bin/env python3
"""Prepare (never upload, never deploy) a Read2Lead Worker release candidate.

Production Read2Lead = Cloudflare Pages + the Worker `read2lead-story-private-preview`.
The Worker serves its OWN asset bundle (pages built locally, plus a checksum-pinned
manifest `assets/__private/package.json`) and its own server source. This tool turns
the previous live candidate (the BASE) plus a freshly built `dist/` and the repo's
current server source into a NEW candidate directory, using hard links so it costs
almost no disk, and proves nothing protected was touched.

It only prepares and prints. The upload / deploy commands are printed for Elon to run.

Usage:
  build_candidate.py --base <candidate dir> --base-config <wrangler json> \
      --repo <repo root with fresh dist/> --out <new candidate dir> \
      --build-env <json recording PUBLIC_* used for the build> [--full-verify] [--allow-dirty]
      [--student-voice-grant <approval.json>] [--student-voice-assessor {gpt-oss-120b,gpt-oss-20b}]
      [--add-pages /read2lead/homework[,...]] [--allow-unshipped-pages <path>[,...]]

--add-pages is the ONE way a NEW page reaches the Worker: `pages` is a protected manifest key and the Worker
serves a page only through manifest.pages[pathname], so a page that is merely built into dist/ is NOT shipped.
Each listed path is approved per release by Elon; the tool adds `<path>` and `<path>/` -> `<path>/index.html`,
ships the built HTML, and refuses an existing page, a missing dist file, a path outside /read2lead/ and /ho-so/,
or a page that references an /_astro file outside publicAssets. Existing pages are never modified or removed.

After every build a DETECTOR lists each dist page under /read2lead/ and /ho-so/ that the candidate does NOT serve.
Any such page not named in --add-pages or --allow-unshipped-pages FAILS the build (it would 404 for children).

--student-voice-grant is the ONE narrow exception to "the manifest never changes except publicAssets/
scriptHashes": it swaps only `studentRelease.approvedGrant` (and the matching fields of the
R2L_STUDENT_VOICE_CONFIG var) to a founder-approved monthly voice pool. See docs/R2L_WORKER_RELEASE.md.

--student-voice-assessor rewrites ONLY `assessorModel` inside vars.R2L_STUDENT_VOICE_CONFIG (nothing else
in the config or manifest moves), records it in candidate-proof.json and re-runs the student-voice loader
check. Without the flag the grader model is whatever the base config already says.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

WRANGLER = "wrangler@4.129.0"
SOURCE_DIRS = ["cloudflare", "functions", "schemas", "scripts", "src"]
WORKER_ENTRY = "cloudflare/read2lead-private-preview/worker.mjs"
MANIFEST_REL = "assets/__private/package.json"
MUTABLE_MANIFEST_KEYS = {"publicAssets", "scriptHashes"}
# `pages` is mutable ONLY by explicit addition through --add-pages (see add_pages_to_manifest); never otherwise.
PAGE_PREFIXES = ("/read2lead/", "/ho-so/")  # what the gateway/Worker serves as kid/parent pages
PAGE_PATH_RE = re.compile(r"^/(?:read2lead|ho-so)/[a-z0-9][a-z0-9_-]*(?:/[a-z0-9][a-z0-9_-]*)*$")
LOCAL_FILE_EXT = r"(?:js|mjs|css|png|jpe?g|webp|svg|woff2?|mp3|mp4|json|ico)"
GRANT_CHECK_SCRIPT = Path(__file__).resolve().parent / "check_student_grant.mjs"
VOICE_APPROVAL_FORMAT = "read2lead-voice-approval-v1"
ASSESSOR_MODELS = ("gpt-oss-120b", "gpt-oss-20b")  # the only graders the student loader accepts
POOL_ID = "r2l-student-pool"
POOL_MAX_MICRO_USD = 15_000_000
POOL_MAX_TURNS = 32  # the student loader accepts exactly this
POOL_KEYS = ["scope", "poolId", "approvedVoiceMicroUsd", "maxTurns"]  # canonical order the loader uses
HEX64 = re.compile(r"^[a-f0-9]{64}$")
# Files the Worker serves from its OWN asset bundle that are NOT build output: verbatim copies of repo source (no transform).
# Candidate path (relative to the candidate) -> repo path. build() copies them with REPLACE semantics and proves the sha256.
VERBATIM_ASSETS = {
    "assets/read2lead/library-assets/library.mjs": "src/scripts/read2lead-book-library.mjs",
    "assets/read2lead/library-assets/library.css": "src/styles/read2lead-book-library.css",
    "assets/story-retell/sky/storyboard-v1.webp": "worker-assets/story-retell/sky/storyboard-v1.webp",
}
# Test hook: empties VERBATIM_ASSETS (the pre-fix behaviour) so a test can prove its assertions discriminate.
NO_VERBATIM_ENV = "R2L_RELEASE_NO_VERBATIM_FOR_BITE_TEST"
# Test hook: makes put() write THROUGH hard links so the guard can be proven to bite.
UNSAFE_ENV = "R2L_RELEASE_UNSAFE_WRITE_THROUGH_FOR_BITE_TEST"


class ReleaseError(Exception):
    pass


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def walk_files(root):
    """Yield relative posix paths of every regular file (symlinks included as entries)."""
    root = Path(root)
    for dirpath, _dirs, files in os.walk(root):
        for f in files:
            yield (Path(dirpath) / f).relative_to(root).as_posix()


def snapshot_stat(root):
    snap = {}
    for rel in walk_files(root):
        st = os.lstat(Path(root) / rel)
        snap[rel] = (st.st_ino, st.st_size, st.st_mtime_ns)
    return snap


def put(path, data):
    """Write `data` to `path` by REPLACING the (possibly hard-linked) file with a fresh one.

    Never writes through an existing link, which would corrupt the base candidate.
    """
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if os.environ.get(UNSAFE_ENV) and path.exists():
        path.write_bytes(data)  # deliberately unsafe: used only by the bite test
        return
    tmp = path.with_name(path.name + ".r2lnew")
    if tmp.exists():
        tmp.unlink()
    tmp.write_bytes(data)
    os.replace(tmp, path)


def git(repo, *args):
    r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise ReleaseError("git %s failed: %s" % (" ".join(args), r.stderr.strip()))
    return r.stdout.strip()


def load_json(p, what):
    try:
        return json.loads(Path(p).read_text())
    except FileNotFoundError:
        raise ReleaseError("%s not found: %s" % (what, p))
    except json.JSONDecodeError as e:
        raise ReleaseError("%s is not valid JSON (%s): %s" % (what, e, p))


# ---------------------------------------------------------------- student voice grant

def load_voice_grant(path):
    """Read + validate a pool approval. Returns (approvalSha256, budget, pricingEvidenceSha256|None)."""
    p = Path(path)
    if not p.is_file():
        raise ReleaseError("--student-voice-grant file not found: %s" % p)
    raw = p.read_bytes()
    try:
        ap = json.loads(raw)
    except json.JSONDecodeError as e:
        raise ReleaseError("--student-voice-grant is not valid JSON (%s): %s" % (e, p))
    if not isinstance(ap, dict) or ap.get("format") != VOICE_APPROVAL_FORMAT:
        raise ReleaseError("approval format must be %r" % VOICE_APPROVAL_FORMAT)
    b = ap.get("budget")
    if not isinstance(b, dict) or sorted(b) != sorted(POOL_KEYS):
        raise ReleaseError("approval budget must be exactly the pool shape %s (got %s)" % (
            sorted(POOL_KEYS), sorted(b) if isinstance(b, dict) else b))
    if b["scope"] != "pool":
        raise ReleaseError("approval budget scope must be 'pool', not %r (batch grants are not allowed here)" % b["scope"])
    if b["poolId"] != POOL_ID:
        raise ReleaseError("approval budget poolId must be %r" % POOL_ID)
    isint = lambda v: isinstance(v, int) and not isinstance(v, bool)
    if not isint(b["approvedVoiceMicroUsd"]) or not (0 < b["approvedVoiceMicroUsd"] <= POOL_MAX_MICRO_USD):
        raise ReleaseError("approvedVoiceMicroUsd must be an integer in 1..%d (got %r)" % (POOL_MAX_MICRO_USD, b["approvedVoiceMicroUsd"]))
    if not isint(b["maxTurns"]) or b["maxTurns"] != POOL_MAX_TURNS:
        raise ReleaseError("maxTurns must be exactly %d: the student loader accepts no other value (got %r)" % (POOL_MAX_TURNS, b["maxTurns"]))
    pricing = ap.get("pricingEvidenceSha256")
    if pricing is not None and not (isinstance(pricing, str) and HEX64.match(pricing)):
        raise ReleaseError("approval pricingEvidenceSha256 must be a 64-char lowercase hex sha256")
    return sha256_bytes(raw), {k: b[k] for k in POOL_KEYS}, pricing


def apply_grant_to_manifest(manifest, approval_sha, budget):
    sr = manifest.get("studentRelease")
    if not isinstance(sr, dict) or not isinstance(sr.get("approvedGrant"), dict):
        raise ReleaseError("base manifest has no studentRelease.approvedGrant to replace")
    prev = sr["approvedGrant"].get("approvalSha256")
    sr["approvedGrant"] = {"approvalSha256": approval_sha, "budget": dict(budget)}  # replaced in place, key position kept
    return prev


def apply_grant_to_config(cfg, approval_sha, budget, pricing):
    raw = (cfg.get("vars") or {}).get("R2L_STUDENT_VOICE_CONFIG")
    if not isinstance(raw, str):
        raise ReleaseError("base config has no string vars.R2L_STUDENT_VOICE_CONFIG to update")
    try:
        v = json.loads(raw)
    except json.JSONDecodeError:
        raise ReleaseError("base R2L_STUDENT_VOICE_CONFIG is not valid JSON")
    if not isinstance(v, dict) or v.get("format") != "read2lead-student-voice-v1":
        raise ReleaseError("base R2L_STUDENT_VOICE_CONFIG is not a read2lead-student-voice-v1 object")
    for k in ("budget", "approvalSha256"):
        if k not in v:
            raise ReleaseError("base R2L_STUDENT_VOICE_CONFIG lacks %r" % k)
    v["budget"] = dict(budget)
    v["approvalSha256"] = approval_sha
    if pricing is not None:
        v["pricingEvidenceSha256"] = pricing
    new = json.dumps(v, separators=(",", ":"))
    if len(new) > 4096:
        raise ReleaseError("new R2L_STUDENT_VOICE_CONFIG is %d chars; the loader refuses more than 4096" % len(new))
    cfg["vars"]["R2L_STUDENT_VOICE_CONFIG"] = new


def apply_assessor_to_config(cfg, model):
    """Rewrite ONLY assessorModel in the student voice var. Returns the previous value."""
    if model not in ASSESSOR_MODELS:
        raise ReleaseError("--student-voice-assessor must be one of %s (got %r)" % (list(ASSESSOR_MODELS), model))
    raw = (cfg.get("vars") or {}).get("R2L_STUDENT_VOICE_CONFIG")
    if not isinstance(raw, str):
        raise ReleaseError("base config has no string vars.R2L_STUDENT_VOICE_CONFIG to update")
    try:
        v = json.loads(raw)
    except json.JSONDecodeError:
        raise ReleaseError("base R2L_STUDENT_VOICE_CONFIG is not valid JSON")
    if not isinstance(v, dict) or v.get("format") != "read2lead-student-voice-v1" or "assessorModel" not in v:
        raise ReleaseError("base R2L_STUDENT_VOICE_CONFIG is not a read2lead-student-voice-v1 object with assessorModel")
    previous = v["assessorModel"]
    v["assessorModel"] = model  # same key position: only this value changes
    new = json.dumps(v, separators=(",", ":"))
    if len(new) > 4096:
        raise ReleaseError("new R2L_STUDENT_VOICE_CONFIG is %d chars; the loader refuses more than 4096" % len(new))
    cfg["vars"]["R2L_STUDENT_VOICE_CONFIG"] = new
    return previous


def run_grant_loader_check(out, manifest_path, cfg_path):
    """Run the candidate's own JS loader against the produced grant + var. Must come back enabled."""
    r = subprocess.run(["node", str(GRANT_CHECK_SCRIPT), "--source-root", str(out / "source"),
                        "--manifest", str(manifest_path), "--config", str(cfg_path)], capture_output=True, text=True)
    line = (r.stdout.strip().splitlines() or [""])[-1]
    try:
        res = json.loads(line)
    except json.JSONDecodeError:
        raise ReleaseError("student voice loader check crashed: %s" % (r.stderr.strip() or r.stdout.strip())[:400])
    if r.returncode != 0 or not res.get("ok"):
        raise ReleaseError("student voice loader check FAILED: loader says %s" % (res.get("reason") or res.get("error")))
    return res


# ---------------------------------------------------------------- build env

def check_build_env(env_file, dist):
    env = load_json(env_file, "--build-env file")
    if not isinstance(env, dict):
        raise ReleaseError("--build-env must be a JSON object of PUBLIC_* name -> string")
    values = {k: v for k, v in env.items() if not k.startswith("_")}
    for k, v in values.items():
        if not k.startswith("PUBLIC_") or not isinstance(v, str):
            raise ReleaseError("--build-env may only hold PUBLIC_* string values; bad key %r" % k)
    verified, notes = [], []
    # PUBLIC_R2L_V3: compiled flags chunk is `return!0` when on, `?v3=1`-gated when off.
    flags = sorted((dist / "_astro").glob("flags.*.js"))
    if flags:
        compiled_on = any("return!0" in f.read_text() for f in flags)
        compiled_gated = any('get("v3")==="1"' in f.read_text() for f in flags)
        want_on = values.get("PUBLIC_R2L_V3") == "1"
        if want_on and not compiled_on:
            raise ReleaseError("build-env says PUBLIC_R2L_V3=1 but dist flags chunk is v3-gated: dist was built with a different env")
        if not want_on and compiled_on and not compiled_gated:
            raise ReleaseError("build-env has PUBLIC_R2L_V3 unset but dist flags chunk is hard-ON: dist was built with a different env")
        verified.append("PUBLIC_R2L_V3")
    else:
        raise ReleaseError("dist/_astro/flags.*.js not found: cannot verify the build env against dist (refusing to skip)")
    lesson = dist / "read2lead/lesson/index.html"
    if not lesson.exists():
        raise ReleaseError("dist/read2lead/lesson/index.html not found: cannot verify the build env against dist (refusing to skip)")
    t = lesson.read_text()
    for var, attr in (("PUBLIC_R2L_W1", "data-r2l-w1-ssr"), ("PUBLIC_R2L_V21", "data-r2l-v21-ssr")):
        m = re.search(attr + r'="([01])"', t)
        if not m:
            raise ReleaseError("marker %s not found in dist lesson page: cannot verify %s (refusing to skip)" % (attr, var))
        want = "1" if values.get(var) == "1" else "0"
        if m.group(1) != want:
            raise ReleaseError("build-env %s implies %s=%s but dist lesson page has %s: dist built with a different env" % (var, attr, want, m.group(1)))
        verified.append(var)
    return {"env": values, "verifiedAgainstDist": verified, "notes": notes, "file": str(env_file)}


# ---------------------------------------------------------------- page checks

ASTRO_REF = re.compile(r'''(?:src|href)=["'](/_astro/[^"'?#]+)''')
LOCAL_REF = re.compile(r'''(?:src|href)=["'](/[^"'?#<>]+\.''' + LOCAL_FILE_EXT + r''')["'?#]''')
INLINE_SCRIPT = re.compile(r"<script\b([^>]*)>(.*?)</script>", re.S)


def script_hashes_for(text):
    out = set()
    for attrs, script in INLINE_SCRIPT.findall(text):
        if script.strip() and not re.search(r"\bsrc\s*=", attrs):
            out.add("sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode())
    return out


JS_REF = re.compile(r'''["'`](?:\./|/_astro/)([\w.\-]+\.(?:js|mjs|css|woff2?))["'`]''')
CSS_URL = re.compile(r'''url\(\s*["']?([^)"']+)''')


def chunk_deps(assets, rel):
    """Return /_astro/ paths that file `rel` (an /_astro/ asset) refers to."""
    p = assets / rel.lstrip("/")
    if not p.is_file():
        return set()
    try:
        t = p.read_text(errors="replace")
    except OSError:
        return set()
    deps = set()
    if rel.endswith((".js", ".mjs")):
        for name in JS_REF.findall(t):
            deps.add("/_astro/" + name)
    elif rel.endswith(".css"):
        for u in CSS_URL.findall(t):
            if u.startswith("data:") or u.startswith("http"):
                continue
            if u.startswith("/_astro/"):
                deps.add(u.split("?")[0].split("#")[0])
            elif u.startswith("./") or re.match(r"^[\w.\-]+\.(woff2?|png|svg|jpe?g|webp)", u):
                deps.add("/_astro/" + u.lstrip("./").split("?")[0].split("#")[0])
    return deps


def check_astro_refs(assets, manifest):
    """Every /_astro/ file a page (or a chunk it loads) references must exist AND be allow-listed."""
    public = set(manifest["publicAssets"])
    problems = []
    for url in sorted(set(manifest["pages"].values())):
        page = assets / url.lstrip("/")
        if not page.is_file():
            problems.append("page file missing from candidate: %s" % url)
            continue
        text = page.read_text(errors="replace")
        seen, stack = set(), list(dict.fromkeys(ASTRO_REF.findall(text)))
        while stack:
            ref = stack.pop()
            if ref in seen:
                continue
            seen.add(ref)
            if not (assets / ref.lstrip("/")).is_file():
                problems.append("%s references %s which does not exist" % (url, ref))
                continue
            if ref not in public:
                problems.append("%s references %s which is NOT in publicAssets (it would 404)" % (url, ref))
            stack.extend(chunk_deps(assets, ref))
    if problems:
        raise ReleaseError("asset reference check failed:\n  - " + "\n  - ".join(problems))


# ---------------------------------------------------------------- new pages (--add-pages) and the unshipped-page detector

def parse_page_list(raw, flag):
    """'/a,/b' (or a list) -> ['/a', '/b'] with trailing slashes and a trailing /index.html stripped; refuses junk."""
    out = []
    for item in ([raw] if isinstance(raw, str) else (raw or [])):
        for part in item.split(","):
            part = part.strip()
            if not part:
                continue
            if part.endswith("/index.html"):
                part = part[: -len("/index.html")]
            part = part.rstrip("/")
            if not PAGE_PATH_RE.match(part):
                raise ReleaseError("%s: %r is not a page path under %s (lowercase letters, digits, - _ only)" % (flag, part, " or ".join(PAGE_PREFIXES)))
            out.append(part)
    return list(dict.fromkeys(out))


def add_pages_to_manifest(manifest, base_pages, add, dist):
    """Add `<p>` and `<p>/` -> `<p>/index.html` for each approved path. Returns the list of added manifest keys."""
    added = []
    for p in add:
        url = p + "/index.html"
        if p in base_pages or (p + "/") in base_pages:
            raise ReleaseError("--add-pages %s: the page already exists in the base manifest (existing pages are never modified or removed)" % p)
        if url in set(base_pages.values()):
            raise ReleaseError("--add-pages %s: the base manifest already serves %s" % (p, url))
        if not (dist / url.lstrip("/")).is_file():
            raise ReleaseError("--add-pages %s: dist file missing (%s): build dist/ from a commit that has the page" % (p, dist / url.lstrip("/")))
        manifest["pages"][p] = url
        manifest["pages"][p + "/"] = url
        added += [p, p + "/"]
    return added


def unshipped_dist_pages(dist, manifest):
    """Every dist HTML page under the gateway-served prefixes that the manifest does not serve (as /dir, /dir/ or its file)."""
    served = set(manifest["pages"].values())
    missing = []
    for rel in sorted(walk_files(dist)):
        if not rel.endswith(".html"):
            continue
        url = "/" + rel
        if not url.startswith(PAGE_PREFIXES):
            continue
        if url not in served:
            missing.append(url[: -len("/index.html")] if url.endswith("/index.html") else url)
    return missing


def check_unshipped_pages(dist, manifest, added, allowed):
    """FAIL unless every unshipped dist page was explicitly added or explicitly allowed. Returns the intentional list."""
    unshipped = unshipped_dist_pages(dist, manifest)
    bad = [u for u in unshipped if u not in set(allowed)]
    if bad:
        raise ReleaseError(
            "dist has page(s) the candidate does NOT serve (the Worker serves a page only through manifest.pages, so these would 404): %s\n"
            "  Ship them with --add-pages %s, or list them as intentional with --allow-unshipped-pages." % (", ".join(bad), ",".join(bad)))
    return unshipped


# ---------------------------------------------------------------- source sync

IMPORT_RE = re.compile(r'''(?:from|import)\s*\(?\s*['"](\.{1,2}/[^'"]+)['"]''')


def import_closure(root, entry):
    """Relative-import closure of `entry` inside tree `root`. Returns (found, unresolved)."""
    seen, unresolved, stack = set(), [], [entry]
    while stack:
        f = stack.pop()
        if f in seen:
            continue
        seen.add(f)
        p = root / f
        if not p.is_file() or p.suffix not in (".mjs", ".js", ".ts"):
            continue
        for m in IMPORT_RE.findall(p.read_text(errors="replace")):
            rel = os.path.normpath(os.path.join(os.path.dirname(f), m.split("?")[0])).replace(os.sep, "/")
            if (root / rel).is_file():
                stack.append(rel)
            else:
                unresolved.append((f, m))
    return seen, unresolved


def sync_source(repo, out, base_sha_log):
    base_files = [r for r in walk_files(out / "source")]
    changed, kept_base_only = [], []
    for rel in sorted(base_files):
        dst = out / "source" / rel
        src = repo / rel
        top = rel.split("/")[0]
        if top not in SOURCE_DIRS:
            continue
        if not src.is_file():
            kept_base_only.append(rel)
            continue
        if sha256_file(src) != sha256_file(dst):
            base_sha_log["source/" + rel] = sha256_file(dst)
            put(dst, src.read_bytes())
            changed.append(rel)
    # Pull in any file the current worker now imports that the base did not carry.
    added = []
    for _ in range(20):
        closure, unresolved = import_closure(out / "source", WORKER_ENTRY)
        todo = []
        for f, m in unresolved:
            rel = os.path.normpath(os.path.join(os.path.dirname(f), m.split("?")[0])).replace(os.sep, "/")
            if (repo / rel).is_file() and rel.split("/")[0] in SOURCE_DIRS:
                todo.append(rel)
        if not todo:
            break
        for rel in sorted(set(todo)):
            put(out / "source" / rel, (repo / rel).read_bytes())
            added.append(rel)
    closure, unresolved = import_closure(out / "source", WORKER_ENTRY)
    if unresolved:
        raise ReleaseError("worker source has unresolved relative imports: %s" % unresolved[:5])
    return changed, added, kept_base_only


# ---------------------------------------------------------------- main build

def active_bite_hooks():
    """Names of the test-only env hooks that are set. A real release must never run with one (they disable or weaken guards)."""
    return [n for n in (UNSAFE_ENV, NO_VERBATIM_ENV) if os.environ.get(n)]


def build(a):
    bite_hooks = active_bite_hooks()
    if bite_hooks:
        print("!!! WARNING: TEST BITE HOOKS ACTIVE (%s). This candidate is NOT a release: guards are weakened. Unset them. !!!"
              % ", ".join(bite_hooks), file=sys.stderr)
    base = Path(a.base).resolve()
    out = Path(a.out).resolve()
    repo = Path(a.repo).resolve()
    base_cfg = Path(a.base_config).resolve()
    dist = repo / "dist"

    if not base.is_dir():
        raise ReleaseError("base candidate dir missing: %s" % base)
    if not (base / MANIFEST_REL).is_file():
        raise ReleaseError("base manifest missing: %s" % (base / MANIFEST_REL))
    if not base_cfg.is_file():
        raise ReleaseError("base wrangler config missing: %s" % base_cfg)
    bc = load_json(base_cfg, "base wrangler config")
    if bc.get("name") != "read2lead-story-private-preview":
        raise ReleaseError("base config is not the production Worker config (name=%r, expected 'read2lead-story-private-preview'); a candidate's own wrangler.json is a local stub" % bc.get("name"))
    if "R2L_PREVIEW_STATE" not in [b.get("name") for b in (bc.get("durable_objects") or {}).get("bindings", [])]:
        raise ReleaseError("base config lacks the R2L_PREVIEW_STATE durable object binding: not the production Worker config")
    if not isinstance(bc.get("assets"), dict):
        raise ReleaseError("base config has no assets block")
    if out.exists():
        raise ReleaseError("out already exists (refusing to overwrite): %s" % out)
    if out == base or base in out.parents or out in base.parents:
        raise ReleaseError("out and base must be separate directories")
    if not (out.parent.is_dir()):
        raise ReleaseError("parent of out does not exist: %s" % out.parent)
    if not dist.is_dir():
        raise ReleaseError("repo dist/ missing: run the build first (%s)" % dist)
    head_time = int(git(repo, "log", "-1", "--format=%ct"))
    newest = max([f.stat().st_mtime for f in dist.rglob("*") if f.is_file()] or [0])
    if newest < head_time:
        raise ReleaseError("dist/ is older than the repo HEAD commit: rebuild it (newest dist file %s < HEAD %s)" % (
            time.strftime("%F %T", time.localtime(newest)), time.strftime("%F %T", time.localtime(head_time))))
    head = git(repo, "rev-parse", "HEAD")
    if not a.allow_dirty:
        dirty = git(repo, "status", "--porcelain", "--untracked-files=no", "--", *SOURCE_DIRS)
        if dirty:
            raise ReleaseError("repo has uncommitted changes in server source dirs (release from a clean commit, or pass --allow-dirty):\n" + dirty)
    build_env = check_build_env(a.build_env, dist)
    grant = load_voice_grant(a.student_voice_grant) if a.student_voice_grant else None
    assessor = getattr(a, "student_voice_assessor", None)
    if assessor is not None and assessor not in ASSESSOR_MODELS:
        raise ReleaseError("--student-voice-assessor must be one of %s (got %r)" % (list(ASSESSOR_MODELS), assessor))

    base_manifest = json.loads((base / MANIFEST_REL).read_text())
    for k in ("pages", "publicAssets", "scriptHashes"):
        if k not in base_manifest:
            raise ReleaseError("base manifest lacks %r" % k)
    add_pages = parse_page_list(getattr(a, "add_pages", None), "--add-pages")
    allow_unshipped = parse_page_list(getattr(a, "allow_unshipped_pages", None), "--allow-unshipped-pages")
    overlap = sorted(set(add_pages) & set(allow_unshipped))
    if overlap:
        raise ReleaseError("a page cannot be both added and allowed-unshipped: %s" % overlap)

    # --- guard snapshot of the base BEFORE we touch anything
    before = snapshot_stat(base)
    base_sha_log = {}  # rel (candidate-relative) -> sha of the base file we are about to replace
    full_before = {r: sha256_file(base / r) for r in before} if a.full_verify else None

    try:
        try:
            shutil.copytree(base, out, symlinks=True, copy_function=os.link)
        except OSError as e:
            raise ReleaseError("hard-link copy failed (out must be on the same filesystem as base): %s" % e)

        manifest = json.loads(json.dumps(base_manifest))
        added_page_keys = add_pages_to_manifest(manifest, base_manifest["pages"], add_pages, dist)
        assets = out / "assets"
        changed_assets, missing_pages = [], []

        # pages
        for url in sorted(set(manifest["pages"].values())):
            src = dist / url.lstrip("/")
            dst = assets / url.lstrip("/")
            if not src.is_file():
                missing_pages.append(url)
                continue
            if not dst.is_file() or src.read_bytes() != dst.read_bytes():
                if dst.is_file():
                    base_sha_log["assets" + url] = sha256_file(dst)
                put(dst, src.read_bytes())
                changed_assets.append("assets" + url)

        # _astro chunks
        added_public = []
        if (dist / "_astro").is_dir():
            for p in sorted((dist / "_astro").rglob("*")):
                if not p.is_file():
                    continue
                rel = "/" + p.relative_to(dist).as_posix()
                dst = assets / rel.lstrip("/")
                if not dst.is_file() or p.read_bytes() != dst.read_bytes():
                    if dst.is_file():
                        base_sha_log["assets" + rel] = sha256_file(dst)
                    put(dst, p.read_bytes())
                    changed_assets.append("assets" + rel)
                if rel not in manifest["publicAssets"]:
                    manifest["publicAssets"].append(rel)
                    added_public.append(rel)

        # verbatim source assets (library.mjs / library.css): a candidate must NEVER inherit them from the base folder.
        # The base's copies may be stale, wrong, or (v99-v106) hard-linked across every saved release, so each is replaced
        # by a brand-new file (put() = write temp + rename) and the result is proved against the repo source.
        verbatim = {} if os.environ.get(NO_VERBATIM_ENV) else VERBATIM_ASSETS
        for rel, src_rel in sorted(verbatim.items()):
            src = repo / src_rel
            if not src.is_file():
                raise ReleaseError("verbatim asset source missing from repo: %s (needed for %s)" % (src_rel, rel))
            data = src.read_bytes()
            dst = out / rel
            if not dst.is_file() or dst.read_bytes() != data:
                if dst.is_file():
                    base_sha_log[rel] = sha256_file(dst)
                put(dst, data)
                changed_assets.append(rel)
            pub = "/" + rel[len("assets/"):]
            if pub not in manifest["publicAssets"]:
                manifest["publicAssets"].append(pub)
                added_public.append(pub)
        manifest["publicAssets"] = sorted(set(manifest["publicAssets"]))

        # CSP script hashes (add-only, exactly as the previous releases did)
        hashes = set(manifest["scriptHashes"])
        for url in set(manifest["pages"].values()):
            pg = assets / url.lstrip("/")
            if pg.is_file():
                hashes |= script_hashes_for(pg.read_text(errors="replace"))
        added_hashes = sorted(hashes - set(base_manifest["scriptHashes"]))
        manifest["scriptHashes"] = sorted(hashes)

        check_astro_refs(assets, manifest)
        intentional_unshipped = check_unshipped_pages(dist, manifest, add_pages, allow_unshipped)

        # the ONE explicit exception: studentRelease.approvedGrant, only when --student-voice-grant is given
        previous_approval = None
        if grant:
            previous_approval = apply_grant_to_manifest(manifest, grant[0], grant[1])

        # protected manifest fields
        for k in base_manifest:
            if k in MUTABLE_MANIFEST_KEYS:
                continue
            if k == "pages":  # additions only, and only the ones --add-pages named: every base entry must be unchanged
                if any(manifest["pages"].get(u) != v for u, v in base_manifest["pages"].items()) or \
                        set(manifest["pages"]) - set(base_manifest["pages"]) != set(added_page_keys):
                    raise ReleaseError("protected manifest field changed: pages (beyond --add-pages)")
                continue
            if grant and k == "studentRelease":
                strip = lambda d: {x: y for x, y in d.items() if x != "approvedGrant"}
                if strip(manifest[k]) != strip(base_manifest[k]) or set(manifest[k]) != set(base_manifest[k]):
                    raise ReleaseError("protected manifest field changed: studentRelease (beyond approvedGrant)")
            elif manifest[k] != base_manifest[k]:
                raise ReleaseError("protected manifest field changed: %s" % k)
        if set(manifest) != set(base_manifest):
            raise ReleaseError("manifest keys changed")

        manifest_changed = (manifest["publicAssets"] != base_manifest["publicAssets"]
                            or manifest["scriptHashes"] != base_manifest["scriptHashes"]
                            or manifest != base_manifest)
        if manifest_changed:
            base_sha_log[MANIFEST_REL] = sha256_file(out / MANIFEST_REL)
            put(out / MANIFEST_REL, json.dumps(manifest, separators=(",", ":")).encode())

        # server source
        src_changed, src_added, src_base_only = sync_source(repo, out, base_sha_log)

        # soft check: other local files pages reference but the bundle lacks
        unresolved_local = []
        for url in sorted(set(manifest["pages"].values())):
            pg = assets / url.lstrip("/")
            if pg.is_file():
                for ref in set(LOCAL_REF.findall(pg.read_text(errors="replace"))):
                    if not ref.startswith("/_astro/") and not (assets / ref.lstrip("/")).is_file():
                        unresolved_local.append("%s -> %s" % (url, ref))
        stale_public = [r for r in manifest["publicAssets"] if not (assets / r.lstrip("/")).is_file()]

        # --- protected content: everything under assets/__private except package.json
        protected_count = 0
        priv = out / "assets/__private"
        for rel in walk_files(priv):
            if rel == "package.json":
                continue
            o, b = priv / rel, base / "assets/__private" / rel
            if not b.is_file():
                raise ReleaseError("protected file appeared that is not in base: __private/%s" % rel)
            if not os.path.samefile(o, b) and sha256_file(o) != sha256_file(b):
                raise ReleaseError("protected file differs from base: __private/%s" % rel)
            protected_count += 1
        base_priv = {r for r in walk_files(base / "assets/__private") if r != "package.json"}
        out_priv = {r for r in walk_files(priv) if r != "package.json"}
        if base_priv != out_priv:
            raise ReleaseError("protected file set changed: %s" % sorted(base_priv ^ out_priv)[:5])

        # --- wrangler config
        cfg = load_json(base_cfg, "base wrangler config")
        manifest_sha = sha256_file(out / MANIFEST_REL)
        cfg["main"] = str(out / "source" / WORKER_ENTRY)
        cfg["assets"]["directory"] = str(out / "assets")
        cfg.setdefault("vars", {})["R2L_PREVIEW_PACKAGE_SHA256"] = manifest_sha
        if grant:
            apply_grant_to_config(cfg, grant[0], grant[1], grant[2])
        previous_assessor = apply_assessor_to_config(cfg, assessor) if assessor else None
        cfg_path = out / "wrangler.release.json"
        for name in ("wrangler.release.json", "candidate-proof.json"):
            if (base / name).is_file():  # generation 2+: these are hard-linked from the previous release
                base_sha_log[name] = sha256_file(base / name)
        put(cfg_path, (json.dumps(cfg, indent=2) + "\n").encode())
        grant_proof = None
        assessor_proof = None
        loader = run_grant_loader_check(out, out / MANIFEST_REL, cfg_path) if (grant or assessor) else None
        if assessor:
            assessor_proof = {"assessorModel": assessor, "previousAssessorModel": previous_assessor,
                              "loaderCheck": {"enabled": loader["enabled"], "reason": loader["reason"],
                                              "checkedAt": loader["checkedAt"]}}
        if grant:
            grant_proof = {"approvalFile": str(Path(a.student_voice_grant).resolve()), "approvalSha256": grant[0],
                           "budget": grant[1], "previousApprovalSha256": previous_approval,
                           "loaderCheck": {"enabled": loader["enabled"], "reason": loader["reason"],
                                           "checkedAt": loader["checkedAt"]}}

        proof = {
            "status": "PASS" if not bite_hooks else "NOT-A-RELEASE: test bite hooks active",
            "biteHooksActive": bite_hooks,
            "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "base": str(base),
            "baseManifestSha256": sha256_file(base / MANIFEST_REL),
            "repo": str(repo),
            "repoCommit": head,
            "buildEnv": build_env,
            "changedAssets": changed_assets,
            "pagesMissingFromDistKeptFromBase": missing_pages,
            "addedPages": added_page_keys,
            "unshippedDistPagesAllowed": intentional_unshipped,
            "publicAssetsAdded": added_public,
            "scriptHashesAdded": added_hashes,
            "manifestChanged": manifest_changed,
            "manifestSha256": manifest_sha,
            "sourceChanged": src_changed,
            "sourceAdded": src_added,
            "sourceBaseOnlyKept": src_base_only,
            "protectedFilesVerified": protected_count,
            "baseFilesStatChecked": len(before),
            "baseFullShaVerified": bool(a.full_verify),
            "warnings": {
                "localRefsNotInBundle": unresolved_local,
                "publicAssetsWithoutFile": len(stale_public),
            },
            "wranglerConfig": str(cfg_path),
        }
        if grant_proof:
            proof["studentVoiceGrant"] = grant_proof
        if assessor_proof:
            proof["studentVoiceAssessor"] = assessor_proof
        put(out / "candidate-proof.json", (json.dumps(proof, indent=2) + "\n").encode())

        # --- post-condition: the verbatim assets in the candidate ARE the repo source, byte for byte, 
        for rel, src_rel in sorted(verbatim.items()):
            if sha256_file(out / rel) != sha256_file(repo / src_rel):
                raise ReleaseError("candidate %s does not equal repo %s (sha256 mismatch)" % (rel, src_rel))

        # --- base guard (LAST step: runs after every write this tool makes):
        # nothing in base moved, changed or appeared
        after = snapshot_stat(base)
        if after != before:
            moved = sorted(set(before) ^ set(after)) + sorted(k for k in before if k in after and before[k] != after[k])
            raise ReleaseError("BASE CANDIDATE WAS MODIFIED (hard-link write-through?): %s" % moved[:10])
        for rel, h in base_sha_log.items():
            if sha256_file(base / rel) != h:
                raise ReleaseError("BASE FILE CONTENT CHANGED for %s" % rel)
        if full_before is not None:
            for r, h in full_before.items():
                if sha256_file(base / r) != h:
                    raise ReleaseError("BASE FILE CONTENT CHANGED (full verify) for %s" % r)
        return proof, cfg_path
    except BaseException:
        if out.exists() and not a.keep_failed:
            shutil.rmtree(out)  # hard links only; never touches the base files' data
        raise


def print_next(proof, cfg_path):
    if proof.get("biteHooksActive"):
        print("\nNOT A RELEASE: bite hooks active %s. No upload/deploy steps printed." % proof["biteHooksActive"])
        return
    short = proof["repoCommit"][:8]
    print("\nNOT UPLOADED. NOT DEPLOYED. Next steps (Elon runs these; this tool does not):\n")
    print("  1. Rehearse locally:  node scripts/r2l-release/rehearse.mjs --candidate %s --repo %s" % (Path(proof["wranglerConfig"]).parent, proof["repo"]))
    print("  2. Upload a version (does NOT change live traffic):")
    print("       npx %s versions upload --config %s --message \"R2L %s\"" % (WRANGLER, cfg_path, short))
    print("  3. Deploy it at 100% (this IS the production switch):")
    print("       npx %s versions deploy <NEW_VERSION_ID>@100%% --config %s -y" % (WRANGLER, cfg_path))
    print("  4. Rollback = deploy the previous version id again (see docs/R2L_WORKER_RELEASE.md):")
    print("       npx %s versions deploy <PREVIOUS_VERSION_ID>@100%% --config %s -y" % (WRANGLER, cfg_path))
    print("     (find it first: npx %s deployments list --config %s)" % (WRANGLER, cfg_path))
    print("     NEVER roll back to pre-SQL versions c98c2283 / fb68ea38.")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", required=True)
    ap.add_argument("--base-config", required=True)
    ap.add_argument("--repo", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--build-env", required=True)
    ap.add_argument("--full-verify", action="store_true", help="sha256 every base file before and after (slow on the real 6 GB base)")
    ap.add_argument("--allow-dirty", action="store_true")
    ap.add_argument("--student-voice-grant", metavar="APPROVAL_JSON",
                    help="swap ONLY studentRelease.approvedGrant + the matching R2L_STUDENT_VOICE_CONFIG fields to this pool approval")
    ap.add_argument("--student-voice-assessor", choices=ASSESSOR_MODELS, metavar="{gpt-oss-120b,gpt-oss-20b}",
                    help="rewrite ONLY assessorModel in R2L_STUDENT_VOICE_CONFIG (default: leave the base value alone)")
    ap.add_argument("--add-pages", metavar="PATH[,PATH]",
                    help="NEW pages to ship, e.g. /read2lead/homework (approved per release; existing pages are refused)")
    ap.add_argument("--allow-unshipped-pages", metavar="PATH[,PATH]",
                    help="dist pages that are intentionally NOT served by the Worker (otherwise an unshipped dist page fails the build)")
    ap.add_argument("--keep-failed", action="store_true", help="keep the out dir when the run fails")
    a = ap.parse_args(argv)
    try:
        proof, cfg_path = build(a)
    except ReleaseError as e:
        print("FAIL: %s" % e, file=sys.stderr)
        return 1
    summary = {k: (len(v) if isinstance(v, list) else v) for k, v in proof.items()
               if k in ("status", "repoCommit", "changedAssets", "publicAssetsAdded", "scriptHashesAdded", "sourceChanged",
                        "sourceAdded", "addedPages", "protectedFilesVerified", "baseFilesStatChecked", "manifestChanged", "manifestSha256")}
    print("PASS " + json.dumps(summary, indent=2))
    print("changed assets:", proof["changedAssets"][:40])
    print("changed source:", proof["sourceChanged"], proof["sourceAdded"])
    print("proof: %s" % (Path(cfg_path).parent / "candidate-proof.json"))
    print_next(proof, cfg_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
