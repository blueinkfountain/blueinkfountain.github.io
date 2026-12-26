#!/usr/bin/env python3
"""Mirror every reMarkable document to PDFs over the tablet's USB web interface.

No SSH key / developer mode is needed. On the tablet turn on
Settings > Storage > USB web interface, connect the cable, then run:

    python3 scripts/rm_pull.py                # pull the "1. Math Note" folder -> untexed/<YYMMDD>/
    python3 scripts/rm_pull.py --list         # only print the folder tree
    python3 scripts/rm_pull.py --limit 3      # try the first 3 documents (into a test folder)
    python3 scripts/rm_pull.py --build        # pull, then run build_untexed_records.py

The tree is written into a hidden staging folder first and renamed to
untexed/<YYMMDD> only when every document downloaded and passed the PDF check,
so a failed run never leaves a half-finished snapshot. Re-running resumes: PDFs
already in the staging folder are kept. Documents unchanged since the previous pull
(same id, same modified time, same path) are hard-linked instead of downloaded again.
Only the tablet folder "1. Math Note" is pulled by default, and its contents land directly in
the snapshot (Research/, Road to GTM/, Solution/, Undergraduate/ ...), like the old RCU snapshots.
Snapshots are published on a public site, so any other folder is refused, and nothing is
published if the staging folder holds a file that is not in the tablet's current list.
Standard library only.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT_ROOT = ROOT / "untexed"
MANIFEST = SNAPSHOT_ROOT / ".rm_manifest.json"
EXPECTED_RATIO = 3 / 4  # rM2 and Paper Pro screens are both 3:4
DEFAULT_ROOT = "1. Math Note"  # the ONLY tablet folder that may be pulled; its contents become the snapshot root


def log(*a):
    print(*a, flush=True)


class Tablet:
    def __init__(self, host, timeout):
        self.base = f"http://{host}/"
        self.timeout = timeout

    def request(self, path, timeout=None):
        """The web UI answers POST (older notes show GET); try POST then GET."""
        url = self.base + path
        last = None
        for method in ("POST", "GET"):
            data = b"" if method == "POST" else None
            req = urllib.request.Request(url, data=data, method=method)
            try:
                with urllib.request.urlopen(req, timeout=timeout or self.timeout) as r:
                    return r.read(), r.headers.get("Content-Type", "")
            except urllib.error.HTTPError as e:
                last = e
                if e.code not in (404, 405, 501):
                    raise
        raise last

    def ping(self):
        urllib.request.urlopen(self.base, timeout=5).read(1)

    def listing(self, folder_id):
        body, ctype = self.request("documents/" + urllib.parse.quote(folder_id))
        return json.loads(body.decode("utf-8"))

    def download(self, doc_id, dest_tmp, timeout):
        body, ctype = self.request(f"download/{urllib.parse.quote(doc_id)}/placeholder", timeout=timeout)
        if "json" in ctype.lower():
            raise RuntimeError("tablet returned an error: " + body[:300].decode("utf-8", "replace"))
        Path(dest_tmp).write_bytes(body)


def clean(name):
    name = name.replace("/", "_").replace("\x00", "").strip().rstrip(".")
    return name or "Untitled"


def walk(tab, folder_id="", parts=()):
    """Yield (relative_path_parts, item) for every document, depth first."""
    items = tab.listing(folder_id)
    seen = {}
    for it in sorted(items, key=lambda i: (i.get("VissibleName") or i.get("VisibleName") or "")):
        name = clean(it.get("VissibleName") or it.get("VisibleName") or it.get("ID", ""))
        is_doc = "fileType" in it or it.get("Type") == "DocumentType"
        key = (name.lower(), is_doc)
        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            name = f"{name} ({seen[key]})"
        if is_doc:
            yield parts + (name + ".pdf",), it
        else:
            yield from walk(tab, it["ID"], parts + (name,))


def pdf_ok(path):
    p = Path(path)
    if not p.is_file() or p.stat().st_size < 600:
        return False, "file too small"
    with open(p, "rb") as f:
        head = f.read(8)
        f.seek(max(0, p.stat().st_size - 2048))
        tail = f.read()
    if not head.startswith(b"%PDF"):
        return False, "not a PDF"
    if b"%%EOF" not in tail:
        return False, "truncated (no %%EOF)"
    return True, ""


def unexpected_files(stage, allowed):
    """Files in the staging folder that are not in the tablet's list (Finder's .DS_Store aside)."""
    allowed = {str(rel) for rel in allowed}
    return sorted(
        str(p.relative_to(stage)) for p in stage.rglob("*")
        if (p.is_symlink() or not p.is_dir()) and p.name != ".DS_Store"
        and str(p.relative_to(stage)) not in allowed
    )


def stop_if_unexpected(stage, allowed):
    extra = unexpected_files(stage, allowed)
    if extra:
        shown = "\n".join("  - " + name for name in extra[:20])
        more = f"\n  ... and {len(extra) - 20} more" if len(extra) > 20 else ""
        sys.exit(f"STOPPED, nothing was published: {len(extra)} file(s) in the staging folder are not in "
                 f'"{DEFAULT_ROOT}" on the tablet:\n{shown}{more}\n'
                 f"They are left over from an earlier run. Delete this folder and run again:\n  {stage}")


def page_info(path):
    try:
        import fitz  # PyMuPDF, already used by build_untexed_records.py
        d = fitz.open(path)
        r = d[0].rect
        return len(d), round(r.width), round(r.height)
    except Exception:
        return None


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_manifest():
    try:
        return json.loads(MANIFEST.read_text())
    except Exception:
        return {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="10.11.99.1", help="tablet address (default USB: 10.11.99.1)")
    ap.add_argument("--root", default=DEFAULT_ROOT,
                    help=f'only "{DEFAULT_ROOT}" is accepted; any other folder is refused')
    ap.add_argument("--date", default=datetime.now().strftime("%y%m%d"), help="snapshot folder name")
    ap.add_argument("--list", action="store_true", help="only list the tree")
    ap.add_argument("--limit", type=int, help="only the first N documents (written to a _test folder)")
    ap.add_argument("--only", help="only documents whose path starts with this text")
    ap.add_argument("--skip-epub", action="store_true", help="skip EPUB documents")
    ap.add_argument("--force", action="store_true", help="replace an existing snapshot of the same date")
    ap.add_argument("--allow-partial", action="store_true", help="publish even if some documents failed")
    ap.add_argument("--retries", type=int, default=3)
    ap.add_argument("--timeout", type=int, default=900, help="seconds allowed for one download")
    ap.add_argument("--no-reuse", action="store_true", help="download everything again")
    ap.add_argument("--build", action="store_true", help="run build_untexed_records.py after publishing")
    a = ap.parse_args()
    if a.root != DEFAULT_ROOT:
        sys.exit(f'Refused: only the tablet folder "{DEFAULT_ROOT}" may be pulled (got "{a.root}").')

    tab = Tablet(a.host, 30)
    try:
        tab.ping()
    except Exception as e:
        sys.exit(f"Cannot reach the tablet at {a.host} ({e}).\n"
                 "Plug in the cable and turn on Settings > Storage > USB web interface on the tablet,\n"
                 "then check that http://10.11.99.1 opens in a browser.")

    log("Reading folder tree ...")
    folders = [i for i in tab.listing("") if "fileType" not in i and i.get("Type") != "DocumentType"]
    names = [i.get("VissibleName") or i.get("VisibleName") or "" for i in folders]
    top = [i for i, name in zip(folders, names) if name.strip() == DEFAULT_ROOT]
    if not top:
        sys.exit(f'Folder "{DEFAULT_ROOT}" not found on the tablet. Top-level folders: {names}')
    if len(top) > 1:
        sys.exit(f'Refused: the tablet has {len(top)} folders named "{DEFAULT_ROOT}". Rename one and run again.')
    start_id = top[0].get("ID")
    if not start_id:  # an empty id would mean "the whole tablet"
        sys.exit(f'Refused: the tablet gave no id for "{DEFAULT_ROOT}".')
    docs = list(walk(tab, start_id))
    if a.only:
        docs = [d for d in docs if "/".join(d[0]).startswith(a.only)]
    if a.skip_epub:
        docs = [d for d in docs if d[1].get("fileType") != "epub"]
    log(f"{len(docs)} documents")
    if a.list:
        for parts, it in docs:
            log(f"  {'/'.join(parts)}  [{it.get('fileType', '?')}]")
        return
    if a.limit:
        docs = docs[: a.limit]

    SNAPSHOT_ROOT.mkdir(exist_ok=True)
    final = SNAPSHOT_ROOT / (a.date + ("_test" if a.limit or a.only else ""))
    stage = SNAPSHOT_ROOT / f".rm_stage_{final.name}"
    if final.exists() and not a.force:
        sys.exit(f"{final} already exists. Use --force to replace it or --date to pick another name.")
    stage.mkdir(exist_ok=True)
    stop_if_unexpected(stage, [Path(*parts) for parts, _ in docs])

    manifest = {} if a.no_reuse else load_manifest()
    new_manifest = {}
    failed, reused, downloaded = [], 0, 0
    sizes = {}
    for n, (parts, it) in enumerate(docs, 1):
        rel = Path(*parts)
        out = stage / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        doc_id, modified = it["ID"], it.get("ModifiedClient", "")
        tag = f"[{n}/{len(docs)}] {rel}"
        ok, _ = pdf_ok(out)
        if ok:
            log(tag, "(already in staging)")
        else:
            old = manifest.get(doc_id)
            old_file = SNAPSHOT_ROOT / old["snapshot"] / old["path"] if old else None
            if old and old["modified"] == modified and old["path"] == str(rel) and old_file.is_file() \
                    and pdf_ok(old_file)[0] and modified:
                try:
                    if out.exists():
                        out.unlink()
                    os.link(old_file, out)
                except OSError:
                    shutil.copy2(old_file, out)
                reused += 1
                log(tag, "(unchanged, reused)")
                ok = True
            else:
                for attempt in range(1, a.retries + 1):
                    tmp = out.with_suffix(".part")
                    try:
                        t0 = time.time()
                        tab.download(doc_id, tmp, a.timeout)
                        good, why = pdf_ok(tmp)
                        if not good:
                            raise RuntimeError(why)
                        os.replace(tmp, out)
                        downloaded += 1
                        log(tag, f"{out.stat().st_size // 1024} KB, {time.time() - t0:.0f}s")
                        ok = True
                        break
                    except Exception as e:
                        if tmp.exists():
                            tmp.unlink()
                        log(tag, f"attempt {attempt} failed: {e}")
                        time.sleep(2 * attempt)
        if not ok:
            failed.append(str(rel))
            continue
        info = page_info(out)
        if info:
            sizes[(info[1], info[2])] = sizes.get((info[1], info[2]), 0) + 1
        new_manifest[doc_id] = {"path": str(rel), "modified": modified, "snapshot": final.name, "sha": None}

    if sizes:
        log("Page sizes (pt) -> documents:", dict(sorted(sizes.items(), key=lambda x: -x[1])[:6]))
        odd = [s for s in sizes if abs(s[0] / s[1] - EXPECTED_RATIO) > 0.02]
        if odd:
            log("WARNING: pages that are not 3:4:", odd)

    if failed and not a.allow_partial:
        log(f"\n{len(failed)} document(s) failed, nothing was published:")
        for f in failed:
            log("  -", f)
        sys.exit(f"Run again to resume (staging kept in {stage}), or use --allow-partial.")

    # Last check before publishing: exactly the documents pulled in this run, nothing else.
    stop_if_unexpected(stage, [v["path"] for v in new_manifest.values()])
    if final.exists():
        shutil.rmtree(final)
    os.replace(stage, final)
    if not (a.limit or a.only):
        merged = {**manifest, **new_manifest}
        tmp = MANIFEST.with_suffix(".tmp")
        tmp.write_text(json.dumps(merged, ensure_ascii=False))
        os.replace(tmp, MANIFEST)
    log(f"\nDone: {downloaded} downloaded, {reused} reused, {len(failed)} failed -> {final}")
    if failed:
        log("Skipped:", ", ".join(failed))
    if a.build and not (a.limit or a.only):
        venv_py = ROOT / ".venv" / "bin" / "python"
        py = str(venv_py) if venv_py.exists() else sys.executable
        subprocess.run([py, str(ROOT / "scripts" / "build_untexed_records.py")], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
