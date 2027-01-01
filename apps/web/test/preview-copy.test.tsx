/**
 * The preview panel of a permanent that is a copy (CR 707.2): the card drawn is the printed one, so what it copies, its type line and its
 * rules text now are written under it. A view made up for the test (SYNTHETIC names), no engine.
 */
import type { ObjectView } from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import { createAppStore } from '../src/store';
import { PreviewPanel } from '../src/ui/board/PreviewPanel';
import { StoreProvider } from '../src/ui/store-context';

async function panel(patch: Partial<ObjectView>) {
  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  await store
    .getState()
    .startGame({ seed: 11, humanDeck: 'white-knights', aiDeck: 'swamp-forest' });
  const snap = store.getState().snapshot;
  const seat = snap?.view.seats[snap.view.viewer];
  const first = seat?.hand?.[0];
  if (snap === null || first === undefined) throw new Error('no hand');
  const copy = {
    ...first,
    name: 'SYNTHETIC Mimic',
    zone: 'battlefield',
    supertypes: [],
    types: ['creature'],
    subtypes: ['Angel'],
    power: 5,
    toughness: 4,
    oracleText: 'Flying\nSYNTHETIC copied text.',
    permanentCopy: true,
    ...patch,
  } as ObjectView;
  store.setState({ snapshot: { ...snap, view: { ...snap.view, battlefield: [copy] } } });
  store.getState().hover(first.id);
  return renderToStaticMarkup(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>
      <PreviewPanel />
    </StoreProvider>,
  );
}

describe('the preview panel of a copy', () => {
  test('says whose copy it is, its type line and its rules text now', async () => {
    const html = await panel({ copiedName: 'SYNTHETIC Seraph' });
    expect(html).toContain('A copy of SYNTHETIC Seraph');
    expect(html).toContain('Angel');
    expect(html).toContain('SYNTHETIC copied text.');
  });

  test('a copy under the copied name is named by it', async () => {
    expect(await panel({})).toContain('A copy of SYNTHETIC Mimic');
  });

  test('a copy that kept part of itself: the copied card is drawn, and the kept lines are marked among its text now (CR 707.9b)', async () => {
    const html = await panel({
      copiedName: 'Sun Titan',
      copyKept: {
        card: 'SYNTHETIC Mimic',
        cardText: 'SYNTHETIC Fury — It becomes a copy, except it has vigilance and this ability.',
        name: true,
        keywords: ['vigilance'],
        thisAbility: true,
      },
    });
    expect(html).toContain('board-preview-copied');
    expect(html).toContain(encodeURIComponent('Sun Titan'));
    expect(html).toMatch(/<li data-kept="name"[^>]*>SYNTHETIC Mimic<\/li>/);
    // The copied text is not marked.
    expect(html).toMatch(/<li>Flying\nSYNTHETIC copied text\.<\/li>/);
    expect(html).toMatch(/<li data-kept="keyword:vigilance"[^>]*>Vigilance<\/li>/);
    expect(html).toMatch(/<li data-kept="this-ability"[^>]*>SYNTHETIC Fury — It becomes a copy/);
  });
});
