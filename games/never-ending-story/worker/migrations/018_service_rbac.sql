-- 0.9.1: service accounts are RBAC principals (roles wish_grant / never_gdp).
-- Apply to prod D1 only at release. Idempotent. The Worker also heals these in
-- ensurePolicyTables (god_meta seed_policies_service_v1) and remaps role='system'
-- rows from scopes_json, including custom mixes that get a per-account policy.
-- Authorization no longer reads scopes_json; the column stays as a display snapshot.
INSERT OR IGNORE INTO rbac_roles (id, name, builtin, created_at) VALUES
  ('wish_grant', 'Wish grant', 1, 0),
  ('never_gdp', 'NEVER GDP', 1, 0);

INSERT OR IGNORE INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES
  (
    'pol_seed_wish_grant',
    'Wish grant bot (accepted wishes only)',
    'allow',
    '[{"type":"role","id":"wish_grant"}]',
    '["wishes:read_accepted","wishes:set_progress","wishes:set_released"]',
    'null',
    1, 0, 0, 'seed'
  ),
  (
    'pol_seed_never_gdp',
    'NEVER GDP bot',
    'allow',
    '[{"type":"role","id":"never_gdp"}]',
    '["gdp:read","gdp:comment","gdp:write"]',
    'null',
    1, 0, 0, 'seed'
  );

UPDATE service_accounts
   SET role = 'wish_grant'
 WHERE (role IS NULL OR role = '' OR role = 'system')
   AND scopes_json = '["wishes:read_accepted","wishes:set_progress","wishes:set_released"]';

UPDATE service_accounts
   SET role = 'never_gdp'
 WHERE (role IS NULL OR role = '' OR role = 'system')
   AND scopes_json = '["gdp:read","gdp:comment","gdp:write"]';
