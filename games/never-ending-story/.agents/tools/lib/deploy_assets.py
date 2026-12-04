#!/usr/bin/env python3
"""Workers Static Assets deploy scripts for nes-game (NEG-44). Used by nes-deploy.sh --static-assets.

Writes Cloudflare MCP `execute` scripts. Nothing here calls Cloudflare. Upload JWTs are only ever
written into box files (via `CallDynamicTool write_to_file: true` results) and never printed.

  prepare  STAGE OUT [--prev-manifest FILE]
      STAGE = output of scripts/cloudflare/stage-assets.mjs (STAGE/_headers + STAGE/never/...).
      Writes OUT/assets-manifest.json and either
        cf/assets-one-shot.js     (expected changed bytes <= BATCH: session + upload + put worker in one call), or
        cf/assets-session.js      (multi-step: returns {jwt, buckets}; run with write_to_file).
  ingest-session OUT SESSION_RESULT
      Writes cf/assets-upN.js (each embeds the session JWT + <= BATCH of base64) and, if no buckets,
      cf/put-worker-assets.js straight away.
  ingest-upload OUT LAST_UPLOAD_RESULT
      Takes the completion JWT from the upload that returned it and writes cf/put-worker-assets.js.
  upload-local OUT SESSION_RESULT
      Box upload (default since 0.7.2; the MCP sandbox cannot send the upload JWT). POSTs each bucket
      from this box to api.cloudflare.com with the session JWT as Bearer (read from the file, never
      printed or put on a command line), then writes cf/put-worker-assets.js and deletes SESSION_RESULT.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import sys
from pathlib import Path

from observability import load_observability

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deploy_prepare import MIME, PROD_D1_ID, PROD_KV_ID, PROD_WORKER, refuse_worker, mime_for, load_secrets_store_bindings  # noqa: E402

BATCH_CHARS = 2_200_000
# The MCP sandbox fetch cannot send the upload JWT (401, 0.7.2 deploy), so the in-MCP one-shot / assets-upN
# paths are off; uploads go from the box (upload-local). Kept for reference only.
MCP_UPLOAD = False
RUN_WORKER_FIRST = [
    "/never", "/never/", "/never/index.html", "/never/god.html", "/never/god", "/never/god/*",
    "/never/callback", "/never/s/*", "/never/r/*", "/never/api/*", "/never/modules.json",
]
ASSET_CONFIG = {"html_handling": "none", "not_found_handling": "none", "run_worker_first": RUN_WORKER_FIRST}


def file_hash(body: bytes, path: Path) -> str:
    # Same scheme as Cloudflare's direct-upload example: sha256(base64 + ext), first 32 hex chars.
    ext = path.suffix[1:]
    return hashlib.sha256(base64.b64encode(body) + ext.encode()).hexdigest()[:32]


def build_manifest(stage: Path) -> tuple[dict, dict]:
    manifest, files = {}, {}
    for p in sorted(stage.rglob("*")):
        if not p.is_file() or p.name.startswith(".") or p.parent == stage:  # _headers goes in config, not the manifest
            continue
        rel = "/" + p.relative_to(stage).as_posix()
        if not rel.startswith("/never/"):
            raise SystemExit(f"error: {rel} is outside /never/ (prod base only)")
        body = p.read_bytes()
        h = file_hash(body, p)
        manifest[rel] = {"hash": h, "size": len(body)}
        files[h] = {"path": str(p), "ct": mime_for(p)}
    if len(manifest) > 20000:
        raise SystemExit("error: more than 20,000 assets (Workers Free limit)")
    if any(v["size"] > 25 * 1024 * 1024 for v in manifest.values()):
        raise SystemExit("error: an asset is larger than 25 MiB")
    return manifest, files


GUARD = '''  const WORKER = "nes-game";
  if (WORKER !== "nes-game") throw new Error("refusing non-prod worker");
  const A = "/accounts/" + accountId;'''

UPLOAD_FN = '''  const upload = async (jwt, parts) => {
    const fd = new FormData();
    for (const [hash, b64, ct] of parts) fd.append(hash, new Blob([b64], { type: ct }), hash);
    const res = await fetch("https://api.cloudflare.com/client/v4" + A + "/workers/assets/upload?base64=true", {
      method: "POST", headers: { Authorization: "Bearer " + jwt }, body: fd,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) throw new Error("assets upload failed " + res.status + " " + JSON.stringify(j.errors || []));
    return { status: res.status, jwt: (j.result && j.result.jwt) || null };
  };'''


def put_worker_body(worker_source: str, headers_text: str, jwt_expr: str, wrangler: Path | None = None, hint: Path | str | None = None) -> str:
    """JS statements that PUT the Worker with the assets binding + config. jwt_expr is a JS expression."""
    obs = json.dumps(load_observability(wrangler, hint))
    store = json.dumps(load_secrets_store_bindings(wrangler))
    return f'''  const PROD_KV = {json.dumps(PROD_KV_ID)};
  const PROD_D1 = {json.dumps(PROD_D1_ID)};
  const storeBindings = {store};
  const settings = await cloudflare.request({{ method: "GET", path: A + "/workers/scripts/" + WORKER + "/settings" }});
  const raw = (settings.result && settings.result.bindings) || [];
  const bindings = [];
  for (const b of raw) {{
    if (b.name === "APP_BASE") {{ if (/dev/i.test(String(b.text || ""))) throw new Error("live APP_BASE looks like dev; abort"); continue; }}
    if (b.type === "secret_text" || b.type === "secret_key" || b.type === "secrets_store_secret" || b.type === "assets") continue;
    const copy = {{ type: b.type, name: b.name }};
    if (b.namespace_id) copy.namespace_id = b.namespace_id;
    if (b.id) copy.id = b.id;
    if (typeof b.text === "string" && b.type === "plain_text") copy.text = b.text;
    bindings.push(copy);
  }}
  if (!bindings.some((b) => b.name === "ASSETS_KV")) bindings.push({{ type: "kv_namespace", name: "ASSETS_KV", namespace_id: PROD_KV }});
  if (!bindings.some((b) => b.name === "DB")) bindings.push({{ type: "d1", name: "DB", id: PROD_D1 }});
  for (const s of storeBindings) {{
    if (!bindings.some((b) => b.type === "secrets_store_secret" && b.name === s.name)) bindings.push(s);
  }}
  bindings.push({{ type: "assets", name: "ASSETS" }});
  const metadata = {{
    main_module: "worker.js",
    compatibility_date: "2026-10-01",
    bindings,
    keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"],
    observability: {obs},
    assets: {{ jwt: {jwt_expr}, config: {json.dumps({**ASSET_CONFIG, "_headers": headers_text})} }},
  }};
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify(metadata)], {{ type: "application/json" }}));
  fd.append("worker.js", new Blob([{json.dumps(worker_source)}], {{ type: "application/javascript+module" }}), "worker.js");
  const put = await cloudflare.request({{ method: "PUT", path: A + "/workers/scripts/" + WORKER, body: fd }});
  const deps = await cloudflare.request({{ method: "GET", path: A + "/workers/scripts/" + WORKER + "/deployments" }});
  const list = (deps.result && (deps.result.deployments || deps.result)) || [];
  const current = (Array.isArray(list) ? list : [])[0] || null;
  const versionId = current && current.versions && current.versions[0] && current.versions[0].version_id;
  const created = current && current.created_on;
  return {{
    worker: WORKER, putOk: !!(put && put.success !== false), currentVersionId: versionId || null, createdOn: created || null,
    createdOnBangkok: created ? new Date(created).toLocaleString("en-GB", {{ timeZone: "Asia/Bangkok", hour12: false }}) + " UTC+7" : null,
    bindingNames: bindings.map((b) => ({{ type: b.type, name: b.name }})),
  }};'''


def b64_of(files: dict, h: str) -> str:
    return base64.b64encode(Path(files[h]["path"]).read_bytes()).decode("ascii")


def prepare(stage: Path, out: Path, worker_js: Path, prev_manifest: Path | None) -> dict:
    refuse_worker(PROD_WORKER)
    cf = out / "cf"
    cf.mkdir(parents=True, exist_ok=True)
    obs = load_observability(hint=worker_js)
    (out / "observability.json").write_text(json.dumps(obs, indent=2) + "\n")
    manifest, files = build_manifest(stage)
    headers_text = (stage / "_headers").read_text()
    (out / "assets-manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    (out / "assets-files.json").write_text(json.dumps(files) + "\n")
    prev_hashes = set()
    if prev_manifest and prev_manifest.is_file():
        prev_hashes = {v["hash"] for v in json.loads(prev_manifest.read_text()).values()}
    if prev_manifest and prev_manifest.is_file():
        # Keep the previous release's hashed chunks reachable (old tabs / cached SW). Same hash = no re-upload.
        for path, meta in json.loads(prev_manifest.read_text()).items():
            if path.startswith("/never/assets/") and path not in manifest:
                manifest[path] = meta
        (out / "assets-manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    changed = sorted({v["hash"] for v in manifest.values()} - prev_hashes)
    changed_chars = sum((Path(files[h]["path"]).stat().st_size + 2) // 3 * 4 for h in changed if h in files)
    plan = {"assets": len(manifest), "bytes": sum(v["size"] for v in manifest.values()),
            "expectedChanged": len(changed), "expectedChangedB64Chars": changed_chars}
    source = worker_js.read_text(encoding="utf-8")
    if MCP_UPLOAD and prev_hashes and changed_chars <= BATCH_CHARS:
        embedded = {h: [b64_of(files, h), files[h]["ct"]] for h in changed}
        js = f'''async () => {{
{GUARD}
{UPLOAD_FN}
  const EMBED = {json.dumps(embedded, separators=(",", ":"))};
  const s = await cloudflare.request({{ method: "POST", path: A + "/workers/scripts/" + WORKER + "/assets-upload-session", body: {{ manifest: {json.dumps(manifest, separators=(",", ":"))} }} }});
  const buckets = (s.result && s.result.buckets) || [];
  let completion = s.result.jwt;
  const missing = buckets.flat().filter((h) => !EMBED[h]);
  if (missing.length) return {{ oneShot: false, reason: "server wants files not embedded; use the multi-step path", missing: missing.length }};
  for (const bucket of buckets) {{
    const r = await upload(s.result.jwt, bucket.map((h) => [h, EMBED[h][0], EMBED[h][1]]));
    if (r.jwt) completion = r.jwt;
  }}
  const uploaded = buckets.flat().length;
{put_worker_body(source, headers_text, "completion")}
}}
'''
        (cf / "assets-one-shot.js").write_text(js.replace("  return {\n    worker: WORKER, putOk", "  return {\n    uploaded, worker: WORKER, putOk", 1))
        plan["mode"] = "one-shot"
    session_js = f'''async () => {{
{GUARD}
  const s = await cloudflare.request({{ method: "POST", path: A + "/workers/scripts/" + WORKER + "/assets-upload-session", body: {{ manifest: {json.dumps(manifest, separators=(",", ":"))} }} }});
  return {{ accountId, jwt: s.result.jwt, buckets: s.result.buckets || [] }};
}}
'''
    (cf / "assets-session.js").write_text(session_js)  # always written: the multi-step path / one-shot fallback
    if plan.get("mode") != "one-shot":
        plan["mode"] = "multi-step"
    (out / "worker-source.path").write_text(str(worker_js))
    (out / "assets-plan.json").write_text(json.dumps(plan, indent=2) + "\n")
    return plan


def load_result(path: Path) -> dict:
    """Find the script's return object in a saved MCP result (bare, {result:…}, or JSON text inside content)."""
    def walk(x):
        if isinstance(x, dict):
            if "jwt" in x:
                return x
            for v in x.values():
                r = walk(v)
                if r is not None:
                    return r
        elif isinstance(x, list):
            for v in x:
                r = walk(v)
                if r is not None:
                    return r
        elif isinstance(x, str) and "jwt" in x:
            try:
                return walk(json.loads(x))
            except ValueError:
                return None
        return None
    text = path.read_text()
    try:
        found = walk(json.loads(text))
    except ValueError:
        found = walk(text[text.find("{"):text.rfind("}") + 1])
    if found is None:
        raise SystemExit(f"error: no jwt field in {path}")
    return found


