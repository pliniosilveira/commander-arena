/**
 * The "Build a deck with Claude" panel (issue 1174) as static markup: its three states. The conversation behind it is
 * tested in `builder.test.ts`. The card search and support check are stubs that are never called.
 */
import type { CardSearch } from '@commander-arena/cards';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import type { BuilderApi } from '../src/builder/agent';
import { GameHost } from '../src/game/host';
import { MemoryDeckStore } from '../src/import/stores';
import type { ImportEnvironment } from '../src/import/types';
import { createAppStore } from '../src/store';
import { BuildPanel } from '../src/ui/import/BuildPanel';
import { StoreProvider } from '../src/ui/store-context';

const unused = async (): Promise<never> => {
  throw new Error('not used');
};
const search: CardSearch = { search: unused };
const env = (builder: boolean): ImportEnvironment => ({
  service: { run: unused },
  decks: new MemoryDeckStore(() => 0),
  ...(builder ? { search, support: unused, client: { resolveNames: unused } } : {}),
});
const api: BuilderApi = { create: unused };

const draw = (environment: ImportEnvironment, withApi: boolean) =>
  renderToStaticMarkup(
    <StoreProvider store={createAppStore({ client: new GameHost({ clock: () => 0 }) })}>
      <BuildPanel env={environment} onDeck={() => {}} {...(withApi ? { api } : {})} />
    </StoreProvider>,
  );

describe('BuildPanel', () => {
  test('without an API key it says what the key is for and offers to add one', () => {
    // The test runs without localStorage, so no key is stored.
    const out = draw(env(true), false);
    expect(out).toContain('Build a deck with Claude');
    expect(out).toContain('your own Anthropic API key');
    expect(out).toContain('Add your API key');
    expect(out).not.toContain('<textarea');
  });

  test('with a key it asks for the deck', () => {
    const out = draw(env(true), true);
    expect(out).toContain('Describe your deck');
    expect(out).toContain('<textarea');
    expect(out).toContain('Build my deck');
    expect(out).not.toContain('Cost so far');
  });

  test('a page without the card search draws nothing', () => {
    expect(draw(env(false), true)).toBe('');
  });
});
