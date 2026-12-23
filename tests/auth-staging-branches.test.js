import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureShareTokenFromUrl, getShareToken } from '../src/services/auth';

vi.mock('../src/staging-banner.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, isStagingBuild: vi.fn(() => true) };
});

describe('captureShareTokenFromUrl on staging', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/blog/staging/');
  });

  it('captures and stores a share token, cleaning the URL', () => {
    window.history.replaceState(null, '', '/blog/staging/#share=dummy-token');
    expect(captureShareTokenFromUrl()).toBe('dummy-token');
    expect(getShareToken()).toBe('dummy-token');
    expect(window.location.hash).toBe('');
  });

  it('returns empty for a malformed share fragment', () => {
    window.history.replaceState(null, '', '/blog/staging/#share=%E0%A4%A');
    expect(captureShareTokenFromUrl()).toBe('');
  });

  it('returns empty when the URL carries no share token', () => {
    window.history.replaceState(null, '', '/blog/staging/#h-abc123');
    expect(captureShareTokenFromUrl()).toBe('');
  });
});