def ingest_session(out: Path, result_file: Path) -> dict:
    data = load_result(result_file)
    jwt, buckets = data["jwt"], data.get("buckets") or []
    files = json.loads((out / "assets-files.json").read_text())
    cf = out / "cf"
    lost = [h for b in buckets for h in b if h not in files]
    if lost:
        raise SystemExit(f"error: Cloudflare wants {len(lost)} kept old chunks it no longer has; drop --prev-manifest or restore them from cache/")
    batches, cur, size = [], [], 0
    for h in [h for bucket in buckets for h in bucket]:  # buckets are a hint; pack to fit one MCP call each
        n = (Path(files[h]["path"]).stat().st_size + 2) // 3 * 4
        if cur and size + n > BATCH_CHARS:
            batches.append(cur); cur, size = [], 0
        cur.append(h); size += n
    if cur:
        batches.append(cur)
    for i, batch in enumerate(batches):
        parts = [[h, b64_of(files, h), files[h]["ct"]] for h in batch]
        (cf / f"assets-up{i}.js").write_text(f'''async () => {{
{GUARD}
{UPLOAD_FN}
  const r = await upload({json.dumps(jwt)}, {json.dumps(parts, separators=(",", ":"))});
  return {{ n: {len(batch)}, status: r.status, done: !!r.jwt, jwt: r.jwt }};
}}
''')
    if not batches:
        write_put(out, jwt)
    return {"uploadScripts": len(batches), "files": sum(len(b) for b in batches)}


