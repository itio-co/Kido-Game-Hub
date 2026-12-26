/**
 * NES domain component definitions extending @itio/kido-ui's KidoComponentRegistry.
 * Pure TypeScript (no Svelte or DOM imports) so Node unit tests can import directly.
 */
import {
  BUILTIN_KIDO_COMPONENTS,
  KidoComponentRegistry,
  type KidoComponentDefinition,
} from '@itio/kido-ui';

/**
 * Custom components registered into NES's KidoComponentRegistry.
 *
 * Generic candidates ready to promote upstream to @itio/kido-ui later:
 * - nes-textarea (multiline text input)
 * - nes-image-lightbox (full-screen image lightbox)
 *
 * NES-specific / hybrid components:
 * - nes-wish-card-list (collapsible repeating wish card group)
 * - nes-image-annotator (screenshot pin + pen ink annotator + photo strip/review gallery)
 * - nes-wish-thread (Wish #16: Slack-like message thread with emoji picker and emoji reactions)
 */
export const NES_DOMAIN_COMPONENTS: readonly KidoComponentDefinition[] = [
  {
    type: 'nes-case-header',
    displayName: 'NES Case Header',
    category: 'layout',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'title', 'subtitle', 'badge', 'meta', 'action'],
    defaultProps: { status: 'active' },
  },
  {
    type: 'nes-stat-strip',
    displayName: 'NES Stat Strip',
    category: 'data',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'item', 'label', 'value', 'hint'],
    defaultProps: { columns: 4 },
  },
  {
    type: 'nes-evidence-card',
    displayName: 'NES Evidence Card',
    category: 'data',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'header', 'title', 'badge', 'body', 'meta', 'action'],
    defaultProps: { variant: 'default' },
  },
  {
    type: 'nes-action-bar',
    displayName: 'NES Action Bar',
    category: 'action',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'button'],
    defaultProps: { align: 'start' },
  },
  {
    type: 'nes-textarea',
    displayName: 'Multiline Textarea',
    category: 'input',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'label', 'input', 'hint'],
    defaultProps: { rows: 4, maxLength: 2000 },
  },
  {
    type: 'nes-wish-card-list',
    displayName: 'NES Wish Card List',
    category: 'data',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'header', 'list', 'card', 'empty'],
    defaultProps: { collapsible: true, openAction: 'openWish', zoomAction: 'zoomImage', toggleAction: 'toggleGroup' },
  },
  {
    type: 'nes-image-annotator',
    displayName: 'NES Image Annotator',
    category: 'input',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'stage', 'toolbar', 'dots', 'pinEditor', 'hint'],
    defaultProps: { mode: 'annotate', tool: 'pin' },
  },
  {
    type: 'nes-wish-thread',
    displayName: 'NES Wish Thread',
    category: 'data',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'title', 'list', 'message', 'reactions', 'composer', 'emojiPicker'],
    defaultProps: { sendAction: 'sendChat', inputAction: 'setChatDraft', reactAction: 'toggleChatReaction' },
  },
  {
    type: 'nes-image-lightbox',
    displayName: 'Image Lightbox',
    category: 'feedback',
    supportsChildren: false,
    supportsBind: true,
    slots: ['root', 'backdrop', 'image', 'closeButton'],
    defaultProps: { closeAction: 'closeLightbox' },
  },
];

export const NES_COMPONENT_TYPES: ReadonlySet<string> = new Set(
  NES_DOMAIN_COMPONENTS.map((c) => c.type)
);

/**
 * Create a KidoComponentRegistry containing all built-in @itio/kido-ui components
 * plus the NES domain components.
 */
export function createNesComponentRegistry(): KidoComponentRegistry {
  const registry = new KidoComponentRegistry(BUILTIN_KIDO_COMPONENTS);
  for (const def of NES_DOMAIN_COMPONENTS) {
    registry.register(def);
  }
  return registry;
}
