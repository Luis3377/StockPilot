import { describe, expect, it } from 'vitest';
import { checkForUpdate, isDifferentBuild, parseVersionFile } from './updates';
import { BUILD_ID } from './buildInfo';

const file = (build: string) => JSON.stringify({ app: 'StockPilot', version: '0.1.0', build, builtAt: '2026-12-20T10:00:00.000Z' });
const respond = (body: string, ok = true) => (async () => ({ ok, text: async () => body })) as unknown as typeof fetch;

describe('new version available', () => {
  it('reads only a real version file (not an error or sign-in page)', () => {
    expect(parseVersionFile(file('b2'))).toEqual({ version: '0.1.0', build: 'b2' });
    expect(parseVersionFile('<!doctype html><title>Sign in</title>')).toBeNull();
    expect(parseVersionFile(JSON.stringify({ app: 'Other', version: '1', build: 'x' }))).toBeNull();
    expect(parseVersionFile(JSON.stringify({ app: 'StockPilot', version: '1' }))).toBeNull();
  });

  it('offers a reload only when the site serves a different build', async () => {
    expect(isDifferentBuild({ version: '0.1.0', build: 'b1' }, 'b1')).toBe(false);
    expect(isDifferentBuild({ version: '0.1.0', build: 'b2' }, 'b1')).toBe(true);
    expect(isDifferentBuild(null, 'b1')).toBe(false);
    expect(await checkForUpdate(respond(file(BUILD_ID)))).toEqual({ version: '0.1.0', build: BUILD_ID });
  });

  it('stays quiet when offline or the site answers with an error', async () => {
    expect(await checkForUpdate(respond('', false))).toBeNull();
    expect(await checkForUpdate((async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch)).toBeNull();
  });
});