def _jwt_account(jwt: str) -> str:
    part = jwt.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    return str(claims["account_id"])


def _post_bucket(account: str, jwt: str, parts: list) -> dict:
    import time
    import urllib.error
    import urllib.request
    import uuid
    boundary = "----nes" + uuid.uuid4().hex
    chunks = []
    for h, b64, ct in parts:
        chunks.append((f'--{boundary}\r\nContent-Disposition: form-data; name="{h}"; filename="{h}"\r\n'
                       f"Content-Type: {ct}\r\n\r\n").encode() + b64.encode("ascii") + b"\r\n")
    body = b"".join(chunks) + f"--{boundary}--\r\n".encode()
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/workers/assets/upload?base64=true"
    for attempt in range(4):
        req = urllib.request.Request(url, data=body, method="POST", headers={
            "Authorization": "Bearer " + jwt, "Content-Type": f"multipart/form-data; boundary={boundary}",
            "User-Agent": "nes-deploy"})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                j = json.loads(r.read() or b"{}")
                if j.get("success") is False:
                    raise SystemExit(f"error: upload failed {r.status} {j.get('errors')}")
                return {"status": r.status, "jwt": (j.get("result") or {}).get("jwt")}
        except urllib.error.HTTPError as e:
            text = e.read()[:300].decode("utf-8", "replace")
            if e.code >= 500 or e.code == 429:
                time.sleep(2 + attempt * 3)
                continue
            raise SystemExit(f"error: upload failed HTTP {e.code} {text.replace(jwt, '<redacted>')}")
        except urllib.error.URLError:
            time.sleep(2 + attempt * 3)
    raise SystemExit("error: upload kept failing after retries")


