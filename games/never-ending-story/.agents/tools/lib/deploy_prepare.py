"""Prepare Cloudflare MCP execute scripts for a prod-only nes-game deploy.

Writes get-version / kv batch / put-worker / rollback JS. Secret values are
never copied into those files or into the return payload of the JS itself.
"""
from __future__ import annotations

import hashlib
import json
import re
import mimetypes
from pathlib import Path

from observability import load_observability

PROD_WORKER = "nes-game"
PROD_KV_ID = "fd398000ddb740198d25474d340f9d13"
PROD_D1_ID = "65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18"
# Prefer not to exceed ~2.2e6 chars of base64 per MCP execute file, same as nesdeploy/kv.mjs.
BATCH_CHARS = 2_200_000

MIME = {
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".ttf": "font/ttf",
    ".glb": "model/gltf-binary",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".webmanifest": "application/manifest+json",
    ".txt": "text/plain; charset=utf-8",
    ".woff2": "font/woff2",
    ".mp3": "audio/mpeg",
}



def _strip_jsonc(text: str) -> str:
    text = re.sub(r"/\*[\s\S]*?\*/", "", text)
    return re.sub(r"^\s*//.*$", "", text, flags=re.M)


def load_secrets_store_bindings(wrangler: Path | None = None) -> list[dict]:
    """Emit Secrets Store bindings from wrangler.jsonc (names and store id only; never secret values)."""
    candidates: list[Path] = []
    if wrangler:
        candidates.append(Path(wrangler))
    here = Path(__file__).resolve().parent
    candidates.extend(p / "wrangler.jsonc" for p in [here, *here.parents])
    path = next((c for c in candidates if c.is_file()), None)
    if path is None:
        return []
    data = json.loads(_strip_jsonc(path.read_text(encoding="utf-8")))
    raw = data.get("secrets_store_secrets")
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        name, store_id, secret_name = item.get("binding"), item.get("store_id"), item.get("secret_name")
        if not all(isinstance(v, str) and v and "<" not in v for v in (name, store_id, secret_name)):
            continue
        out.append({"type": "secrets_store_secret", "name": name, "store_id": store_id, "secret_name": secret_name})
    return out


def refuse_worker(name: str) -> None:
    if name != PROD_WORKER or name.endswith("-dev") or "dev" in name:
        raise SystemExit(f"error: refusing worker target {name!r} (prod is {PROD_WORKER} only)")


def walk_dist(dist: Path) -> list[tuple[str, Path, bytes, str]]:
    files = []
    for p in sorted(dist.rglob("*")):
        if not p.is_file():
            continue
        if p.name == ".build-meta.json" or p.name.startswith("."):
            continue
        rel = p.relative_to(dist).as_posix()
        key = "/" + rel  # KV key is the path under /never, stored without the /never prefix in recent kv.mjs
        body = p.read_bytes()
        digest = hashlib.sha256(body).hexdigest()[:32]
        files.append((key, p, body, digest))
    return files


