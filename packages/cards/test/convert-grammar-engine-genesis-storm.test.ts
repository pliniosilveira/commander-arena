// "When you cast this spell, copy it for each time you've cast your commander from the command zone this game. / Reveal cards from the top of your library until you reveal a nonland permanent
// card. You may put that card onto the battlefield. Then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order." (Genesis Storm
// deck-support group, CR 701.20, 401.4, 903.8, 707.10, 603.4): the card is SYNTHETIC (a made-up name and cost) with the real Oracle text, imported through the grammar. Every test runs with three
// seats; the commander of another player does not count.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const STORM = parsed(
  'SYNTHETIC Parsed Storm',
  'Sorcery',
  "When you cast this spell, copy it for each time you've cast your commander from the command zone this game.\nReveal cards from the top of your library until you reveal a nonland permanent card. You may put that card onto the battlefield. Then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order.",
  { manaCost: '{G}', colors: ['G'] },
);
const AURA = parsed(
  'SYNTHETIC Parsed Aura',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+1.',
  { manaCost: '{1}{G}', colors: ['G'] },
);
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const SPIDER = 'Giant Spider';
const FILLER = Array.from({ length: 4 }, () => 'Island');

function board(casts: number, library: readonly string[]) {
  return scenario({ seats: 3 })
    .define(STORM)
    .define(AURA)
    .seat(0)
    .hand(STORM.name)
    .battlefield('Forest')
    .commander('Isamaru, Hound of Konda', { casts, label: 'cmd' })
    .library(...library, ...FILLER)
    .seat(1)
    .commander('Serra Angel', { casts: 5, label: 'theirs' })
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

type Game = ReturnType<typeof board>;
const cardName = (g: Game, card: `c${number}`): string | undefined => {
  const definition = g.state.cards[card]?.definition;
  return definition === undefined ? undefined : g.state.definitions[definition]?.name;
};
/** Where a card of the first seat's library is, counted from the bottom (0 is the last card); null when it is not there. */
const fromBottom = (g: Game, name: string): number | null => {
  const library = g.state.seats[0]?.library ?? [];
  const at = library.indexOf(g.object({ name, zone: 'library', seat: 0 }).id);
  return at < 0 ? null : library.length - 1 - at;
};
const onBattlefield = (g: Game, name: string): number =>
  Object.values(g.state.objects).filter(
    (o) =>
      o.zone === 'battlefield' &&
      o.card !== null &&
      cardName(g, o.card) === name &&
      o.controller === 0,
  ).length;

describe('Genesis Storm (CR 701.20, 401.4, 903.8, 707.10)', () => {
  test('no commander casts: one resolution; I may put the card found onto the battlefield, the rest go to the bottom', () => {
    const g = board(0, ['Mountain', 'Island', BEARS, ELVES]);
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Mountain', 'library', { seat: 0 });
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.zone(ELVES, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('declining: the card found goes to the bottom of the library with the others', () => {
    const g = board(0, ['Mountain', BEARS, ELVES]);
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(BEARS, 'library', { seat: 0 });
    g.expect.zone('Mountain', 'library', { seat: 0 });
    // the unrevealed cards are on top of the library; the two cards revealed are the last two
    expect([fromBottom(g, BEARS), fromBottom(g, 'Mountain')].sort()).toEqual([0, 1]);
    expect(fromBottom(g, ELVES)).toBeGreaterThan(1);
    g.expect.invariants();
  });

  test('the cards revealed before the card found go to the bottom even when it is put onto the battlefield', () => {
    const g = board(0, ['Mountain', 'Mountain', SPIDER, ELVES]);
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    const mountains = (g.state.seats[0]?.library ?? []).filter((id) => {
      const card = g.state.objects[id]?.card;
      return card != null && cardName(g, card) === 'Mountain';
    });
    expect(mountains).toHaveLength(2);
    expect(g.state.seats[0]?.library.slice(-2)).toEqual(mountains);
    g.expect.zone(ELVES, 'library', { seat: 0 });
  });

  test('two commander casts: two copies and the original, each reveals until its own nonland permanent card', () => {
    const g = board(2, [BEARS, 'Mountain', ELVES, SPIDER]);
    g.act(0).cast(STORM.name, { pay: true });
    // the cast trigger copies the spell twice (once for each cast of my commander), the copies are on the stack above the original
    g.passAll();
    expect(g.state.stack.length).toBe(3);
    // each of the three resolves in turn and asks whether to put the card found onto the battlefield
    for (let i = 0; i < 3; i += 1) {
      g.expect.pending('confirmOptional', 0);
      g.act(0).accept();
      g.passAll();
    }
    expect(onBattlefield(g, BEARS)).toBe(1);
    expect(onBattlefield(g, ELVES)).toBe(1);
    expect(onBattlefield(g, SPIDER)).toBe(1);
    g.expect.invariants();
  });

  test("another player's commander casts are not counted", () => {
    const g = board(0, [BEARS, ELVES]);
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    expect(onBattlefield(g, BEARS)).toBe(1);
    expect(onBattlefield(g, ELVES)).toBe(0);
  });

  test('an Aura found is put onto the battlefield attached to a creature I choose (CR 303.4f)', () => {
    const g = scenario({ seats: 3 })
      .define(STORM)
      .define(AURA)
      .seat(0)
      .hand(STORM.name)
      .battlefield('Forest')
      .battlefield(ELVES, { label: 'host' })
      .commander('Isamaru, Hound of Konda', { casts: 0, label: 'cmd' })
      .library('Mountain', AURA.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    if (g.state.pending !== null && g.state.pending.kind !== 'priority') {
      g.act(0).choosePermanents('host');
    }
    g.expect.zone(AURA.name, 'battlefield', { seat: 0 });
    g.expect.attached(AURA.name, 'host');
    g.expect.invariants();
  });

  test('a library with no nonland permanent card is revealed whole and goes back to the bottom', () => {
    const g = board(0, ['Mountain', 'Island']);
    const before = g.state.seats[0]?.library.length ?? 0;
    g.act(0).cast(STORM.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.library.length).toBe(before);
    g.expect.invariants();
  });
});