def upload_local(out: Path, result_file: Path) -> dict:
    refuse_worker(PROD_WORKER)
    data = load_result(result_file)
    jwt, buckets = data["jwt"], data.get("buckets") or []
    files = json.loads((out / "assets-files.json").read_text())
    lost = [h for b in buckets for h in b if h not in files]
    if lost:
        raise SystemExit(f"error: Cloudflare wants {len(lost)} kept old chunks it no longer has; drop --prev-manifest or restore them from cache/")
    account = str(data.get("accountId") or os.environ.get("NES_CF_ACCOUNT_ID") or "")
    if not account:
        raise SystemExit(
            "error: no accountId in the session result; set NES_CF_ACCOUNT_ID if you must supply it"
        )
    expected = os.environ.get("NES_CF_ACCOUNT_ID")
    if expected and account != expected:
        raise SystemExit("error: session is for another account")
    completion, sent, nbytes, requests = (jwt if not buckets else None), 0, 0, 0
    for bucket in buckets:
        # Cloudflare's buckets are request-sized already; split only very large ones (~40 MB base64).
        cur, size = [], 0
        groups = []
        for h in bucket:
            n = (Path(files[h]["path"]).stat().st_size + 2) // 3 * 4
            if cur and size + n > 40_000_000:
                groups.append(cur); cur, size = [], 0
            cur.append(h); size += n
        if cur:
            groups.append(cur)
        for g in groups:
            r = _post_bucket(account, jwt, [[h, b64_of(files, h), files[h]["ct"]] for h in g])
            requests += 1
            sent += len(g)
            nbytes += sum(Path(files[h]["path"]).stat().st_size for h in g)
            if r["jwt"]:
                completion = r["jwt"]
    if not completion:
        raise SystemExit("error: uploads finished without a completion token")
    write_put(out, completion)
    result_file.unlink()
    return {"buckets": len(buckets), "requests": requests, "uploaded": sent, "bytes": nbytes,
            "wrote": "cf/put-worker-assets.js (1-hour completion token; delete after use)"}


