// The redirect from the site's old addresses to its current one (worker/moved.ts).
import { describe, expect, test } from 'vitest';
import { movedRedirect } from '../worker/moved';

const env = {
  AUTH_ORIGIN: 'https://arena.example',
  REDIRECT_HOSTS: 'old-arena.example.workers.dev, www.arena.example',
};

describe('movedRedirect', () => {
  test('a page on an old host goes to the same path and query on the new origin, permanently', () => {
    const response = movedRedirect(
      new Request('https://old-arena.example.workers.dev/privacy.html?x=1'),
      env,
    );
    expect(response?.status).toBe(301);
    expect(response?.headers.get('Location')).toBe('https://arena.example/privacy.html?x=1');
  });

  test('the www host is listed too', () => {
    const response = movedRedirect(new Request('https://www.arena.example/'), env);
    expect(response?.headers.get('Location')).toBe('https://arena.example/');
  });

  test('a non-GET request keeps its method with 308', () => {
    const response = movedRedirect(
      new Request('https://old-arena.example.workers.dev/api/decks', { method: 'PUT', body: '[]' }),
      env,
    );
    expect(response?.status).toBe(308);
    expect(response?.headers.get('Location')).toBe('https://arena.example/api/decks');
  });

  test('the new origin, a preview version and localhost are served here', () => {
    for (const url of [
      'https://arena.example/',
      'https://abc123-old-arena.example.workers.dev/',
      'http://localhost:8787/',
    ]) {
      expect(movedRedirect(new Request(url), env)).toBeNull();
    }
  });

  test('nothing is redirected without both settings', () => {
    const request = new Request('https://old-arena.example.workers.dev/');
    expect(movedRedirect(request, { AUTH_ORIGIN: env.AUTH_ORIGIN })).toBeNull();
    expect(movedRedirect(request, { REDIRECT_HOSTS: env.REDIRECT_HOSTS })).toBeNull();
  });
});
