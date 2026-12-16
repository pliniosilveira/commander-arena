// Ruthless Regiment deck (issue 199), group GA: Bounty Agent and Unexpectedly Absent, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Bounty Agent: "{T}, Sacrifice this creature: Destroy target legendary permanent that's an artifact, creature, or enchantment." (CR 205.2a, 205.4, 701.8, 602.2).
// Unexpectedly Absent: "Put target nonland permanent into its owner's library just beneath the top X cards of that library." (CR 401.7, 401.1, 107.3a, 108.3).
// The rulings of Unexpectedly Absent (2016-06-08): fewer than X cards in the library: on the bottom; X = 0: on top. CR numbers are as the code cites them (rules text unchecked).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const AGENT = real('Bounty Agent');
const ABSENT = real('Unexpectedly Absent');
const KING = parsed('Test Legendary King', 'Legendary Creature — Human', '', {
  power: '2',
  toughness: '2',
});
const RELIC = parsed('Test Legendary Relic', 'Legendary Artifact', '');
const SHRINE = parsed('Test Legendary Shrine', 'Legendary Enchantment', '');
const HOLD = parsed('Test Legendary Hold', 'Legendary Land', '');
const WALKER = parsed('Test Legendary Walker', 'Legendary Planeswalker — Test', '', {
  loyalty: '3',
});

