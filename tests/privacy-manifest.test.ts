// What the iPhone app declares to Apple (PrivacyInfo.xcprivacy) is what the
// privacy data inventory says Fearville collects, and the App Store Connect
// answers written there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const inventory = read('docs/privacy-data-inventory.md');
const manifest = read('mobile/ios/App/App/PrivacyInfo.xcprivacy');

/** Apple's name for each data type: on the form, and in the manifest. */
const TYPES: Record<string, string> = {
  'Email Address': 'EmailAddress',
  Name: 'Name',
  'User ID': 'UserID',
  'Device ID': 'DeviceID',
  'Photos or Videos': 'PhotosorVideos',
  'Emails or Text Messages': 'EmailsOrTextMessages',
  'Gameplay Content': 'GameplayContent',
  'Customer Support': 'CustomerSupport',
  'Other User Content': 'OtherUserContent',
  'Product Interaction': 'ProductInteraction',
  'Purchase History': 'PurchaseHistory',
  'Crash Data': 'CrashData',
  'Other Diagnostic Data': 'OtherDiagnosticData',
};
/** How the inventory's rows name a type, where that is not Apple's name. */
const SHORT: Record<string, string> = {
  email: 'Email Address',
  photos: 'Photos or Videos',
  'text messages': 'Emails or Text Messages',
};

/** The rows of the first table under a heading, as cells. */
function table(heading: string) {
  const section = inventory.split(`\n## ${heading}\n`)[1]?.split('\n## ')[0];
  assert.ok(section, `No section "${heading}"`);
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    );
}

type Entry = {
  type: string;
  linked: boolean;
  tracking: boolean;
  purposes: string[];
};
const answers: Entry[] = table("Apple's App Privacy answers").map(
  ([, type, linked, tracking, purpose]) => ({
    type: TYPES[type] ?? assert.fail(`Unknown data type "${type}"`),
    linked: linked === 'Yes',
    tracking: tracking === 'Yes',
    purposes: purpose.split(',').map((p) => p.trim().replaceAll(' ', '')),
  }),
);

void test('the privacy manifest declares the same answers as the inventory', () => {
  const declared = manifest
    .split('<key>NSPrivacyCollectedDataTypes</key>')[1]
    .split('<dict>')
    .slice(1)
    .map((entry): Entry => {
      const flag = (name: string) =>
        /<(true|false)\/>/.exec(entry.split(`DataType${name}</key>`)[1])![1] ===
        'true';
      return {
        type: /<string>NSPrivacyCollectedDataType(\w+)<\/string>/.exec(
          entry,
        )![1],
        linked: flag('Linked'),
        tracking: flag('Tracking'),
        purposes: [
          ...entry.matchAll(
            /<string>NSPrivacyCollectedDataTypePurpose(\w+)<\/string>/g,
          ),
        ].map((match) => match[1]),
      };
    });
  assert.deepEqual(declared, answers);
  assert.match(manifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
});

void test('every kind of data the inventory lists as collected is declared', () => {
  const declared = new Set(answers.map((answer) => answer.type));
  const rows = table('Collected today');
  assert.ok(rows.length > 40);
  for (const [data, , , , categories] of rows) {
    // "Apple's types / Google's types", or why there is none.
    if (/^Not |in transit only/.test(categories)) continue;
    for (const category of categories.split(' / ')[0].split(';')) {
      const name = category.replace(/^.*:/, '').trim().toLowerCase();
      const type = Object.keys(TYPES).find(
        (known) => known.toLowerCase() === (SHORT[name] ?? name).toLowerCase(),
      );
      assert.ok(type, `"${data}" has an unknown Apple category "${category}"`);
      assert.ok(
        declared.has(TYPES[type]),
        `"${type}" is not declared (${data})`,
      );
    }
  }
});
