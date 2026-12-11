/** Case-01 item catalog. Identities are written in items.json (UUID, kind, title, slug). */
import { registerCollections, registerItems, type Item } from '../item';
import catalog from './items.json' with { type: 'json' };
import collections from './collections.json' with { type: 'json' };

registerCollections(collections);
registerItems(catalog as Item[]);
