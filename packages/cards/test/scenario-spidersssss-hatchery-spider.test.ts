// Spidersssss deck (issue 1201): Hatchery Spider, "Undergrowth — When you cast this spell, reveal the top X cards of your library, where X is the number of creature cards in your
// graveyard. You may put a green permanent card with mana value X or less from among them onto the battlefield. Put the rest on the bottom of your library in a random order."
// The real card of the golden corpus, played through applyAction at a table of three. CR 701.20a (Reveal), CR 107.3c (an X the text defines, read as the ability resolves), CR 202.3
// (Mana Value: {X} in a card's cost is 0 outside the stack), CR 105.2c (a land is colorless), CR 401.4 (the rest on the bottom), CR 603.3 (a cast trigger resolves before the spell, and
// on its own when the spell is countered). The X card is SYNTHETIC (named so).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SPIDER = real('Hatchery Spider');
const OOZE = parsed('SYNTHETIC Dig Ooze', 'Creature — Ooze', '', {
  manaCost: '{X}{G}{G}',
  colors: ['G'],
  power: '3',
  toughness: '3',
});
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

/** Seat 0 casts Hatchery Spider with seven Forests; `graveyard` is theirs, `library` its top first. Seat 1 has three creature cards in its graveyard and a Counterspell. */
function game(graveyard: readonly string[], library: readonly string[]) {
  const b = scenario({ seats: 3 }).define(SPIDER).define(OOZE).seat(0).hand(SPIDER.name);
  b.battlefield('Forest', { count: 7 });
  if (graveyard.length > 0) b.graveyard(...graveyard);
  for (const [i, name] of library.entries()) b.library(name, { label: `top${i}` });
  b.library(...FILLER);
  return b
    .seat(1)
    .graveyard('Grizzly Bears', 'Llanowar Elves', 'Giant Spider')
    .hand('Counterspell')
    .battlefield('Island', 'Island')
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('the lowering of the Undergrowth trigger', () => {
  test('is a cast trigger: a reveal of the creature cards of your graveyard, one green permanent card with mana value at most that count', () => {
    const trigger = SPIDER.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    const count = {
      kind: 'countOf',
      filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
    };
    expect(trigger).toMatchObject({
      trigger: { kind: 'castSpell', self: true, by: 'you' },
      effect: {
        kind: 'lookAtTop',
        count,
        revealAll: true,
        take: { filter: { colors: ['G'] }, max: 1, to: 'battlefield', manaValueAtMost: count },
        rest: 'bottomRandom',
      },
    });
  });
});

describe('Hatchery Spider in play', () => {
  test('X is the creature cards of your own graveyard: the green permanent of mana value X or less may enter, the rest go to the bottom', () => {
    // Three creature cards (and an instant) in seat 0's graveyard: X = 3, whatever seat 1's graveyard holds.
    const g = game(
      ['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Murder'],
      ['Sol Ring', 'Giant Spider', 'Grizzly Bears', 'Llanowar Elves'],
    );
    g.act(0).cast(SPIDER.name, { pay: true });
    g.expect.stack([`${SPIDER.name} (ability)`, SPIDER.name]);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    // Sol Ring is not green, Giant Spider's mana value is 4, Llanowar Elves is the fourth card and was not revealed.
    expect(() =>
      g.act(0).chooseCards({ name: 'Giant Spider', seat: 0, zone: 'library' }),
    ).toThrow();
    expect(() => g.act(0).chooseCards('top3')).toThrow();
    g.act(0).chooseCards('top2');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
    // The two other revealed cards went to the bottom; the unrevealed Llanowar Elves is now on top.
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(7);
    expect(library[0]).toBe(g.id('top3'));
    expect(new Set(library.slice(-2))).toEqual(new Set([g.id('top0'), g.id('top1')]));
    // The spell resolves after its trigger.
    g.expect.zone(SPIDER.name, 'stack', { seat: 0 });
    g.passAll();
    g.expect.zone(SPIDER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the player may put nothing', () => {
    const g = game(['Grizzly Bears', 'Llanowar Elves'], ['Grizzly Bears', 'Island']);
    g.act(0).cast(SPIDER.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(6);
    expect(new Set(library.slice(-2))).toEqual(new Set([g.id('top0'), g.id('top1')]));
  });

  test('a land is colorless, so nothing can be chosen among lands, and an empty graveyard reveals nothing', () => {
    const g = game(['Grizzly Bears', 'Llanowar Elves'], ['Forest', 'Island', 'Grizzly Bears']);
    g.act(0).cast(SPIDER.name, { pay: true });
    g.passAll();
    g.expect.zone('Forest', 'library', { seat: 0, count: 1 });
    g.expect.zone(SPIDER.name, 'battlefield', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id('top2'));

    const empty = game([], ['Grizzly Bears']);
    empty.act(0).cast(SPIDER.name, { pay: true });
    empty.passAll();
    empty.expect.zone(SPIDER.name, 'battlefield', { seat: 0 });
    expect(empty.state.seats[0]?.library[0]).toBe(empty.id('top0'));
  });

  test('{X} in the cost of a card in the library is 0: an {X}{G}{G} card has mana value 2', () => {
    const one = game(['Grizzly Bears'], [OOZE.name]);
    one.act(0).cast(SPIDER.name, { pay: true });
    one.passAll();
    // X = 1 (seat 1's creature cards do not count): nothing can be chosen, so nothing is asked and the Spider resolves.
    one.expect.zone(OOZE.name, 'library', { seat: 0, count: 1 });
    one.expect.zone(SPIDER.name, 'battlefield', { seat: 0 });

    const two = game(['Grizzly Bears', 'Llanowar Elves'], [OOZE.name, 'Island']);
    two.act(0).cast(SPIDER.name, { pay: true });
    two.passAll();
    two.act(0).chooseCards('top0');
    two.expect.zone(OOZE.name, 'battlefield', { seat: 0, count: 1 });
  });

  test('countered, the trigger still resolves, and the Spider in the graveyard is counted then', () => {
    const g = game(['Grizzly Bears'], ['Grizzly Bears', 'Island']);
    g.act(0).cast(SPIDER.name, { pay: true });
    g.pass();
    g.act(1).cast('Counterspell', { targets: [{ name: SPIDER.name, zone: 'stack' }], pay: true });
    g.passAll();
    g.expect.zone(SPIDER.name, 'graveyard', { seat: 0 });
    // The trigger is still on the stack; X is now 2 (the Bears and the countered Spider).
    g.passAll();
    g.act(0).chooseCards('top0');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});
