import type { Meta, StoryObj } from '@storybook/svelte-vite';
import SettingsPageDemo from './SettingsPageDemo.svelte';

/**
 * SettingsPage: the standard master-detail settings control (src/modules/ui-controls).
 * Narrow (phone): category list -> tap -> detail page with a back arrow. Wide: persistent left rail + detail.
 * Close is always the rightmost header control. The frame below is a themed `.phone`, so the real theme tokens apply.
 */
const meta = {
  title: 'Controls/SettingsPage',
  component: SettingsPageDemo,
  tags: ['autodocs'],
  argTypes: {
    theme: { control: 'select', options: ['console', 'house', 'case', 'none'] },
    categoryCount: { control: { type: 'range', min: 1, max: 9, step: 1 } },
    forceMode: { control: 'select', options: [null, 'narrow', 'wide'] },
    selected: { control: 'text' },
  },
  args: { theme: 'house', width: 412, height: 640, categoryCount: 5, selected: null, forceMode: null, withActions: true, nested: false },
} satisfies Meta<typeof SettingsPageDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const WIDE = { width: 1000, height: 600 } as const;
const settle = (ms = 60) => new Promise<void>((r) => setTimeout(r, ms));
const click = async (root: HTMLElement, selector: string) => {
  (root.querySelector(selector) as HTMLElement | null)?.click();
  await settle();
};

/** Phone: the category list with a one-line summary each. */
export const NarrowList: Story = {};

/** Phone: a category opened. The header shows the back arrow and the category name. */
export const NarrowDetail: Story = { args: { selected: 'account' } };

/** Phone, 9 categories: the list scrolls inside the sheet. */
export const NarrowManyCategories: Story = { args: { categoryCount: 9, height: 560 } };

/** Wide: left rail, the selected category highlighted, the detail on the right. */
export const WideRail: Story = { args: { ...WIDE, selected: 'look', categoryCount: 6 } };

/** Wide, nothing picked: the first category is shown. */
export const WideDefaultsToFirst: Story = { args: { ...WIDE } };

/** Wide, 9 categories: the rail scrolls on its own. */
export const WideManyCategories: Story = { args: { ...WIDE, height: 520, categoryCount: 9, selected: 'storage' } };

/** Nested detail on a phone: Account -> Connections -> Unlink. The back arrow (or Escape) pops one level. */
export const NestedDetailNarrow: Story = {
  args: { nested: true },
  play: async ({ canvasElement }) => {
    await click(canvasElement, '[data-snav-item="account"]');
    await click(canvasElement, '[data-testid="demo-open-connections"]');
  },
};

/** Nested detail on a wide screen: the sub-page title and back arrow sit in the detail pane, the rail stays. */
export const NestedDetailWide: Story = {
  args: { ...WIDE, nested: true, selected: 'account' },
  play: async ({ canvasElement }) => {
    await click(canvasElement, '[data-testid="demo-open-connections"]');
  },
};

/** Console theme (dark blue). */
export const ThemeConsole: Story = { args: { theme: 'console', selected: 'look' } };
/** House theme (warm paper). */
export const ThemeHouse: Story = { args: { theme: 'house', selected: 'look' } };
/** Case notebook theme. */
export const ThemeCase: Story = { args: { theme: 'case', selected: 'look' } };
/** No theme chosen: the dark fallback palette of :root. */
export const FallbackDark: Story = { args: { theme: 'none' } };
/** Dark theme on a wide screen. */
export const WideConsole: Story = { args: { ...WIDE, theme: 'console', selected: 'sound' } };

/** Without header extras (no role pill). */
export const NoActions: Story = { args: { withActions: false } };
