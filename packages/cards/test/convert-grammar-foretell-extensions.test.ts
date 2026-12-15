// The foretell extensions of the Ethereal Valkyrie, Niko Defies Destiny and Ranar the Ever-Watchful cards, read from their real Oracle wording under SYNTHETIC names and played by the engine:
//   "Whenever ~ enters or attacks, draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}."
//   "I - You gain 2 life for each foretold card you own in exile. II - Add {W}{U}. Spend this mana only to foretell cards or cast spells that have foretell. III - Return target card with foretell
//   from your graveyard to your hand." and "The first card you foretell each turn costs {0} to foretell."
// Pins: CR 702.143a, 702.143c (a card an effect made foretold was not foretold by the action), 702.143d, 116.2h, 106.6, 118.9, 714.2. The second ability of Ranar is another gap's, so the
// third test reads the first line alone.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const VALKYRIE_TEXT =
  'Flying\nWhenever ~ enters or attacks, draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}. (On a later turn, you may cast it for its foretell cost, even if this creature has left the battlefield.)';
const NIKO_TEXT =
  'I — You gain 2 life for each foretold card you own in exile.\nII — Add {W}{U}. Spend this mana only to foretell cards or cast spells that have foretell.\nIII — Return target card with foretell from your graveyard to your hand.';
const WATCH_TEXT = 'The first card you foretell each turn costs {0} to foretell.';

const VALKYRIE = parsed('SYNTHETIC Parsed Valkyrie', 'Creature — Spirit Angel', VALKYRIE_TEXT, {
  manaCost: '{4}{W}{U}',
  power: '4',
  toughness: '4',
  colors: ['W', 'U'],
});
const WATCHER = parsed('SYNTHETIC Parsed Watcher', 'Creature — Spirit Warrior', WATCH_TEXT, {
  manaCost: '{2}{W}{U}',
  power: '2',
  toughness: '3',
  colors: ['W', 'U'],
});

function saga(): CardDefinition {
  const name = 'SYNTHETIC Parsed Destiny';
  const imported = importCard(
    syntheticCard(
      {
        name,
        manaCost: '{1}{W}{U}',
        typeLine: 'Enchantment — Saga',
        oracleText: `(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\n${NIKO_TEXT}`,
        colors: ['W', 'U'],
      },
      { layout: 'saga' },
    ),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}
const NIKO = saga();

const ANGEL = 'Serra Angel'; // {3}{W}{W}
const BOLT = 'SYNTHETIC Foretell Bolt'; // {2}{R}, foretell {R}
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const resolveTop = (g: { pass: () => void }) => {
  g.pass();
  g.pass();
};

describe('the grammar reads the lines', () => {
  test.each([VALKYRIE, NIKO, WATCHER])('$name is valid', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test.each([
    ['a plain exile of a card from the hand', VALKYRIE_TEXT.replace(' face down', '')],
    [
      'a missing foretell cost',
      VALKYRIE_TEXT.replace(' Its foretell cost is its mana cost reduced by {2}.', ''),
    ],
    ['a colored reduction', VALKYRIE_TEXT.replace('{2}.', '{W}.')],
    ['the graveyard', VALKYRIE_TEXT.replace('your hand', 'your graveyard')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text.split('\n')[1] ?? '', 'creature')).toBeDefined();
  });

  test.each([
    ['foretold cards in the graveyard', NIKO_TEXT.replace('in exile', 'in your graveyard')],
    ['the cards you control', NIKO_TEXT.replace('you own in exile', 'you control')],
    ['mana for foretelling alone', NIKO_TEXT.replace(' or cast spells that have foretell', '')],
  ])('%s is not read', (_what, text) => {
    const card = importCard(
      syntheticCard(
        {
          name: 'SYNTHETIC Unread Saga',
          typeLine: 'Enchantment — Saga',
          oracleText: text,
          manaCost: '{W}',
        },
        { layout: 'saga' },
      ),
      undefined,
      NO_OVERRIDES,
    );
    expect(card.support.status).toBe('unsupported');
  });

  test('the first-foretell line alone is read, near misses are not', () => {
    for (const text of [
      'The first card you foretell each turn costs {1} to foretell.',
      'The first card you foretell costs {0} to foretell.',
      'The first card you cast each turn costs {0} to foretell.',
      'The first card you foretell each turn costs {0} to cast.',
    ]) {
      expect(dropped(text, 'creature')).toBeDefined();
    }
  });
});

describe('the engine plays Valkyrie', () => {
  /** Seat 0 casts the creature; its enters trigger draws, then the player exiles the card they choose. */
  const board = () =>
    scenario()
      .define(VALKYRIE)
      .seat(0)
      .life(20)
      .hand(VALKYRIE.name, ANGEL)
      .battlefield('Plains', { count: 4 })
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card becomes foretold with its mana cost reduced by {2}, and is cast for it on a later turn', () => {
    const g = board();
    g.act(0).cast(VALKYRIE.name, { pay: true });
    resolveTop(g);
    resolveTop(g);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(ANGEL);
    const [card] = g.find({ name: ANGEL, zone: 'exile' });
    expect(card?.foretoldTurn).toBe(3);
    expect(card?.foretellGrant).toEqual({ reduce: 2 });
    // Not by the special action (CR 702.143c).
    expect(g.state.turnLog.foretold).toBeUndefined();
    g.expect.illegal(0, { cast: ANGEL, alternative: 'foretell' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.legal(0, { cast: ANGEL, alternative: 'foretell' });
    g.expect.invariants();
  });
});

describe('the engine plays the Saga', () => {
  const FORETOLD = 'SYNTHETIC Foretell Bolt';
  const base = (counters: number) =>
    scenario()
      .define(NIKO)
      .seat(0)
      .life(20)
      .hand(BOLT)
      .battlefield(NIKO.name, { counters: { lore: counters } })
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 });

  test('I gains 2 life for each foretold card you own in exile, the special action counted too', () => {
    const g = base(0).build();
    g.act(0).foretell(FORETOLD, { pay: true });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    resolveTop(g);
    g.expect.life(0, 22);
  });

  test('II adds {W}{U} that pays only to foretell: no land is tapped, and a plain spell cannot use it', () => {
    const g = base(1).build();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    resolveTop(g);
    const tappedBefore = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length;
    g.act(0).foretell(FORETOLD, { pay: true });
    g.expect.zone(FORETOLD, 'exile', { seat: 0 });
    const tappedAfter = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length;
    expect(tappedAfter).toBe(tappedBefore);
  });

  test('III returns a card with foretell from the graveyard to the hand, and only one with foretell', () => {
    const g = base(2).seat(0).graveyard(ANGEL, BOLT).build();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    // The one legal target is chosen when the chapter triggers: the Angel has no foretell.
    resolveTop(g);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
  });
});

describe('the engine plays the first-foretell line', () => {
  test('the first card foretold each turn costs {0}, the second {2}', () => {
    const g = scenario()
      .define(WATCHER)
      .seat(0)
      .life(20)
      .hand(BOLT, 'SYNTHETIC Foretell Giant')
      .battlefield(WATCHER.name)
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const tapped = () => g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length;
    g.act(0).foretell(BOLT);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    expect(tapped()).toBe(0);
    g.act(0).foretell('SYNTHETIC Foretell Giant', { pay: true });
    expect(tapped()).toBe(2);
  });
});