describe('the cards are valid', () => {
  test.each([AGENT, ABSENT])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

/** Where the object labelled `label` is now (the DSL's zone check reads card names, and several seats have a Bears). */
const zoneOf = (g: ScenarioGame, label: string) => g.state.objects[g.id(label)]?.zone;

describe('Bounty Agent', () => {
  /** Seat 0 has the Agent ; every other seat has one legendary permanent of each kind and a Grizzly Bears. */
  function board(seats: 2 | 3 | 4): ScenarioGame {
    const b = scenario({ seats })
      .define(AGENT)
      .define(KING)
      .define(RELIC)
      .define(SHRINE)
      .define(HOLD)
      .define(WALKER);
    b.seat(0).battlefield(AGENT.name, { label: 'agent' });
    for (let s = 1; s < seats; s++) {
      b.seat(s)
        .battlefield(KING.name, { label: `king${s}` })
        .battlefield(RELIC.name, { label: `relic${s}` })
        .battlefield(SHRINE.name, { label: `shrine${s}` })
        .battlefield(HOLD.name, { label: `hold${s}` })
        .battlefield(WALKER.name, { label: `walker${s}` })
        .battlefield('Grizzly Bears', { label: `bear${s}` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  for (const seats of [2, 3, 4] as const) {
    test.each(['king', 'relic', 'shrine'])(
      `destroys a legendary %s of any opponent, the Agent tapped and sacrificed as the cost, at ${seats} seats (CR 602.2, 701.8)`,
      (kind) => {
        for (let s = 1; s < seats; s++) {
          const g = board(seats);
          g.act(0).activate('agent', { targets: [`${kind}${s}`] });
          g.expect.zone(AGENT.name, 'graveyard');
          g.passAll();
          expect(zoneOf(g, `${kind}${s}`)).toBe('graveyard');
          expect(zoneOf(g, `bear${s}`)).toBe('battlefield');
          g.expect.invariants();
        }
      },
    );
  }

  test.each(['bear1', 'hold1', 'walker1'])(
    'cannot target %s: a nonlegendary creature, a legendary land and a legendary planeswalker are not an artifact, creature or enchantment',
    (label) => {
      const g = board(3);
      expect(() => g.act(0).activate('agent', { targets: [label] })).toThrow();
    },
  );

  test('a legendary permanent of the controller can be the target too (no opponent restriction)', () => {
    const g = scenario({ seats: 3 }).define(AGENT).define(KING);
    g.seat(0).battlefield(AGENT.name, { label: 'agent' }).battlefield(KING.name, { label: 'mine' });
    const game = g.at('precombatMain', { active: 0, turn: 3 }).build();
    game.act(0).activate('agent', { targets: ['mine'] });
    game.passAll();
    expect(zoneOf(game, 'mine')).toBe('graveyard');
  });

  test('a summoning-sick Agent cannot use its tap cost (CR 302.6)', () => {
    const b = scenario({ seats: 3 }).define(AGENT).define(KING);
    b.seat(0).battlefield(AGENT.name, { label: 'agent', fresh: true });
    b.seat(1).battlefield(KING.name, { label: 'king' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    expect(() => g.act(0).activate('agent', { targets: ['king'] })).toThrow();
  });
});

describe('Unexpectedly Absent', () => {
  const library = (n: number) => Array.from({ length: n }, () => 'Plains');

  /** Seat 0 holds the spell with {X}{W}{W} available; every other seat has a Grizzly Bears (`bear<seat>`), a Forest (`land<seat>`) and `cards` cards in its library. */
  function board(seats: 2 | 3 | 4, cards = 20): ScenarioGame {
    const b = scenario({ seats }).define(ABSENT);
    b.seat(0)
      .library(...library(10))
      .hand(ABSENT.name)
      .battlefield('Plains', { count: 8 });
    for (let s = 1; s < seats; s++) {
      b.seat(s)
        .library(...library(cards))
        .battlefield('Grizzly Bears', { label: `bear${s}` })
        .battlefield('Forest', { label: `land${s}` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  /** The position of the permanent labelled `label` in the library of `seat`, counted from the top (0 is the top card), or -1. */
  const depth = (g: ScenarioGame, seat: number, label: string): number =>
    (g.state.seats[seat]?.library ?? []).indexOf(g.id(label));

  for (const seats of [2, 3, 4] as const) {
    test.each([0, 1, 3, 5])(
      `with X = %i the target goes below exactly the top X cards of its owner's library, at ${seats} seats (CR 401.7)`,
      (x) => {
        for (let s = 1; s < seats; s++) {
          const g = board(seats);
          g.act(0).cast(ABSENT.name, { x, targets: [`bear${s}`], pay: true });
          g.passAll();
          expect(depth(g, s, `bear${s}`)).toBe(x);
          g.expect.librarySize(s, 21);
          for (let other = 0; other < seats; other++) {
            if (other !== s) g.expect.librarySize(other, other === 0 ? 10 : 20);
          }
          g.expect.zone(ABSENT.name, 'graveyard');
          g.expect.invariants();
        }
      },
    );
  }

  test('a permanent its owner does not control goes to the library of its owner, not of its controller (CR 108.3, 401.1)', () => {
    const b = scenario({ seats: 3 }).define(ABSENT);
    b.seat(0)
      .library(...library(10))
      .hand(ABSENT.name)
      .battlefield('Plains', { count: 8 });
    b.seat(1).library(...library(10));
    b.seat(2)
      .library(...library(10))
      .battlefield('Grizzly Bears', { label: 'stolen', controller: 0 });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(ABSENT.name, { x: 2, targets: ['stolen'], pay: true });
    g.passAll();
    g.expect.librarySize(0, 10);
    g.expect.librarySize(1, 10);
    g.expect.librarySize(2, 11);
    expect(depth(g, 2, 'stolen')).toBe(2);
  });

  test('with fewer than X cards in the library the permanent goes on the bottom (ruling 2016-06-08)', () => {
    const g = board(3, 2);
    g.act(0).cast(ABSENT.name, { x: 5, targets: ['bear1'], pay: true });
    g.passAll();
    g.expect.librarySize(1, 3);
    expect(depth(g, 1, 'bear1')).toBe(2);
  });

  test('with an empty library it is the only card in it', () => {
    const g = board(2, 0);
    g.act(0).cast(ABSENT.name, { x: 3, targets: ['bear1'], pay: true });
    g.passAll();
    g.expect.librarySize(1, 1);
    expect(depth(g, 1, 'bear1')).toBe(0);
  });

  test('it takes any nonland permanent, not a land (CR 115.1)', () => {
    const g = board(3);
    expect(() => g.act(0).cast(ABSENT.name, { x: 1, targets: ['land1'], pay: true })).toThrow();
  });

  test('the X paid is the X of the spell: a card that says the same words with no X in its cost does not read', () => {
    const imported = parseOnly(
      spellCard(
        'Test Beneath Without X',
        "Put target nonland permanent into its owner's library just beneath the top X cards of that library.",
        { manaCost: '{W}{W}' },
      ),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