def mime_for(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in MIME:
        return MIME[ext]
    guess, _ = mimetypes.guess_type(str(path))
    return guess or "application/octet-stream"


GET_VERSION_JS = r'''async () => {
  const WORKER = "nes-game";
  if (WORKER !== "nes-game") throw new Error("refusing non-prod worker");
  const A = "/accounts/" + accountId;
  const deps = await cloudflare.request({
    method: "GET",
    path: A + "/workers/scripts/" + WORKER + "/deployments",
  });
  const list = (deps.result && (deps.result.deployments || deps.result)) || [];
  const deployments = (Array.isArray(list) ? list : []).slice(0, 8).map((d) => {
    const versions = (d.versions || []).map((v) => ({
      version_id: v.version_id || v.id,
      percentage: v.percentage,
    }));
    return {
      id: d.id,
      created_on: d.created_on,
      source: d.source,
      versions,
    };
  });
  const current = deployments[0] || null;
  const versionId = current && current.versions && current.versions[0] && current.versions[0].version_id;
  const created = current && current.created_on;
  const bangkok = created
    ? new Date(created).toLocaleString("en-GB", { timeZone: "Asia/Bangkok", hour12: false }) + " UTC+7"
    : null;
  // Binding names only — never return secret values.
  let bindingNames = [];
  try {
    const settings = await cloudflare.request({
      method: "GET",
      path: A + "/workers/scripts/" + WORKER + "/settings",
    });
    const raw = (settings.result && (settings.result.bindings || settings.result)) || [];
    if (Array.isArray(raw)) {
      bindingNames = raw.map((b) => ({ type: b.type, name: b.name }));
      const appBase = raw.find((b) => b.name === "APP_BASE");
      if (appBase && typeof appBase.text === "string" && /dev/i.test(appBase.text)) {
        throw new Error("live APP_BASE looks like a dev path; refusing to treat this as prod");
      }
    }
  } catch (e) {
    if (String(e).includes("refusing")) throw e;
    bindingNames = [{ error: "settings-unavailable" }];
  }
  return {
    worker: WORKER,
    currentVersionId: versionId || null,
    createdOn: created || null,
    createdOnBangkok: bangkok,
    deployments,
    bindingNames,
  };
}
'''


def rollback_js(version_id: str) -> str:
    if not version_id or any(c in version_id for c in "\"'\\$\n\r"):
        raise SystemExit("error: rollback version id looks invalid")
    return f'''async () => {{
  const WORKER = "nes-game";
  const VERSION = {json.dumps(version_id)};
  if (WORKER !== "nes-game") throw new Error("refusing non-prod worker");
  const A = "/accounts/" + accountId;
  const body = {{
    strategy: "percentage",
    annotations: {{ "workers/message": "rollback nes-game to " + VERSION }},
    versions: [{{ version_id: VERSION, percentage: 100 }}],
  }};
  const r = await cloudflare.request({{
    method: "POST",
    path: A + "/workers/scripts/" + WORKER + "/deployments",
    body,
  }});
  const d = r.result || r;
  const created = d.created_on;
  const bangkok = created
    ? new Date(created).toLocaleString("en-GB", {{ timeZone: "Asia/Bangkok", hour12: false }}) + " UTC+7"
    : null;
  return {{
    worker: WORKER,
    rolledBackTo: VERSION,
    deploymentId: d.id || null,
    currentVersionId: (d.versions && d.versions[0] && d.versions[0].version_id) || VERSION,
    createdOn: created || null,
    createdOnBangkok: bangkok,
  }};
}}
'''


def kv_batch_js(items: list[dict]) -> str:
    # items already JSON-serialisable: {key, value (b64), base64: true, metadata:{ct,h}}
    payload = json.dumps(items, separators=(",", ":"))
    return f'''async () => {{
  const WORKER = "nes-game";
  if (WORKER !== "nes-game") throw new Error("refusing non-prod worker");
  const NS = {json.dumps(PROD_KV_ID)};
  const r = await cloudflare.request({{
    method: "PUT",
    path: "/accounts/" + accountId + "/storage/kv/namespaces/" + NS + "/bulk",
    body: {payload},
  }});
  return {{ ok: r.success, n: {len(items)}, errors: r.errors || [] }};
}}
'''


def put_worker_js(worker_source: str, wrangler: Path | None = None, hint: Path | str | None = None) -> str:
    src = json.dumps(worker_source)
    obs = json.dumps(load_observability(wrangler, hint))
    store = json.dumps(load_secrets_store_bindings(wrangler))
    return f'''async () => {{
  const WORKER = "nes-game";
  if (WORKER !== "nes-game") throw new Error("refusing non-prod worker");
  const A = "/accounts/" + accountId;
  const PROD_KV = {json.dumps(PROD_KV_ID)};
  const PROD_D1 = {json.dumps(PROD_D1_ID)};
  const storeBindings = {store};
  let bindings = [
    {{ type: "kv_namespace", name: "ASSETS_KV", namespace_id: PROD_KV }},
    {{ type: "d1", name: "DB", id: PROD_D1 }},
    ...storeBindings,
  ];
  try {{
    const settings = await cloudflare.request({{
      method: "GET",
      path: A + "/workers/scripts/" + WORKER + "/settings",
    }});
    const raw = (settings.result && (settings.result.bindings || settings.result)) || [];
    if (Array.isArray(raw) && raw.length) {{
      const kept = [];
      for (const b of raw) {{
        if (b.name === "APP_BASE") {{
          const val = b.text || b.value || "";
          if (/dev/i.test(String(val))) throw new Error("live APP_BASE looks like dev; abort");
          // Production omits APP_BASE so the Worker stays on /never.
          continue;
        }}
        if (b.type === "secret_text" || b.type === "secret_key" || b.type === "secrets_store_secret") {{
          // Kept via keep_bindings; never resend secrets without a value.
          continue;
        }}
        const copy = {{ type: b.type, name: b.name }};
        if (b.namespace_id) copy.namespace_id = b.namespace_id;
        if (b.id) copy.id = b.id;
        if (typeof b.text === "string" && b.type === "plain_text") copy.text = b.text;
        kept.push(copy);
      }}
      const hasKv = kept.some((b) => b.name === "ASSETS_KV");
      const hasDb = kept.some((b) => b.name === "DB");
      if (!hasKv) kept.push({{ type: "kv_namespace", name: "ASSETS_KV", namespace_id: PROD_KV }});
      if (!hasDb) kept.push({{ type: "d1", name: "DB", id: PROD_D1 }});
      for (const s of storeBindings) {{
        if (!kept.some((b) => b.type === "secrets_store_secret" && b.name === s.name)) kept.push(s);
      }}
      bindings = kept;
    }}
  }} catch (e) {{
    if (String(e).includes("abort") || String(e).includes("dev")) throw e;
  }}
  const metadata = {{
    main_module: "worker.js",
    compatibility_date: "2026-10-01",
    bindings,
    keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"],
    observability: {obs},
  }};
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify(metadata)], {{ type: "application/json" }}));
  fd.append("worker.js", new Blob([{src}], {{ type: "application/javascript+module" }}), "worker.js");
  const put = await cloudflare.request({{
    method: "PUT",
    path: A + "/workers/scripts/" + WORKER,
    body: fd,
  }});
  const deps = await cloudflare.request({{
    method: "GET",
    path: A + "/workers/scripts/" + WORKER + "/deployments",
  }});
  const list = (deps.result && (deps.result.deployments || deps.result)) || [];
  const current = (Array.isArray(list) ? list : [])[0] || null;
  const versionId = current && current.versions && current.versions[0] && current.versions[0].version_id;
  const created = current && current.created_on;
  const bangkok = created
    ? new Date(created).toLocaleString("en-GB", {{ timeZone: "Asia/Bangkok", hour12: false }}) + " UTC+7"
    : null;
  return {{
    worker: WORKER,
    putOk: !!(put && put.success !== false),
    currentVersionId: versionId || null,
    createdOn: created || null,
    createdOnBangkok: bangkok,
    bindingNames: bindings.map((b) => ({{ type: b.type, name: b.name }})),
  }};
}}
'''


def prepare(dist: Path, worker_js: Path, out_dir: Path, prepare_uploads: bool = True) -> dict:
    refuse_worker(PROD_WORKER)
    out_dir = Path(out_dir)
    cf = out_dir / "cf"
    cf.mkdir(parents=True, exist_ok=True)
    (cf / "get-version.js").write_text(GET_VERSION_JS)
    plan = {
        "worker": PROD_WORKER,
        "kvNamespace": PROD_KV_ID,
        "d1": PROD_D1_ID,
        "files": [],
        "steps": [
            {
                "id": "get-version",
                "action": "read-only",
                "file": str(cf / "get-version.js"),
                "note": "Cloudflare MCP execute this file. Save the JSON and run nes-deploy.sh --ingest-version FILE.",
            }
        ],
    }
    if not prepare_uploads:
        (out_dir / "plan.json").write_text(json.dumps(plan, indent=2) + "\n")
        return plan

    files = walk_dist(Path(dist))
    batches: list[list[dict]] = []
    cur: list[dict] = []
    size = 0
    for key, path, body, digest in files:
        b64 = __import__("base64").b64encode(body).decode("ascii")
        item = {
            "key": key,
            "value": b64,
            "base64": True,
            "metadata": {"ct": mime_for(path), "h": digest},
        }
        if cur and size + len(b64) > BATCH_CHARS:
            batches.append(cur)
            cur, size = [], 0
        cur.append(item)
        size += len(b64)
    if cur:
        batches.append(cur)

    for i, batch in enumerate(batches):
        path = cf / f"kv{i}.js"
        path.write_text(kv_batch_js(batch))
        plan["steps"].append({
            "id": f"kv{i}",
            "action": "upload",
            "file": str(path),
            "count": len(batch),
            "note": "MCP execute this file. Old hashed /assets/* keys are not deleted.",
        })
        plan["files"].append({"batch": i, "count": len(batch), "file": str(path)})

    source = Path(worker_js).read_text(encoding="utf-8")
    put_path = cf / "put-worker.js"
    put_path.write_text(put_worker_js(source, hint=worker_js))
    plan["steps"].append({
        "id": "put-worker",
        "action": "upload",
        "file": str(put_path),
        "bytes": len(source.encode()),
        "note": "MCP execute this file last. Then nes-deploy.sh --ingest-result FILE.",
    })
    plan["distFiles"] = len(files)
    plan["kvBatches"] = len(batches)
    (out_dir / "plan.json").write_text(json.dumps(plan, indent=2) + "\n")
    write_plan_md(out_dir / "PLAN.md", plan)
    return plan


def write_plan_md(path: Path, plan: dict) -> None:
    lines = [
        "# NES prod deploy plan (`nes-game` only)",
        "",
        "Do not execute upload steps during a dry run. Never log in to wrangler or print tokens, passwords, or API keys.",
        "",
        "For each step, call the Cloudflare MCP `execute` tool with",
        "`code` set to the exact file path using the `$file:/...` form so the script is not pasted into chat.",
        "",
    ]
    for i, step in enumerate(plan["steps"], 1):
        lines.append(f"{i}. **{step['id']}** ({step['action']}): `{step['file']}`")
        lines.append(f"   {step['note']}")
        lines.append("")
    path.write_text("\n".join(lines))


def parse_version_payload(data: dict) -> dict:
    if "currentVersionId" in data:
        return {
            "currentVersionId": data.get("currentVersionId"),
            "createdOn": data.get("createdOn"),
            "createdOnBangkok": data.get("createdOnBangkok"),
        }
    # Unwrap a raw Cloudflare envelope if the agent saved that instead.
    result = data.get("result", data)
    deployments = result.get("deployments") if isinstance(result, dict) else result
    if isinstance(result, dict) and not deployments and "versions" in result:
        deployments = [result]
    if isinstance(deployments, list) and deployments:
        d = deployments[0]
        versions = d.get("versions") or []
        vid = (versions[0].get("version_id") if versions else None) or d.get("id")
        created = d.get("created_on")
        return {"currentVersionId": vid, "createdOn": created, "createdOnBangkok": None}
    raise SystemExit("error: could not find currentVersionId in the ingest file")
