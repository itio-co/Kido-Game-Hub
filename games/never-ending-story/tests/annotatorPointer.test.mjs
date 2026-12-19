import assert from 'node:assert/strict';
import { containedImageBox, pointInBox } from '../src/modules/kido-ui-bridge/annotatorPointer.ts';

const frame = { left: 10, top: 20, width: 200, height: 100 };
const matching = containedImageBox(frame, { width: 400, height: 200 });
assert.deepEqual(matching, frame, 'an img sized to its bitmap uses the whole element as the hit target');

const letterboxed = containedImageBox(frame, { width: 100, height: 200 });
assert.ok(letterboxed.width < frame.width, 'a taller bitmap is letterboxed inside a wide frame');
assert.equal(letterboxed.height, frame.height);

const center = pointInBox(frame, 110, 70);
assert.deepEqual(center, { x: 0.5, y: 0.5 });
assert.equal(pointInBox(frame, 0, 0), null, 'a clear miss is not a pin');
const edge = pointInBox(frame, 10, 20);
assert.deepEqual(edge, { x: 0, y: 0 }, 'the corner of the picture is a valid pin');

console.log('annotatorPointer ok');
