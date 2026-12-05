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
