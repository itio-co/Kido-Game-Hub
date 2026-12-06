import type { Preview } from '@storybook/svelte-vite';
import '../src/app.css';
import '../src/modules/theme/themes.css';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    controls: { expanded: true },
    backgrounds: { disable: true },
    a11y: { test: 'todo' },
  },
};

export default preview;
