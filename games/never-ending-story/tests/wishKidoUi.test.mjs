import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NES_COMPONENT_TYPES,
  createNesComponentRegistry,
  createNesKidoEngine,
  hasNesDomainDescendant,
} from '../src/modules/kido-ui-bridge/engine.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const screensDir = join(root, 'src/modules/god-mode/screens');

// 1. Registry includes all 4 Make a Wish custom components
const registry = createNesComponentRegistry();
for (const type of ['nes-textarea', 'nes-wish-card-list', 'nes-image-annotator', 'nes-image-lightbox', 'nes-wish-thread']) {
  assert.ok(registry.has(type), 'registry has ' + type);
  assert.ok(NES_COMPONENT_TYPES.has(type), 'NES_COMPONENT_TYPES has ' + type);
}

function findNode(nodes, id) {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNode(n.children ?? [], id);
    if (found) return found;
  }
  return null;
}

// 2. Composer screen (wish-composer.ui.yaml + wish-composer.schema.yaml)
const composerUi = readFileSync(join(screensDir, 'wish-composer.ui.yaml'), 'utf8');
const composerSchema = readFileSync(join(screensDir, 'wish-composer.schema.yaml'), 'utf8');
const composerActions = [];

const composerBaseData = {
  isSent: false,
  activeStep: 'write',
  notSending: true,
  canAttach: true,
  attachOpen: false,
  photoError: false,
  hasShots: false,
  hasDraft: false,
  hasFailure: false,
  hasReviewSubject: false,
  hasReviewText: false,
  sentTitle: 'Sent',
  sentBody: '',
  sentCode: '',
  attachLabel: 'Attach photo',
  reviewSubject: '',
  reviewText: '',
  failureText: '',
  titleField: { value: '', label: 'Title', placeholder: 'Short title', maxLength: 60, disabled: false },
  textField: { value: '', label: 'Description', placeholder: 'Write your wish', rows: 4, maxLength: 2000, disabled: false },
  annotator: { shots: [], currentIndex: 0, selectedPinId: null, tool: 'pin', marked: false, labels: {} },
  labels: {
    attachCapture: 'Capture',
    attachFile: 'Choose file',
    photoError: 'Invalid photo',
    draftSaved: 'Draft saved',
    draftDiscard: 'Discard',
    tagTitle: 'Tag photos',
    reviewTitle: 'Review',
    reviewSubject: 'Title',
    reviewText: 'Description',
    reviewPhotos: 'Photos',
    reviewEdit: 'Edit',
  },
};

const composerEngine = createNesKidoEngine({
  uiSchema: composerUi,
  dataSchema: composerSchema,
  data: composerBaseData,
  onAction: (ev) => composerActions.push(ev),
});

let snap = composerEngine.getSnapshot();
assert.equal(snap.schemaId, 'nes-wish-composer');
assert.equal(snap.errors.length, 0, 'composer schema errors: ' + JSON.stringify(snap.errors));
assert.equal(hasNesDomainDescendant(snap.tree[0]), true);
assert.equal(findNode(snap.tree, 'wish-write-step').visible, true, 'write step visible initially');
assert.equal(findNode(snap.tree, 'wish-tag-step').visible, false, 'tag step hidden initially');
assert.equal(findNode(snap.tree, 'wish-review-step').visible, false, 'review step hidden initially');
assert.equal(findNode(snap.tree, 'wish-sent-view').visible, false, 'sent view hidden initially');
assert.equal(findNode(snap.tree, 'wish-text-input').component, 'nes-textarea');

// Transition to tag step
composerEngine.setData({ ...composerBaseData, activeStep: 'tag', hasShots: true });
snap = composerEngine.getSnapshot();
assert.equal(snap.errors.length, 0);
assert.equal(findNode(snap.tree, 'wish-write-step').visible, false);
assert.equal(findNode(snap.tree, 'wish-tag-step').visible, true);
assert.equal(findNode(snap.tree, 'wish-annotator').component, 'nes-image-annotator');

