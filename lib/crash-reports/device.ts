// The browser and the operating system a crash report names, read from the
// user agent. The user agent itself is not sent.

export type Named = { name: string; version?: string };

// In order: a browser also names the ones it is built on.
const BROWSERS: [string, RegExp][] = [
  ['Edge', /Edg(?:A|iOS)?\/(\d+(?:\.\d+)?)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+(?:\.\d+)?)/],
  ['Opera', /(?:OPR|OPT)\/(\d+(?:\.\d+)?)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+(?:\.\d+)?)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+(?:\.\d+)?)/],
  ['Safari', /Version\/(\d+(?:\.\d+)?).* Safari\//],
  // The web view of the iOS app names no browser.
  ['WebKit', /AppleWebKit\/(\d+(?:\.\d+)?)/],
];

// Windows, macOS and Linux report a frozen version or none, so none is sent.
const SYSTEMS: [string, RegExp][] = [
  ['iOS', /(?:iPhone|iPad|iPod).*? OS (\d+(?:_\d+)?)/],
  ['Android', /Android (\d+(?:\.\d+)?)/],
  ['ChromeOS', /CrOS/],
  ['Windows', /Windows/],
  ['macOS', /Macintosh/],
  ['Linux', /Linux/],
];

function match(list: [string, RegExp][], userAgent: string): Named {
  for (const [name, pattern] of list) {
    const found = pattern.exec(userAgent);
    if (found)
      return found[1]
        ? { name, version: found[1].replace('_', '.') }
        : { name };
  }
  return { name: 'Other' };
}

/** An iPad in desktop mode calls itself a Mac; only its touch screen tells. */
export function deviceOf(userAgent: string, touchPoints = 0) {
  const os = match(SYSTEMS, userAgent);
  return {
    browser: match(BROWSERS, userAgent),
    os: os.name === 'macOS' && touchPoints > 1 ? { name: 'iOS' } : os,
  };
}
