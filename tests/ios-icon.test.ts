// App Store Connect refuses an app icon that has a transparency channel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ICONS = new URL(
  '../mobile/ios/App/App/Assets.xcassets/',
  import.meta.url,
);
const RGB = 2; // A PNG header's color type; 6 is the same with transparency.

for (const set of ['AppIcon', 'AppIconStaging'])
  void test(`${set} is 1024 pixels square with no transparency channel`, () => {
    const png = readFileSync(new URL(`${set}.appiconset/AppIcon.png`, ICONS));
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), 1024);
    assert.equal(png.readUInt32BE(20), 1024);
    assert.equal(png[25], RGB);
    assert.equal(png.includes('tRNS'), false);
  });