def write_put(out: Path, completion_jwt: str) -> None:
    stage_headers = (out / "headers.txt").read_text() if (out / "headers.txt").is_file() else None
    worker_js = Path((out / "worker-source.path").read_text())
    (out / "cf" / "put-worker-assets.js").write_text(f'''async () => {{
{GUARD}
{put_worker_body(worker_js.read_text(encoding="utf-8"), stage_headers or "", json.dumps(completion_jwt), hint=worker_js)}
}}
''')


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "prepare":
        stage, out, worker = Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
        prev = Path(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[5] == "--prev-manifest" else None
        out.mkdir(parents=True, exist_ok=True)
        (out / "headers.txt").write_text((stage / "_headers").read_text())
        print(json.dumps(prepare(stage, out, worker, prev)))
    elif cmd == "ingest-session":
        print(json.dumps(ingest_session(Path(sys.argv[2]), Path(sys.argv[3]))))
    elif cmd == "ingest-upload":
        data = load_result(Path(sys.argv[3]))
        if not data.get("jwt"):
            raise SystemExit("error: that upload did not return the completion token; run the remaining assets-upN.js")
        write_put(Path(sys.argv[2]), data["jwt"])
        print("wrote cf/put-worker-assets.js (contains a 1-hour completion token; delete after use)")
    elif cmd == "upload-local":
        print(json.dumps(upload_local(Path(sys.argv[2]), Path(sys.argv[3]))))
    elif cmd == "finish":
        out, cache = Path(sys.argv[2]), Path(sys.argv[3])
        cache.mkdir(parents=True, exist_ok=True)
        (cache / "assets-manifest-latest.json").write_text((out / "assets-manifest.json").read_text())
        gone = []
        for f in list((out / "cf").glob("assets-up*.js")) + list((out / "cf").glob("put-worker-assets.js")) + list((out / "cf").glob("assets-one-shot.js")) + [x for x in [out / "assets-session-result.json"] if x.exists()]:
            f.unlink(); gone.append(f.name)
        print(json.dumps({"keptManifest": str(cache / "assets-manifest-latest.json"), "deletedTokenScripts": gone}))
    else:
        raise SystemExit(__doc__)
