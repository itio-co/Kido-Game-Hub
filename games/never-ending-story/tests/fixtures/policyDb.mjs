/** In-memory stand-in for rbac_* SQL used by ensurePolicyTables and policy CRUD. Hook into existing HTTP test D1 mocks. */

export function makePolicyState() {
  return {
    roles: new Map(),
    policies: new Map(),
    audit: [],
  };
}

function starts(s, prefix) {
  return s.startsWith(prefix);
}

export function handlePolicySql(state, s, args) {
  if (starts(s, 'CREATE TABLE IF NOT EXISTS rbac_') || starts(s, 'CREATE INDEX IF NOT EXISTS rbac_policy_audit_at')) {
    return { kind: 'run', value: { meta: { changes: 0 } } };
  }
  // nes-pbac group tables: DDL and the 12-row catalog are no-ops here; nobody holds a group or a GitHub link in these mocks.
  if (/^CREATE (TABLE|INDEX) IF NOT EXISTS (rbac_groups|player_groups|rbac_group_audit|player_github_links|github_link_pending|github_sync_log)/.test(s) || starts(s, 'INSERT OR IGNORE INTO rbac_groups')) {
    return { kind: 'run', value: { meta: { changes: 0 } } };
  }
  if (starts(s, 'SELECT group_id, scope FROM player_groups')) return { kind: 'all', value: { results: [] } };
  if (starts(s, 'SELECT 1 AS n FROM player_github_links')) return { kind: 'first', value: null };
  if (starts(s, 'SELECT conditions, updated_by FROM rbac_policies WHERE id=?')) {
    const p = state.policies.get(args[0]);
    return { kind: 'first', value: p ? { conditions: p.conditions, updated_by: p.updated_by } : null };
  }
  if (starts(s, 'UPDATE rbac_policies SET conditions=?')) {
    const [conditions, updated_at, updated_by, id] = args;
    const p = state.policies.get(id);
    if (!p || p.updated_by !== args[4]) return { kind: 'run', value: { meta: { changes: 0 } } };
    Object.assign(p, { conditions, updated_at, updated_by });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'INSERT OR IGNORE INTO rbac_roles')) {
    const [id, name, builtin, created_at] = args;
    if (!state.roles.has(id)) state.roles.set(id, { id, name, builtin, created_at });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'INSERT INTO rbac_roles')) {
    const [id, name, builtin, created_at] = args;
    if (state.roles.has(id)) return { kind: 'run', value: { meta: { changes: 0 } } };
    state.roles.set(id, { id, name, builtin, created_at });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'SELECT id FROM rbac_roles WHERE id=?')) {
    const r = state.roles.get(args[0]);
    return { kind: 'first', value: r ? { id: r.id } : null };
  }
  if (starts(s, 'SELECT id, name, builtin FROM rbac_roles')) {
    const rows = [...state.roles.values()].sort((a, b) => (Number(b.builtin) - Number(a.builtin)) || String(a.id).localeCompare(String(b.id)));
    return { kind: 'all', value: { results: rows } };
  }
  if (starts(s, 'SELECT id FROM rbac_policies WHERE id=?')) {
    return { kind: 'first', value: state.policies.has(args[0]) ? { id: args[0] } : null };
  }
  if (starts(s, 'SELECT id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by FROM rbac_policies WHERE id=?')) {
    const p = state.policies.get(args[0]);
    return { kind: 'first', value: p ? { ...p } : null };
  }
  if (starts(s, 'SELECT id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by FROM rbac_policies')) {
    return { kind: 'all', value: { results: [...state.policies.values()].map((p) => ({ ...p })) } };
  }
  if (starts(s, 'INSERT OR IGNORE INTO rbac_policies') || starts(s, 'INSERT INTO rbac_policies')) {
    const [id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by] = args;
    if (starts(s, 'INSERT OR IGNORE') && state.policies.has(id)) return { kind: 'run', value: { meta: { changes: 0 } } };
    state.policies.set(id, { id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'UPDATE rbac_policies SET')) {
    const [name, effect, subjects, actions, conditions, enabled, updated_at, updated_by, id] = args;
    const p = state.policies.get(id);
    if (!p) return { kind: 'run', value: { meta: { changes: 0 } } };
    Object.assign(p, { name, effect, subjects, actions, conditions, enabled, updated_at, updated_by });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'DELETE FROM rbac_policies WHERE id=?')) {
    const ok = state.policies.delete(args[0]);
    return { kind: 'run', value: { meta: { changes: ok ? 1 : 0 } } };
  }
  if (starts(s, 'INSERT INTO rbac_policy_audit')) {
    const [at, policy_id, action, actor_id, via, before_json, after_json] = args;
    state.audit.push({ id: state.audit.length + 1, at, policy_id, action, actor_id, via, before_json, after_json });
    return { kind: 'run', value: { meta: { changes: 1 } } };
  }
  if (starts(s, 'SELECT count(*) AS n FROM rbac_policy_audit')) {
    return { kind: 'first', value: { n: state.audit.length } };
  }
  if (starts(s, 'SELECT id, at, policy_id, action, actor_id, via, before_json, after_json FROM rbac_policy_audit')) {
    const limit = Number(args[0] ?? 50);
    const offset = Number(args[1] ?? 0);
    const rows = state.audit.slice().sort((a, b) => b.at - a.at || b.id - a.id).slice(offset, offset + limit);
    return { kind: 'all', value: { results: rows } };
  }
  // Pre-RBAC service accounts may be missing in HTTP mocks; migrate then no-ops.
  if (starts(s, 'SELECT id, name, role, scopes_json FROM service_accounts')) {
    return { kind: 'all', value: { results: [] } };
  }
  if (starts(s, 'UPDATE service_accounts SET role=')) {
    return { kind: 'run', value: { meta: { changes: 0 } } };
  }
  return null;
}

/** Wrap an existing stmt() so unmatched SQL still throws from the original, while policy SQL is handled. */
export function withPolicySql(state, stmtFactory) {
  return (sql) => {
    const inner = stmtFactory(sql);
    const s = sql.replace(/\s+/g, ' ').trim();
    const orig = {
      bind: inner.bind.bind(inner),
      first: inner.first.bind(inner),
      all: inner.all.bind(inner),
      run: inner.run.bind(inner),
    };
    let args = [];
    return {
      bind(...a) { args = a; orig.bind(...a); return this; },
      async first() {
        const hit = handlePolicySql(state, s, args);
        if (hit?.kind === 'first') return hit.value;
        return orig.first();
      },
      async all() {
        const hit = handlePolicySql(state, s, args);
        if (hit?.kind === 'all') return hit.value;
        return orig.all();
      },
      async run() {
        const hit = handlePolicySql(state, s, args);
        if (hit?.kind === 'run') return hit.value;
        return orig.run();
      },
    };
  };
}
