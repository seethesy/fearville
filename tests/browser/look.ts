// Reads the look of the screen in view: its page background and the styles of
// every visible primary button, secondary button, panel and text field (a
// toggle is a choice tile, not a button, so it is left out), plus
// any text whose contrast against its background is too low, and any gold
// frame that does not look like the shared part.
import { expect, type Page } from '@playwright/test';

export type Look = {
  page: string;
  primary: string[];
  secondary: string[];
  panel: string[];
  field: string[];
  lowContrast: string[];
  /** Gold frames drawn differently from the shared part. */
  oddGold: string[];
};

/** What the browser makes of a CSS value, such as a token: `var(--gold)`. */
export function computed(page: Page, property: string, value: string) {
  return page.evaluate(
    ([name, wanted]) => {
      const probe = document.createElement('i');
      probe.style.setProperty(name, wanted);
      document.body.appendChild(probe);
      const result = getComputedStyle(probe).getPropertyValue(name);
      probe.remove();
      return result;
    },
    [property, value],
  );
}

export async function readLook(page: Page): Promise<Look> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      );
    };
    type Colour = { r: number; g: number; b: number; a: number };
    const rgba = (value: string): Colour => {
      const m = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      // color(srgb …), from color-mix(), holds 0-1.
      const scale = value.startsWith('color(') ? 255 : 1;
      return {
        r: m[0] * scale,
        g: m[1] * scale,
        b: m[2] * scale,
        a: m[3] ?? 1,
      };
    };
    // The colour of a frame's or button's top to bottom gradient at one
    // height; null for any other picture.
    const gradientAt = (image: string, share: number): Colour | null => {
      const stops = image.match(/^linear-gradient\((rgb.*)\)$/)?.[1];
      if (!stops || stops.includes('gradient(')) return null;
      const list = [...stops.matchAll(/(rgba?\([^)]*\))(?: ([\d.]+)%)?/g)].map(
        (m, i, all) => ({
          colour: rgba(m[1]),
          at: m[2] ? Number(m[2]) / 100 : i / Math.max(1, all.length - 1),
        }),
      );
      if (list.some(({ colour }) => colour.a < 0.99)) return null;
      const next = list.findIndex(({ at }) => at >= share);
      if (next < 1) return list.at(next)!.colour;
      const [from, to] = [list[next - 1], list[next]];
      const part = (share - from.at) / (to.at - from.at);
      const mix = (key: 'r' | 'g' | 'b') =>
        from.colour[key] + (to.colour[key] - from.colour[key]) * part;
      return { r: mix('r'), g: mix('g'), b: mix('b'), a: 1 };
    };
    // The nearest solid background behind an element, at its middle; null
    // when a picture sits in between (its colour cannot be read from styles).
    const backdrop = (el: Element): Colour | null => {
      const box = el.getBoundingClientRect();
      const middle = box.top + box.height / 2;
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.borderImageSource !== 'none') return null;
        if (style.backgroundImage !== 'none') {
          const behind = node.getBoundingClientRect();
          return gradientAt(
            style.backgroundImage,
            Math.min(1, Math.max(0, (middle - behind.top) / behind.height)),
          );
        }
        const colour = rgba(style.backgroundColor);
        if (colour.a >= 0.99) return colour;
        if (colour.a > 0.01) return null;
      }
      return rgba(getComputedStyle(document.body).backgroundColor);
    };
    const luminance = (c: { r: number; g: number; b: number }) => {
      const channel = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return (
        0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
      );
    };
    const faded = (el: Element) => {
      for (let node: Element | null = el; node; node = node.parentElement)
        if (Number(getComputedStyle(node).opacity) < 1) return true;
      return false;
    };
    const unique = (values: string[]) => [...new Set(values)].sort();
    const styles = (
      selector: string,
      read: (s: CSSStyleDeclaration) => string,
    ) =>
      unique(
        [...document.querySelectorAll(selector)]
          .filter(visible)
          .map((el) => read(getComputedStyle(el))),
      );

    const frame = (s: CSSStyleDeclaration) =>
      `${s.backgroundImage} | ${s.boxShadow} | ${s.borderTopLeftRadius}`;
    const probe = document.createElement('i');
    probe.className = 'frame-gold';
    document.body.appendChild(probe);
    const gold = frame(getComputedStyle(probe));
    probe.remove();

    const root = getComputedStyle(document.documentElement);
    const heights = ['--control-small', '--control-height'].map((name) =>
      root.getPropertyValue(name).trim(),
    );
    const lowContrast: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || !visible(el) || faded(el)) continue;
      if (el.closest('.sr-only, .skip-link, [aria-hidden="true"]')) continue;
      // A control that is not available is gray on purpose.
      if (el.closest(':disabled, [aria-disabled="true"]')) continue;
      const style = getComputedStyle(el);
      const colour = rgba(style.color);
      const behind = backdrop(el);
      if (!behind || colour.a < 0.99) continue;
      const [light, dark] = [luminance(colour), luminance(behind)].sort(
        (a, b) => b - a,
      );
      const ratio = (light + 0.05) / (dark + 0.05);
      const size = parseFloat(style.fontSize);
      const large =
        size >= 24 ||
        (size >= 18.66 && Number(style.fontWeight) >= 700) ||
        // The labels on the mint and red buttons.
        (size >= 18 &&
          !!el.closest('.confirmation-yes, .confirmation-no, .danger'));
      if (ratio < (large ? 3 : 4.5))
        lowContrast.push(
          `${ratio.toFixed(2)} "${text.slice(0, 40)}" <${el.tagName.toLowerCase()} class="${el.className}">`,
        );
    }

    const pageBackdrop = backdrop(
      document.querySelector('main') ?? document.body,
    );
    return {
      page: pageBackdrop
        ? `rgb(${pageBackdrop.r}, ${pageBackdrop.g}, ${pageBackdrop.b})`
        : 'picture',
      primary: styles(
        '.primary:not([aria-pressed="true"])',
        (s) =>
          `${s.backgroundImage} | ${s.color} | ${s.borderTopLeftRadius} | ${s.minHeight}`,
      ),
      secondary: styles(
        '.secondary:not([aria-pressed])',
        // Two heights: small alone, full size beside a primary button.
        (s) =>
          `${s.backgroundImage} | ${s.color} | ${s.borderTopLeftRadius} | ${heights.includes(s.minHeight) ? 'a control height' : s.minHeight}`,
      ),
      panel: styles(
        // The Sandbox toolbar is a marked testing tool, not a page panel.
        '.panel:not(.sandbox-toolbar, .frame-gold), .night-rite',
        frame,
      ),
      field: styles(
        'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden])',
        (s) =>
          `${s.backgroundColor} | ${s.borderLeftColor} | ${s.borderTopLeftRadius} | ${s.minHeight}`,
      ),
      lowContrast: unique(lowContrast),
      // A night choice that has ended or is about to is drawn in its own way.
      oddGold: styles(
        '.frame-gold:not([data-state="ended"], [data-state="closed"], [data-urgent])',
        frame,
      ).filter((style) => style !== gold),
    };
  });
}

/**
 * The screen in view uses the reference look: the same page background, and
 * no button, panel, gold frame or field styled differently from the
 * reference's.
 */
export async function expectSameLook(
  page: Page,
  reference: Look,
  where: string,
) {
  const look = await readLook(page);
  expect.soft(look.page, `${where}: page background`).toBe(reference.page);
  for (const part of ['primary', 'secondary', 'panel', 'field'] as const)
    for (const style of look[part])
      expect.soft(reference[part], `${where}: ${part}`).toContain(style);
  expect.soft(look.lowContrast, `${where}: text contrast`).toEqual([]);
  expect.soft(look.oddGold, `${where}: gold frames`).toEqual([]);
  return look;
}