// Transition to review and sent states
composerEngine.setData({ ...composerBaseData, activeStep: 'review', hasShots: true, hasReviewSubject: true, reviewSubject: 'Bigger button', hasReviewText: true, reviewText: 'bigger button' });
snap = composerEngine.getSnapshot();
assert.equal(findNode(snap.tree, 'wish-review-step').visible, true);
assert.equal(findNode(snap.tree, 'wish-review-photos-card').visible, true);

composerEngine.setData({ ...composerBaseData, isSent: true, activeStep: 'sent', sentCode: '#42' });
snap = composerEngine.getSnapshot();
assert.equal(findNode(snap.tree, 'wish-sent-view').visible, true);
assert.equal(findNode(snap.tree, 'wish-review-step').visible, false);

composerEngine.dispatch({ type: 'setDraftText', nodeId: 'wish-text-input', component: 'nes-textarea', payload: 'hello' });
composerEngine.dispatch({ type: 'addPin', nodeId: 'wish-annotator', component: 'nes-image-annotator', payload: { x: 0.5, y: 0.5 } });
assert.deepEqual(composerActions.map((a) => a.type), ['setDraftText', 'addPin']);

// 3. Wish List screen (wish-list.ui.yaml + wish-list.schema.yaml)
const listUi = readFileSync(join(screensDir, 'wish-list.ui.yaml'), 'utf8');
const listSchema = readFileSync(join(screensDir, 'wish-list.schema.yaml'), 'utf8');
const listActions = [];

const listBaseData = {
  canMakeWish: true,
  viewState: 'ready',
  yoursGroup: { key: 'yours', title: 'Your Whish', emptyText: 'Empty', folded: false, items: [] },
  comeTrueGroup: { key: 'come-true', title: 'The wish come true!!', emptyText: 'Empty', folded: false, items: [] },
  lightbox: { src: '', alt: 'Shot', ariaLabel: 'Enlarge', closeLabel: 'Close' },
  labels: { makeAWish: 'Make a Wish', loading: 'Loading', error: 'Error', retry: 'Retry' },
};

const listEngine = createNesKidoEngine({
  uiSchema: listUi,
  dataSchema: listSchema,
  data: listBaseData,
  onAction: (ev) => listActions.push(ev),
});

snap = listEngine.getSnapshot();
assert.equal(snap.schemaId, 'nes-wish-list');
assert.equal(snap.errors.length, 0, 'list schema errors: ' + JSON.stringify(snap.errors));
assert.equal(findNode(snap.tree, 'wish-list-groups').visible, true);
assert.equal(findNode(snap.tree, 'wish-group-yours').component, 'nes-wish-card-list');
assert.equal(findNode(snap.tree, 'wish-group-come-true').component, 'nes-wish-card-list');
assert.equal(findNode(snap.tree, 'wish-list-lightbox').component, 'nes-image-lightbox');

listEngine.dispatch({ type: 'openWish', nodeId: 'wish-group-yours', component: 'nes-wish-card-list', payload: 'w-1' });
listEngine.dispatch({ type: 'closeLightbox', nodeId: 'wish-list-lightbox', component: 'nes-image-lightbox' });
assert.deepEqual(listActions.map((a) => a.type), ['openWish', 'closeLightbox']);

// 4. Wish Detail screen (wish-detail.ui.yaml + wish-detail.schema.yaml)
const detailUi = readFileSync(join(screensDir, 'wish-detail.ui.yaml'), 'utf8');
const detailSchema = readFileSync(join(screensDir, 'wish-detail.schema.yaml'), 'utf8');
const detailActions = [];

const detailBaseData = {
  text: 'Make buttons bigger',
  detailSubject: '',
  showDetailSubject: false,
  showDetailText: true,
  editing: false,
  showDeleteConfirm: false,
  showPullBackActions: true,
  hasChangeError: false,
  changeError: '',
  hasScreenMeta: true,
  screenMeta: 'Room · v0.12.12',
  hasStoryMeta: false,
  storyMeta: '',
  hasVersionMeta: false,
  versionMeta: '',
  editField: { value: 'Make buttons bigger', rows: 6, maxLength: 2000, disabled: false },
  editActions: [],
  deleteConfirmActions: [],
  pullBackActions: [{ id: 'pull-back', label: 'Edit', action: 'startEdit', testid: 'wish-pull-back' }],
  lightbox: { src: '', alt: 'Shot', ariaLabel: 'Enlarge', closeLabel: 'Close' },
  showThread: true,
  thread: { messages: [], emojis: ['👍'], draft: '', labels: {} },
  labels: { deleteConfirm: 'Delete?' },
};

