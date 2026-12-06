import type { StorybookConfig } from '@storybook/svelte-vite';

// Local component catalogue for the shared UI controls (src/modules/ui-controls). Never deployed.
//   npm run storybook         dev server on http://127.0.0.1:6006
//   npm run build-storybook   static build into storybook-static/ (git-ignored)
const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.ts'],
  addons: ['@storybook/addon-a11y'],
  framework: {
    name: '@storybook/svelte-vite',
    options: { builder: { viteConfigPath: '.storybook/vite.config.ts' } },
  },
  core: { disableTelemetry: true },
};

export default config;
