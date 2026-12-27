import { expect, type Locator, type Page } from '@playwright/test';

// Safari can pan the visible rectangle independently of the layout viewport.
export async function phoneViewport(page: Page, height?: number, top = 0, panOnly = false) {
  await page.evaluate(({ height, top, panOnly }) => {
    const viewport = window.visualViewport!;
    for (const [key, value] of Object.entries({ height, offsetTop: top })) {
      if (height === undefined) Reflect.deleteProperty(viewport, key);
      else Object.defineProperty(viewport, key, { value, configurable: true });
    }
    if (!panOnly) viewport.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('scroll'));
  }, { height, top, panOnly });
}

export async function insidePhone(...targets: Locator[]) {
  for (const target of targets) {
    await expect(target).toBeInViewport({ ratio: 0.99 });
    // Playwright's viewport alone doesn't account for the simulated pan.
    await expect.poll(() => target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const v = window.visualViewport!;
      return Math.min(rect.top - v.offsetTop, v.offsetTop + v.height - rect.bottom,
        rect.left - v.offsetLeft, v.offsetLeft + v.width - rect.right);
    }), { message: String(target) + ' must fit inside the visual viewport' }).toBeGreaterThanOrEqual(-1);
  }
}
