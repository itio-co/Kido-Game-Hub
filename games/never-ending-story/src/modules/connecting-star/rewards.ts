/** Register constellation stickers and the rule that awards one per puzzle on a win. The item module does the granting. */
import { registerCollections, registerItems, registerRewardRule, type Item } from '../item';
import items from './items.json' with { type: 'json' };
import collections from './collections.json' with { type: 'json' };

registerCollections(collections);
registerItems(items as Item[]);
registerRewardRule({
  game: 'connecting-star',
  item: (event) => (event.puzzle ? `cs-${event.puzzle}` : null),
  once: 'puzzle',
});
