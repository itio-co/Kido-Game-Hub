import type { Meta, StoryObj } from '@storybook/svelte-vite';
import PlayerSettingsDemo from './PlayerSettingsDemo.svelte';

/** The real player Settings dialog (src/components/SettingsPanel.svelte, `menu` on = feature:settings-menu), offline. */
const meta = {
  title: 'Game/PlayerSettings',
  component: PlayerSettingsDemo,
  parameters: { layout: 'fullscreen' },
  args: { theme: 'house', width: 412, height: 800 },
  argTypes: { theme: { control: 'select', options: ['console', 'house', 'case'] } },
} satisfies Meta<typeof PlayerSettingsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Phone: Story = {};
export const Wide: Story = { args: { width: 1280, height: 800 } };