const detailEngine = createNesKidoEngine({
  uiSchema: detailUi,
  dataSchema: detailSchema,
  data: detailBaseData,
  onAction: (ev) => detailActions.push(ev),
});

snap = detailEngine.getSnapshot();
assert.equal(snap.schemaId, 'nes-wish-detail');
assert.equal(snap.errors.length, 0, 'detail schema errors: ' + JSON.stringify(snap.errors));
assert.equal(findNode(snap.tree, 'wish-detail-body-text').visible, true);
assert.equal(findNode(snap.tree, 'wish-detail-edit-panel').visible, false);
assert.equal(findNode(snap.tree, 'wish-detail-pullback-actions').visible, true);
assert.equal(findNode(snap.tree, 'wish-detail-lightbox').component, 'nes-image-lightbox');

detailEngine.setData({ ...detailBaseData, editing: true, showPullBackActions: false, showDetailText: false, showDetailSubject: false });
snap = detailEngine.getSnapshot();
assert.equal(findNode(snap.tree, 'wish-detail-body-text').visible, false);
assert.equal(findNode(snap.tree, 'wish-detail-edit-panel').visible, true);
assert.equal(findNode(snap.tree, 'wish-detail-edit-textarea').component, 'nes-textarea');

detailEngine.dispatch({ type: 'setEditText', nodeId: 'wish-detail-edit-textarea', component: 'nes-textarea', payload: 'Updated text' });
assert.deepEqual(detailActions.map((a) => a.type), ['setEditText']);

console.log('wishKidoUi: ok (registry, composer/list/detail YAML screens, visibility transitions, actions)');

// 5. Wish #16: the wish detail thread (nes-wish-thread) shows unless the author is editing a pulled-back wish
const threadNode = findNode(detailEngine.getSnapshot().tree, 'wish-detail-thread');
assert.ok(threadNode, 'detail screen has the wish thread');
assert.equal(threadNode.component, 'nes-wish-thread');
detailEngine.setData({ ...detailBaseData, showThread: true, thread: { messages: [], emojis: ['👍'], draft: '', labels: {} } });
assert.equal(findNode(detailEngine.getSnapshot().tree, 'wish-detail-thread').visible, true, 'thread visible on the detail');
detailEngine.setData({ ...detailBaseData, editing: true, showThread: false, thread: { messages: [], emojis: [], draft: '', labels: {} } });
assert.equal(findNode(detailEngine.getSnapshot().tree, 'wish-detail-thread').visible, false, 'thread hidden while editing');
assert.equal(detailEngine.getSnapshot().errors.length, 0, 'detail schema accepts thread data');
const wishListSrc = readFileSync(join(root, 'src/modules/god-mode/WishList.svelte'), 'utf8');
for (const a of ['setChatDraft', 'sendChat', 'insertChatEmoji', 'toggleChatReaction']) assert.ok(wishListSrc.includes("'" + a + "'"), 'WishList handles ' + a);
const bridgeNode = readFileSync(join(root, 'src/modules/kido-ui-bridge/NesKidoNode.svelte'), 'utf8');
assert.ok(bridgeNode.includes('<NesWishThread'), 'bridge renders nes-wish-thread');
const godTh = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/th.json'), 'utf8'));
const godEn = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/en.json'), 'utf8'));
for (const k of ['god.wish.chat.title', 'god.wish.chat.send', 'god.wish.chat.emoji', 'god.wish.chat.addReaction']) {
  assert.ok(godTh[k] && godEn[k], 'chat string ' + k + ' in th and en');
}
console.log('wishKidoUi: wish thread checks passed');
