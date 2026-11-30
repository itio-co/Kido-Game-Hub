<script lang="ts">
  import { t } from '../../lib/i18n';
  import { appBase } from '../../lib/deployment';

  type Node = {
    code: string;
    roomCode?: string | null;
    parent: string | null;
    depth: number;
    module: string;
    name: string;
    score: number;
    visits: number;
    plays: number;
    finishes: number;
    newPlayers: number;
    createdAt: number;
  };
  type Tree = { root: string; nodes: Node[]; totals: { shares: number; visits: number; plays: number; newPlayers: number } };

  let query = $state('');
  let roots = $state<{ code: string; roomCode?: string | null; room_code?: string | null; name: string; module: string; created_at: number }[]>([]);
  let tree = $state<Tree | null>(null);
  let error = $state('');

  async function god<T>(path: string): Promise<T | null> {
    const url = new URL('api/god/' + path.replace(/^\//, ''), `${location.origin}${appBase()}/`).href;
    const res = await fetch(url, { credentials: 'same-origin', headers: { 'content-type': 'application/json' } });
    if (!res.ok) { error = String(res.status); return null; }
    return (await res.json()) as T;
  }

  async function loadRoots(): Promise<void> {
    error = '';
    const q = query.trim();
    const data = await god<{ ok: boolean; rows: typeof roots }>(`/shares${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    if (data) roots = data.rows ?? [];
  }

  async function openRoot(code: string): Promise<void> {
    error = '';
    const data = await god<Tree & { ok: boolean }>(`/shares/${encodeURIComponent(code)}`);
    if (data) tree = data;
  }

  $effect(() => { void loadRoots(); });
</script>

<section class="shares" data-testid="god-shares">
  <h2>{t('god.shares.title')}</h2>
  <form class="search" onsubmit={(e) => { e.preventDefault(); void loadRoots(); }}>
    <input bind:value={query} placeholder={t('god.shares.search')} data-testid="god-shares-q" />
    <button type="submit">{t('god.shares.find')}</button>
  </form>
  {#if error}<p class="err">{error}</p>{/if}
  {#if tree}
    <button type="button" class="back" onclick={() => (tree = null)}>{t('god.shares.back')}</button>
    <div class="kpis">
      <div><b>{tree.totals.shares}</b><span>{t('god.shares.kpi.shares')}</span></div>
      <div><b>{tree.totals.visits}</b><span>{t('god.shares.kpi.visits')}</span></div>
      <div><b>{tree.totals.plays}</b><span>{t('god.shares.kpi.plays')}</span></div>
      <div><b>{tree.totals.newPlayers}</b><span>{t('god.shares.kpi.new')}</span></div>
    </div>
    <ul class="tree" data-testid="god-shares-tree">
      {#each tree.nodes as n (n.code)}
        <li style={`padding-left:${8 + n.depth * 18}px`}>
          <div class="who"><b>{n.name}</b><span>{n.module} · {n.roomCode ?? n.code}</span></div>
          <div class="meta">{t('god.shares.row', { depth: n.depth, visits: n.visits, plays: n.plays, score: n.score })}{#if n.newPlayers} · {t('god.shares.new')}{/if}</div>
        </li>
      {/each}
    </ul>
  {:else}
    <ul class="roots">
      {#each roots as r (r.code)}
        <li>
          <button type="button" data-testid="god-shares-root" data-code={r.code} onclick={() => void openRoot(r.code)}>
            <b>{r.name}</b>
            <span>{r.module} · {r.roomCode ?? r.room_code ?? r.code}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .shares { color: var(--text); }
  h2 { margin: 0 0 12px; }
  .search { display: flex; gap: 8px; margin: 0 0 12px; }
  input { flex: 1; min-width: 0; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); color: var(--foam); font: inherit; }
  button { font: inherit; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 0 0 14px; }
  .kpis div { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 8px; text-align: center; }
  .kpis b { display: block; font-size: 1.2rem; color: var(--accent); }
  .kpis span { font-size: 0.75rem; color: var(--text); }
  ul { list-style: none; margin: 0; padding: 0; }
  .tree li, .roots li { border-bottom: 1px solid var(--border); padding: 8px 0; }
  .who { display: flex; gap: 8px; flex-wrap: wrap; }
  .who span, .meta { color: var(--text); font-size: 0.85rem; }
  .roots button { width: 100%; text-align: left; background: transparent; border: 0; color: inherit; display: flex; gap: 8px; }
  .back { margin: 0 0 10px; }
  .err { color: var(--danger); }
</style>
