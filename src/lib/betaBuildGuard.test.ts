import { describe, expect, it } from 'vitest';
import { betaBuildProblems, isBetaBuild } from './betaBuildGuard';

const BETA = { VITE_CHANNEL: 'beta', VITE_FEEDBACK_URL: 'https://forms.example.com/x' };

describe('beta build guard: a private beta build never turns on paid AI (SP-016)', () => {
  it('the normal beta build (npm run build:beta) is allowed', () => {
    expect(betaBuildProblems('beta', BETA)).toEqual([]);
    expect(betaBuildProblems('beta', { ...BETA, VITE_SCAN_API_URL: '   ' })).toEqual([]); // blank = off
  });

  it('refuses an AI address in a beta build', () => {
    expect(betaBuildProblems('beta', { ...BETA, VITE_SCAN_API_URL: 'https://scanner.example' })).toEqual([
      'it would turn on paid AI (VITE_SCAN_API_URL is set)',
    ]);
    expect(betaBuildProblems('beta', { ...BETA, VITE_SCAN_API_URL: 'same-origin' })).toHaveLength(1);
  });

  it('still refuses when VITE_CHANNEL is overridden to look like production (the SP-016 gap)', () => {
    const problems = betaBuildProblems('beta', { VITE_CHANNEL: 'production', VITE_SCAN_API_URL: 'https://scanner.example' });
    expect(problems).toContain('it would turn on paid AI (VITE_SCAN_API_URL is set)');
    expect(problems).toContain('VITE_CHANNEL must be "beta" in a beta build (it is "production")');
    expect(betaBuildProblems('beta', {})).toEqual(['VITE_CHANNEL must be "beta" in a beta build (it is "")']);
  });

  it('a build in any mode that says it is the beta is held to the same rules', () => {
    expect(isBetaBuild('production', { VITE_CHANNEL: 'beta' })).toBe(true);
    expect(betaBuildProblems('production', { VITE_CHANNEL: 'beta', VITE_SCAN_API_URL: 'https://scanner.example' })).toHaveLength(1);
  });

  it('refuses test-only hooks in a beta build', () => {
    expect(betaBuildProblems('beta', { ...BETA, VITE_E2E_HOOKS: '1' })).toEqual(['it would include test-only hooks (VITE_E2E_HOOKS is set)']);
  });

  it('refuses the AI assistant build and any gateway setting in a beta build', () => {
    expect(betaBuildProblems('askai', { VITE_CHANNEL: 'beta' })).toEqual(['it would turn on paid AI (it is the "askai" build)']);
    expect(betaBuildProblems('scantest', { VITE_CHANNEL: 'beta' })).toEqual(['it would turn on paid AI (it is the "scantest" build)']);
    expect(betaBuildProblems('beta', { ...BETA, VITE_AI_GATEWAY: '/api/ai' })).toEqual(['it would turn on paid AI (VITE_AI_GATEWAY is set)']);
    expect(betaBuildProblems('beta', { ...BETA, VITE_AI_CHAT: '1', VITE_AI_GATEWAY: 'x' })).toEqual(['it would turn on paid AI (VITE_AI_CHAT, VITE_AI_GATEWAY are set)']);
    expect(betaBuildProblems('beta', { ...BETA, VITE_AI_GATEWAY: ' ' })).toEqual([]); // blank = off
    // The AI build itself, outside the beta, is the owner's to make.
    expect(betaBuildProblems('askai', {})).toEqual([]);
  });

  it('leaves other builds alone (the e2e AI build and the production build)', () => {
    expect(betaBuildProblems('scantest', { VITE_SCAN_API_URL: 'http://scan.test', VITE_E2E_HOOKS: '1' })).toEqual([]);
    expect(betaBuildProblems('production', {})).toEqual([]);
  });
});
