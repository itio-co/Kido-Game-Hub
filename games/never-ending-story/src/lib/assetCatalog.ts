import { assetUrl } from './assetUrl.ts';
import { SHOWCASE_ASSETS, type ShowcaseAsset } from './showcaseAssets';
import flow from '../../public/data/case-flow.json';
import nightstand from '../../assets-src/nightstand/asset.json';
import clock from '../../assets-src/clock/asset.json';

export type AssetKind = 'model' | 'scene' | 'story' | 'character' | 'reference';
export type AssetFilter = AssetKind | 'all';
export type AssetRecord = {
  key: string; title: string; titleEn: string; kind: AssetKind; slug: string;
  image: string; imageMode?: 'turntable' | 'render'; source: string; description: string;
  model?: ShowcaseAsset; metadata?: typeof nightstand | typeof clock;
};
const manifests = [nightstand, clock];
export const ASSET_KINDS: { id: AssetFilter; label: string; short: string }[] = [
  { id: 'all', label: 'All assets', short: 'All assets' },
  { id: 'model', label: '3D models', short: '3D model' },
  { id: 'scene', label: 'Scenes & maps', short: 'Scene' },
  { id: 'story', label: 'Story artwork', short: 'Story art' },
  { id: 'character', label: 'Characters', short: 'Character' },
  { id: 'reference', label: 'References', short: 'Reference' },
];
export const kindLabel = (kind: AssetFilter) => ASSET_KINDS.find((item) => item.id === kind)?.short ?? kind;
export const editorHref = (asset: ShowcaseAsset, variant = 'lowpoly') =>
  `#/editor?asset=${encodeURIComponent(asset.slug)}&model=${encodeURIComponent(variant)}`;

const models: AssetRecord[] = SHOWCASE_ASSETS.map((model) => {
  const metadata = manifests.find((item) => item.slug === model.slug);
  const clockModel = model.slug === clock.slug;
  return {
    key: model.slug, title: model.title, titleEn: metadata?.titleEn ?? model.title,
    kind: 'model', slug: model.slug, model, metadata,
    image: assetUrl(`catalog/${clockModel ? 'clock-three-quarter.png' : 'nightstand-turntable.png'}`),
    imageMode: clockModel ? 'render' : 'turntable',
    source: `assets-src/${model.slug.split('/').pop()}/asset.json`,
    description: metadata?.statusNotes ?? 'Editable model from the project registry.',
  };
});

// Resolve names and IDs from authored story data, with no inferred 3D availability.
const byImage = new Map<string, { title: string; titleEn?: string; slug: string; kind: AssetKind }>();
for (const scene of flow.scenes) byImage.set(scene.image, { ...scene,
  kind: ['grandma', 'uncle'].includes(scene.screen) ? 'character' : scene.screen === 'album' ? 'story' : 'scene',
});
const pageTitles = ['Grandma calls', 'Arriving at grandma’s', 'The missing album'];
for (const [index, page] of flow.pages.entries()) byImage.set(page.image, { ...page, titleEn: pageTitles[index], kind: 'story' });
for (const slot of flow.slots) if (!byImage.has(slot.image)) byImage.set(slot.image, { ...slot, titleEn: `Living room · ${slot.slug.split('/').pop()}`, kind: 'scene' });
byImage.set('player-room-wide.jpg', { title: 'ห้องของฉัน', titleEn: 'Player room', slug: 'player-room', kind: 'scene' });
// rin.jpg is a real project file but has no authored scene record. Keep its filename as the title.
byImage.set('rin.jpg', { title: 'rin.jpg', titleEn: 'Rin', slug: 'img/rin.jpg', kind: 'character' });

const images: AssetRecord[] = Object.keys(import.meta.glob('/public/img/*.jpg'))
  .sort().map((path) => {
    const filename = path.split('/').pop()!;
    const record = byImage.get(filename);
    return {
      key: `img/${filename}`, title: record?.title ?? filename, titleEn: record?.titleEn ?? filename,
      kind: record?.kind ?? 'scene', slug: record?.slug ?? `img/${filename}`,
      image: assetUrl(`img/${filename}`), source: `public/img/${filename}`,
      description: filename === 'player-room-wide.jpg'
        ? 'Original player-room artwork used as the visual reference for the 3D room.'
        : 'Existing 2D project artwork. An image asset, not an editable 3D model.',
    };
  });
const references: AssetRecord[] = models.flatMap(({ model, metadata }) => model?.ref ? [{
  key: `reference/${model.slug}`, title: `${model.title} · ภาพอ้างอิง`,
  titleEn: `${metadata?.titleEn ?? model.title} reference`, kind: 'reference' as const,
  slug: model.slug, image: model.ref.src || model.ref.mockup?.src || '',
  source: model.ref.privateFile ? 'God-only reference crop (private R2, GET /api/god/asset)' : `public/showcase/${model.slug.split('/').pop()}-ref.png`,
  description: model.ref.privateFile
    ? `The original ${model.ref.width} × ${model.ref.height} px reference crop is God-only; shown here is the artwork it was cut from. Used for camera matching.`
    : `Original ${model.ref.width} × ${model.ref.height} px crop from the project artwork. Used for camera matching; not a render.`,
  model,
}] : []);

// Case 02 «ลิ้นชักหมายเลข 7» approved reference art (EVENT-0002, nes-gdp-event PR #2), shown on #/assets.
const CASE02_REFS: [string, string, string][] = [
  ['01-young-grandpa', 'ปู่ตอนหนุ่ม', 'Young grandpa'],
  ['02-young-grandma-mali', 'ย่ามะลิตอนสาว', 'Young grandma Mali'],
  ['03-cabinet-12-drawers', 'ตู้เอกสาร 12 ชั้น', '12-drawer cabinet'],
  ['04-star-disc-front', 'แผ่นหมุนดาว ด้านหน้า', 'Star disc · front'],
  ['05-star-disc-back', 'แผ่นหมุนดาว ด้านหลัง', 'Star disc · back'],
  ['06-lantern', 'โคมไม้ของปู่', 'Grandpa’s lantern'],
  ['07-porch-lounge-chair', 'เก้าอี้นอนบนชานชั้น 2', '2F deck lounge chair'],
  ['08-star-z08', 'ดาวสะสม Z08 (ราศีสิงห์)', 'Zodiac star Z08 (Leo)'],
  ['09-recipe-book-and-notebook', 'สมุดสูตรและสมุดคืนเงา', 'Recipe book and notebook'],
  ['10-framed-photo-desk', 'รูปถ่ายปู่กับย่าบนโต๊ะ', 'Framed photo on the desk'],
  ['11-garden-porch-night', 'ชานชั้น 2 ตอนกลางคืน', '2F deck at night'],
];
const case02: AssetRecord[] = CASE02_REFS.map(([file, title, titleEn]) => ({
  key: `case02/${file}`, title: `คดี 02 · ${title}`, titleEn: `Case 02 · ${titleEn}`, kind: 'reference' as const,
  slug: `case-02/ref/${file}`, image: assetUrl(`img/case02/${file}.webp`), source: `public/img/case02/${file}.webp`,
  description: 'Approved Case 02 reference image (EVENT-0002 «ลิ้นชักหมายเลข 7»). Used as in-game art behind feature:case-02.',
}));

export const ASSET_CATALOG: AssetRecord[] = [...models, ...images, ...references, ...case02];

export { filterAssets } from './assetSearch';
