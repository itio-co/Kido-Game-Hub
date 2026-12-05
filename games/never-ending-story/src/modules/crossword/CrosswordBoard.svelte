<script lang="ts">
  import { getLocale, t } from '../../lib/i18n';
  import {
    activeWord,
    cellId,
    cellNumbers,
    cells,
    isWordSolved,
    puzzleOf,
    wordCells,
    type CrossDir,
    type CrossState,
    type CrossWord,
  } from './puzzle';

  let {
    cross,
    onPick,
    onType,
  }: {
    cross: CrossState;
    onPick: (id: string, dir?: CrossDir) => void;
    onType: (letter: string) => void;
  } = $props();

  const puzzle = $derived(puzzleOf(cross));
  const numbers = $derived(cellNumbers(puzzle));
  const grid = $derived(puzzle.rows.map(cells));
  const cols = $derived(Math.max(1, ...grid.map((row) => row.length)));
  const locale = $derived(getLocale());
  const current = $derived(activeWord(cross, puzzle));
  const activeIds = $derived(new Set(current ? wordCells(current) : []));
  const across = $derived(puzzle.words.filter((word) => word.dir === 'across'));
  const down = $derived(puzzle.words.filter((word) => word.dir === 'down'));

  function clueText(word: CrossWord): string {
    return locale === 'en' ? word.clueEn : word.clueTh;
  }

  function openClue(word: CrossWord): void {
    const ids = wordCells(word);
    const letters = cells(word.answer);
    const open = ids.find((id, i) => cross.fill[id] !== letters[i]) ?? ids[0];
    onPick(open, word.dir);
  }
</script>

<div class="cw">
  <div
    class="cwg"
    data-testid="crossword-grid"
    style="--cw-cols:{cols}"
  >
    {#each grid as row, r (r)}
      {#each row as ch, c (c)}
        {@const id = cellId(r, c)}
        {#if ch === '#'}
          <div class="cwc blk"></div>
        {:else}
          <button
            type="button"
            class="cwc"
            class:sel={cross.sel === id}
            class:hl={activeIds.has(id)}
            onclick={() => {
              if (cross.sel === id && cross.fill[id]) onType('');
              else onPick(id);
            }}
          >
            {#if numbers[id]}<i>{numbers[id]}</i>{/if}
            {cross.fill[id] ?? ''}
          </button>
        {/if}
      {/each}
    {/each}
  </div>
  <div class="clues" data-testid="crossword-clues">
    {#each [{ title: t('event.cross.across'), list: across }, { title: t('event.cross.down'), list: down }] as group, gi (gi)}
      <p class="clue-h">{group.title}</p>
      {#each group.list as word (word.dir + word.num)}
        {@const solved = isWordSolved(cross.fill, word)}
        {@const on = current?.num === word.num && current?.dir === word.dir}
        <button
          type="button"
          class="clue"
          class:on
          class:ok={solved}
          onclick={() => openClue(word)}
        >
          <span class="mark">{solved ? '✓' : on ? '>' : ''}</span>
          <span class="num">{word.num}.</span>
          <span class="txt">{clueText(word)}</span>
        </button>
      {/each}
    {/each}
  </div>
</div>
<div class="keys" data-testid="crossword-keys">
  {#each cross.keys as letter, index (index)}
    <button
      type="button"
      class:empty={!letter}
      disabled={!letter}
      aria-label={letter || 'empty'}
      onclick={() => { if (letter) onType(letter); }}
    >{letter}</button>
  {/each}
</div>

<style>
  .cw { background: var(--surface); color: var(--text); border-radius: 10px; padding: 12px; }
  .cwg {
    display: grid;
    grid-template-columns: repeat(var(--cw-cols), minmax(44px, 1fr));
    gap: 3px;
    width: min(100%, calc(var(--cw-cols) * 44px + (var(--cw-cols) - 1) * 3px));
    margin: 0 auto;
  }
  .cwc {
    aspect-ratio: 1;
    min-width: 0;
    min-height: 44px;
    border: 2px solid var(--text);
    background: var(--surface-2);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: calc(var(--fs) + 8px);
    font-weight: 800;
    position: relative;
    color: var(--text);
  }
  .cwc.blk { background: var(--surface); border-color: var(--border); }
  .cwc.hl { background: color-mix(in srgb, var(--accent) 18%, var(--surface-2)); }
  .cwc.sel { outline: 3px solid var(--accent); background: color-mix(in srgb, var(--accent) 28%, var(--surface-2)); }
  .cwc i { position: absolute; left: 3px; top: 1px; font-size: 12px; font-style: normal; font-weight: 700; }
  .clues { display: grid; gap: 0; margin: 10px 0 0; font-size: var(--fs-sm); line-height: 1.35; }
  .clue-h {
    margin: 8px 0 2px;
    color: var(--text);
    font-weight: 800;
    font-size: var(--fs-sm);
  }
  .clue-h:first-child { margin-top: 0; }
  .clue {
    display: grid;
    grid-template-columns: 1.1em 1.6em 1fr;
    gap: 4px;
    align-items: start;
    width: 100%;
    text-align: left;
    border: 0;
    background: transparent;
    color: var(--text);
    padding: 3px 0;
    font: inherit;
  }
  .clue.on { background: color-mix(in srgb, var(--accent) 16%, var(--surface)); border-radius: 8px; padding-left: 4px; padding-right: 4px; }
  .clue.ok .txt { color: var(--text); }
  .mark { font-weight: 800; color: var(--accent); }
  .num { font-weight: 800; }
  .keys {
    display: grid;
    grid-template-columns: repeat(6, minmax(44px, 1fr));
    gap: 6px;
    width: min(100%, calc(6 * 44px + 5 * 6px));
    margin: 0 auto 8px;
  }
  .keys button {
    width: 100%;
    aspect-ratio: 1;
    min-width: 44px;
    min-height: 44px;
    font-size: calc(var(--fs) + 6px);
    border-radius: 10px;
    border: 2px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    font-weight: 800;
  }
  .keys button.empty,
  .keys button:disabled {
    background: var(--surface);
    color: transparent;
    border-color: var(--border);
    pointer-events: none;
  }
</style>
