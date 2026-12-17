// Reads the look of the screen in view: its page background and the styles of
// every visible primary button, secondary button, panel and text field (a
// pressed toggle is a state, so it is left out), plus
// any text whose contrast against its background is too low.
import { expect, type Page } from '@playwright/test';

export type Look = {
  page: string;
  primary: string[];
  secondary: string[];
  panel: string[];
  field: string[];
  lowContrast: string[];
};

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
    const rgba = (value: string) => {
      const m = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
    };
    // The nearest solid background behind an element; null when a picture or
    // gradient sits in between (its colour cannot be read from styles).
    const backdrop = (el: Element): ReturnType<typeof rgba> | null => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage !== 'none') return null;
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
        size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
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
          `${s.backgroundColor} | ${s.color} | ${s.borderTopLeftRadius} | ${s.minHeight}`,
      ),
      secondary: styles(
        '.secondary:not([aria-pressed="true"])',
        (s) =>
          `${s.backgroundColor} | ${s.color} | ${s.borderTopLeftRadius} | ${s.minHeight}`,
      ),
      panel: styles(
        // The Sandbox toolbar is a marked testing tool, not a page panel.
        '.panel:not(.sandbox-toolbar), .night-rite',
        (s) =>
          `${s.backgroundColor} | ${s.borderLeftColor} | ${s.borderTopLeftRadius}`,
      ),
      field: styles(
        'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden])',
        (s) =>
          `${s.backgroundColor} | ${s.borderLeftColor} | ${s.borderTopLeftRadius} | ${s.minHeight}`,
      ),
      lowContrast: unique(lowContrast),
    };
  });
}

/**
 * The screen in view uses the reference look: the same page background, and
 * no button, panel or field styled differently from the reference's.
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
  return look;
}
