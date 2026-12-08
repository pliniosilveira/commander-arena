/**
 * Two things the printed card does not show (issues 837 and 838). A permanent whose types an effect changed ("is an Angel in addition to its
 * other types") says so on its tile and in the card preview, from a real engine state built with the scenario DSL; a revealed card is shown
 * as its printed card, not only as words. Cards are SYNTHETIC (the engine's `SYNTHETIC Angelic Mantle`) or the engine's basic fixtures.
 */
import { CREATURE_TYPES } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { RevealedCard } from '../src/game/revealed-cards';
import {
  typeChangeMark,
  typeChangeNotes,
  typeChangeOf,
  typeChangeWords,
} from '../src/game/type-changes';
import { createAppStore } from '../src/store';
import { HostStack } from '../src/ui/board/Attached';
import { PreviewPanel } from '../src/ui/board/PreviewPanel';
import { Tile } from '../src/ui/board/Tile';
import { StoreProvider } from '../src/ui/store-context';

const MANTLE = 'SYNTHETIC Angelic Mantle';
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

/** Grizzly Bears enchanted by the Mantle, which makes it an Angel in addition to its other types; another Bears stays as printed. */
function enchanted() {
  return scenario()
    .seat(0)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears', { label: 'bears' })
    .battlefield(MANTLE, { attachedTo: 'bears' })
    .battlefield('Grizzly Bears', { label: 'plain' })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
}

describe('typeChangeOf', () => {
  const bear = { supertypes: [], types: ['creature'], subtypes: ['Bear'] } as const;
  test('an added and a lost type are named; the same words in another order are no change', () => {
    expect(typeChangeOf({ ...bear, subtypes: ['Bear', 'Angel'] }, bear)).toEqual({
      added: ['Angel'],
      lost: [],
    });
    expect(typeChangeOf({ ...bear, types: ['artifact', 'creature'] }, bear)).toEqual({
      added: ['Artifact'],
      lost: [],
    });
    expect(typeChangeOf({ ...bear, subtypes: [] }, bear)).toEqual({ added: [], lost: ['Bear'] });
    expect(
      typeChangeOf(
        { ...bear, subtypes: ['Angel', 'Bear'] },
        { ...bear, subtypes: ['Bear', 'Angel'] },
      ),
    ).toBeNull();
  });

  test('every creature type is one word, so a changeling that lost them is not listed type by type', () => {
    const changeling = { ...bear, subtypes: [...CREATURE_TYPES] };
    expect(typeChangeOf(changeling, changeling)).toBeNull();
    expect(typeChangeOf({ ...bear, subtypes: [] }, changeling)).toEqual({
      added: [],
      lost: ['every creature type'],
    });
  });

  test('the words of the preview and the mark of the tile', () => {
    const change = { added: ['Angel'], lost: ['Bear'] };
    expect(typeChangeWords(change)).toBe('Gained Angel; lost Bear');
    expect(typeChangeWords({ added: [], lost: ['Creature'] })).toBe('Lost Creature');
    expect(typeChangeMark(change)).toBe('+Angel −Bear');
  });
});

describe('the host note', () => {
  test('names the enchanted creature with its printed type line, and not the creature that is as printed', () => {
    const g = enchanted();
    const view = g.view(0);
    const notes = typeChangeNotes(g.state, view);
    const bears = view.battlefield.filter((o) => o.name === 'Grizzly Bears');
    const angel = bears.find((o) => o.subtypes.includes('Angel'));
    const plain = bears.find((o) => !o.subtypes.includes('Angel'));
    if (angel === undefined || plain === undefined) throw new Error('the Mantle gave no Angel');
    expect(notes[angel.id]).toEqual({ supertypes: [], types: ['creature'], subtypes: ['Bear'] });
    expect(notes[plain.id]).toBeUndefined();
    expect(Object.keys(notes)).toHaveLength(1);
  });
});

describe('the board and the preview', () => {
  async function store() {
    const g = enchanted();
    const view = g.view(0);
    const s = createAppStore({ client: new GameHost({ clock: () => 0 }) });
    await s.getState().startGame({ seed: 11, humanDeck: 'white-knights', aiDeck: 'swamp-forest' });
    const snap = s.getState().snapshot;
    if (snap === null) throw new Error('no snapshot');
    s.setState({ snapshot: { ...snap, view, typeChanges: typeChangeNotes(g.state, view) } });
    const angel = view.battlefield.find((o) => o.subtypes.includes('Angel'));
    const plain = view.battlefield.find(
      (o) => o.name === 'Grizzly Bears' && !o.subtypes.includes('Angel'),
    );
    if (angel === undefined || plain === undefined) throw new Error('no creatures');
    return { s, angel, plain };
  }
  const render = (s: Awaited<ReturnType<typeof store>>['s'], node: React.ReactNode) =>
    renderToStaticMarkup(
      <StoreProvider store={{ ...s, getInitialState: () => s.getState() }}>{node}</StoreProvider>,
    );

  test('the tile of the Angel shows the added type and says it in its accessible name; the other Bears does not', async () => {
    const { s, angel, plain } = await store();
    const marked = render(s, <Tile object={angel} w={90} h={120} />);
    expect(marked).toContain('data-type-change');
    expect(marked).toContain('>+Angel<');
    expect(marked).toContain('gained angel');
    expect(marked).toContain('printed Creature — Bear');
    const as = render(s, <Tile object={plain} w={90} h={120} />);
    expect(as).not.toContain('data-type-change');
  });

  test('the preview of the Angel writes its type line now and the printed one', async () => {
    const { s, angel } = await store();
    s.getState().hover(angel.id);
    const html = render(s, <PreviewPanel />);
    expect(html).toContain('>Type now<');
    expect(html).toContain('Creature — Bear Angel. Gained Angel (printed Creature — Bear)');
  });

  test('a revealed card is drawn as its printed card, with its words under it', async () => {
    const { s } = await store();
    const card: RevealedCard = {
      key: '0-0-c1',
      seat: 1,
      owner: 1,
      from: 'library',
      name: 'Grizzly Bears',
      manaCost: ['1', 'G'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Bear'],
      oracleText: '',
    };
    s.getState().hover(null);
    s.setState({ preview: { hovered: null, revealed: [card] } });
    const html = render(s, <PreviewPanel />);
    expect(html).toContain('data-preview-revealed');
    expect(html).toMatch(/<img class="board-revealed-image"[^>]*Grizzly%20Bears/);
    expect(html).toContain('<b>Grizzly Bears</b>');
  });
});

describe('a tapped creature with an attachment', () => {
  test('the pile tilts as one: the stack is marked tapped and each attachment turns about the host centre', () => {
    const g = enchanted();
    const view = g.view(0);
    const host = view.battlefield.find((o) => o.subtypes.includes('Angel'));
    const mantle = view.battlefield.find((o) => o.name === MANTLE);
    if (host === undefined || mantle === undefined) throw new Error('no pile');
    const s = createAppStore({ client: new GameHost({ clock: () => 0 }) });
    const pile = (tapped: boolean) =>
      renderToStaticMarkup(
        <StoreProvider store={{ ...s, getInitialState: () => s.getState() }}>
          <HostStack host={{ ...host, tapped }} attachments={[mantle]} w={100} h={140} />
        </StoreProvider>,
      );
    // peek is 40% of 140 = 56: the host's centre is 56 + 70 below the attachment's top.
    expect(pile(true)).toContain('class="board-stack is-tapped"');
    expect(pile(true)).toContain('transform-origin:50px 126px');
    expect(pile(false)).toContain('class="board-stack"');
  });
});
