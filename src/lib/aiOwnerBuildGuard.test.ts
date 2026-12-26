import { describe, expect, it } from 'vitest';
import { aiOwnerBuildProblems, isAiOwnerBuild } from './aiOwnerBuildGuard';
import { betaBuildProblems } from './betaBuildGuard';

const OWNER = { VITE_CHANNEL: 'ai-owner', VITE_SCAN_API_URL: 'same-origin' };

describe('owner AI test build guard', () => {
  it('allows the normal owner build (npm run build:ai-owner)', () => {
    expect(aiOwnerBuildProblems('aiowner', OWNER)).toEqual([]);
    expect(aiOwnerBuildProblems('aiowner', { ...OWNER, VITE_SCAN_API_URL: '  same-origin ' })).toEqual([]);
  });

  it('only talks to its own Worker: any other AI address is refused, so is none', () => {
    for (const url of ['https://stockpilot-scanner.example.workers.dev', 'http://scan.test', '/', '']) {
      expect(aiOwnerBuildProblems('aiowner', { ...OWNER, VITE_SCAN_API_URL: url }), url).toEqual([
        `VITE_SCAN_API_URL must be "same-origin" (the owner test's own Worker), not "${url.trim()}"`,
      ]);
    }
  });

  it('refuses test hooks, a testers’ feedback link and a channel that hides what it is', () => {
    expect(aiOwnerBuildProblems('aiowner', { ...OWNER, VITE_E2E_HOOKS: '1' })).toEqual(['it would include test-only hooks (VITE_E2E_HOOKS is set)']);
    expect(aiOwnerBuildProblems('aiowner', { ...OWNER, VITE_FEEDBACK_URL: 'https://forms.example/x' })).toHaveLength(1);
    expect(aiOwnerBuildProblems('aiowner', { ...OWNER, VITE_CHANNEL: 'production' })).toEqual([
      'VITE_CHANNEL must be "ai-owner" in an owner AI test build (it is "production")',
    ]);
  });

  it('a build in another mode that says it is the owner test is held to the same rules', () => {
    expect(isAiOwnerBuild('production', { VITE_CHANNEL: 'ai-owner' })).toBe(true);
    expect(aiOwnerBuildProblems('production', { VITE_CHANNEL: 'ai-owner', VITE_SCAN_API_URL: 'https://elsewhere.example' })).toHaveLength(1);
  });

  it('leaves every other build alone', () => {
    expect(aiOwnerBuildProblems('production', {})).toEqual([]);
    expect(aiOwnerBuildProblems('scantest', { VITE_SCAN_API_URL: 'http://scan.test', VITE_E2E_HOOKS: '1' })).toEqual([]);
  });

  it('cannot be used to turn AI on in the private beta: the beta rule still refuses it', () => {
    expect(betaBuildProblems('beta', { ...OWNER })).toContain('it would turn on paid AI (VITE_SCAN_API_URL is set)');
    expect(betaBuildProblems('aiowner', { VITE_CHANNEL: 'beta', VITE_SCAN_API_URL: 'same-origin' })).toContain('it would turn on paid AI (VITE_SCAN_API_URL is set)');
  });
});
