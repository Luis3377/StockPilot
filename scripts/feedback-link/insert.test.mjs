import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PLACEHOLDER, checkLink, insertFeedbackLink } from './insert.mjs';

// Made-up links in the shape Google Forms uses (never a real form).
const LINK = 'https://docs.google.com/forms/d/e/1FAIpQLSf-example_ONLY/viewform?usp=header';
const SHORT = 'https://forms.gle/Example123';

const dirs = [];
function built() {
  const dir = mkdtempSync(join(tmpdir(), 'feedback-link-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'assets'));
  // As Vite writes it: a template literal in the main bundle, checked at runtime.
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), `i5=(()=>{let e=\`${PLACEHOLDER}\`;return/^https:\\/\\/[^\\s]+$/.test(e)?e:null})()`);
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>StockPilot</title>');
  writeFileSync(join(dir, 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return dir;
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('the feedback link goes in at deploy time only', () => {
  it('replaces the stand-in with the tester link', () => {
    const dir = built();
    expect(insertFeedbackLink(dir, LINK)).toEqual({ files: 1, places: 1, linked: true });
    const js = readFileSync(join(dir, 'assets', 'index-abc123.js'), 'utf8');
    expect(js).toContain(`\`${LINK}\``);
    expect(js).not.toContain('feedback.invalid');
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe('<!doctype html><title>StockPilot</title>');
  });

  it('accepts a forms.gle short link, and trims spaces around a pasted link', () => {
    expect(checkLink(SHORT)).toEqual({ ok: true, link: SHORT });
    expect(checkLink(`  ${LINK}\n`)).toEqual({ ok: true, link: LINK });
  });

  it('with no link set, removes the stand-in so the app shows no Send feedback button', () => {
    for (const none of [undefined, '', '   ']) {
      const dir = built();
      expect(insertFeedbackLink(dir, none)).toEqual({ files: 1, places: 1, linked: false });
      expect(readFileSync(join(dir, 'assets', 'index-abc123.js'), 'utf8')).toContain('let e=``;');
    }
  });

  it('refuses anything but a Google Form link, changing nothing (it’s written into the code)', () => {
    for (const bad of ['http://docs.google.com/forms/d/e/x/viewform', 'https://example.com/form', `${LINK}\`;alert(1);//`, 'https://forms.gle/a b', 'https://docs.google.com/forms/d/e/x/edit']) {
      const dir = built();
      expect(() => insertFeedbackLink(dir, bad), bad).toThrow('tester link');
      expect(readFileSync(join(dir, 'assets', 'index-abc123.js'), 'utf8')).toContain(PLACEHOLDER);
    }
  });

  it('stops when the build has no stand-in (built without it), instead of deploying without a link unnoticed', () => {
    const dir = built();
    writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'i5=null');
    expect(() => insertFeedbackLink(dir, LINK)).toThrow('No feedback-link stand-in');
  });
});
