import { expect, test } from 'vitest';
import { deckChoices, infoOf, SHIPPED } from '../src/precons';

test('a shipped precon lists its commander art, and an edit to another commander drops it', () => {
  const infos = SHIPPED.snapshots.map(infoOf);
  const withArt = infos.find((i) => i.commanderImage !== undefined);
  expect(withArt?.commanderImage).toMatch(/^https:\/\/cards\.scryfall\.io\/art_crop\//);
  if (withArt === undefined) return;
  const [choice] = deckChoices([withArt], [], []);
  expect(choice?.commanderImage).toBe(withArt.commanderImage);
  expect(choice?.colors).toEqual(withArt.colors);
  expect(withArt.colors?.every((c) => 'WUBRG'.includes(c))).toBe(true);
  const edited = deckChoices(
    [withArt],
    [
      {
        id: 'o',
        name: withArt.name,
        text: 'Commander\n1 Some Other Commander\n',
        preconId: withArt.id,
      } as never,
    ],
    [],
  );
  expect(edited[0]?.commanderImage).toBeUndefined();
  expect(edited[0]?.colors).toBeUndefined();
});

test('a saved deck gets the art and colors of its commander from the looked-up cards', () => {
  const saved = [{ id: 's1', name: 'Mine', text: 'Commander\n1 Some Commander\n', savedAt: '' }];
  const looks = new Map([['Some Commander', { image: 'https://x/art.jpg', colors: ['U', 'R'] }]]);
  const [choice] = deckChoices([], [], saved, looks);
  expect(choice?.commanderImage).toBe('https://x/art.jpg');
  expect(choice?.colors).toEqual(['U', 'R']);
  expect(deckChoices([], [], saved)[0]?.colors).toBeUndefined();
});

test('a saved deck with partners lists both commanders and the union of their colors', () => {
  // SYNTHETIC: two partner commanders, one black and one white-blue.
  const saved = [{ id: 's2', name: 'Pair', text: 'Commander\n1 Alpha\n1 Beta\n', savedAt: '' }];
  const alpha = { image: 'https://x/a.jpg', colors: ['B'] };
  const beta = { image: 'https://x/b.jpg', colors: ['U', 'W'] };
  const both = new Map([
    ['Alpha', alpha],
    ['Beta', beta],
  ]);
  const [choice] = deckChoices([], [], saved, both);
  expect(choice?.commanders).toEqual(['Alpha', 'Beta']);
  expect(choice?.colors).toEqual(['W', 'U', 'B']);
  // Until the second commander is known the colors stay unknown, not just the first one's.
  expect(deckChoices([], [], saved, new Map([['Alpha', alpha]]))[0]?.colors).toBeUndefined();
});

test('a deck cell draws its commander from the printing links stored with the deck at once, with no default picture first', async () => {
  // SYNTHETIC: a precon whose list names a printing of its commander, and the links stored for it.
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { PreconsProvider } = await import('../src/ui/precons-context');
  const { useDeckChoices } = await import('../src/ui/use-deck-choices');
  const listed = 'https://cards.scryfall.io/art_crop/front/a/b/listed.jpg';
  const precon = {
    id: 'p1',
    name: 'Deck',
    blurb: '',
    commander: 'Some Commander',
    commanderImage: 'https://cards.scryfall.io/art_crop/front/c/d/default.jpg',
    decklist: 'Commander\n1x Some Commander (abc) 7\n',
    printingArt: { 'abc/7': { name: 'Some Commander', normal: null, artCrop: listed } },
  };
  const precons = {
    list: [precon],
    prepare: () => Promise.reject(new Error('unused')),
    editorService: () => ({ run: () => Promise.reject(new Error('unused')) }),
  } as never;
  let first: string | undefined;
  function Probe() {
    first ??= useDeckChoices().choices[0]?.commanderImage;
    return null;
  }
  // A server render is the first render only: the listed printing is there before any effect could ask for it.
  renderToStaticMarkup(createElement(PreconsProvider, { precons, children: createElement(Probe) }));
  expect(first).toBe(listed);
});

test('a deck cell whose listed printing is still looked up shows no picture, not the default it would replace', async () => {
  // SYNTHETIC: a precon whose list names a printing of its commander, with no links stored for it.
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { PreconsProvider } = await import('../src/ui/precons-context');
  const { ImportProvider } = await import('../src/ui/import/import-context');
  const { useDeckChoices } = await import('../src/ui/use-deck-choices');
  const precon = (id: string, decklist: string) => ({
    id,
    name: id,
    blurb: '',
    commander: 'Some Commander',
    commanderImage: 'https://cards.scryfall.io/art_crop/front/c/d/default.jpg',
    decklist,
  });
  const precons = {
    list: [
      precon('listed', 'Commander\n1x Some Commander (abc) 7\n'),
      precon('plain', 'Commander\n1x Some Commander\n'),
    ],
    prepare: () => Promise.reject(new Error('unused')),
    editorService: () => ({ run: () => Promise.reject(new Error('unused')) }),
  } as never;
  const never = () => new Promise<never>(() => undefined);
  const environment = {
    service: { run: never },
    decks: { list: never, overrides: never },
  } as never;
  let first: readonly (string | undefined)[] | undefined;
  function Probe() {
    first ??= useDeckChoices().choices.map((c) => c.commanderImage);
    return null;
  }
  // A server render is the first render only: the lookup of the listed printing has not answered.
  renderToStaticMarkup(
    createElement(ImportProvider, {
      environment,
      children: createElement(PreconsProvider, { precons, children: createElement(Probe) }),
    }),
  );
  // The deck that names a printing waits; the one that names none keeps the default at once.
  expect(first).toEqual([undefined, 'https://cards.scryfall.io/art_crop/front/c/d/default.jpg']);
});
