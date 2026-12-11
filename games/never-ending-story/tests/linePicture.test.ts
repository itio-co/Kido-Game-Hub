import assert from 'node:assert/strict';
import { allowedLinePictureUrl, pictureFromClaims } from '../src/lib/linePicture.ts';

assert.equal(allowedLinePictureUrl('https://profile.line-scdn.net/0habc/200x200'), 'https://profile.line-scdn.net/0habc/200x200');
assert.equal(allowedLinePictureUrl('https://sprofile.line-scdn.net/pic.png'), 'https://sprofile.line-scdn.net/pic.png');
assert.equal(allowedLinePictureUrl('http://profile.line-scdn.net/x'), null, 'http is rejected');
assert.equal(allowedLinePictureUrl('https://evil.example/https://profile.line-scdn.net/x'), null);
assert.equal(allowedLinePictureUrl('https://profile.line-scdn.net.evil.example/x'), null);
assert.equal(allowedLinePictureUrl('javascript:alert(1)'), null);
assert.equal(allowedLinePictureUrl('data:image/png;base64,aaaa'), null);
assert.equal(allowedLinePictureUrl('https://user:pass@profile.line-scdn.net/x'), null);
assert.equal(allowedLinePictureUrl(''), null);
assert.equal(pictureFromClaims({ picture: 'https://profile.line-scdn.net/me.jpg' }), 'https://profile.line-scdn.net/me.jpg');
assert.equal(pictureFromClaims({ picture: 'https://example.com/me.jpg' }), null);
assert.equal(pictureFromClaims({ sub: 'kido-1' }), null);
console.log('linePicture ok');
