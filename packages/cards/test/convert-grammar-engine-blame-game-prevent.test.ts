// Blame Game deck, the prevention group: Comeuppance, Deflecting Palm, Gideon's Sacrifice and Take the Bait, read from their REAL Oracle text (the golden corpus) through the grammar with no
// override, and run by the engine as the parser wrote them, at three and four seats. Pins: CR 615.1, 615.5 and 615.8 (a prevention effect that also does something; the shield of "the
// next time" is used up by the first damage it prevents), CR 609.7a and 609.7b (a source of the player's choice; "sources you don't control" is rechecked as the damage would be dealt),
// CR 614.9, 614.5 and 616.1 (a redirection effect: it does nothing when the chosen permanent has left, it applies once to an event, the damaged player orders it with the others), CR 101.2
// and 601.3 (a restriction on when the card may be cast), CR 701.15 (goad), CR 500.8 (an additional combat phase) and CR 120.3 (the spell, not the original source, deals the new damage).
// The grammar's own cases and near misses are in `parser-prevent-reflect.test.ts`.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const entry = GOLDEN.find((c) => c.name === name);
  if (entry === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(entry), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const COME = 'Comeuppance';
const PALM = 'Deflecting Palm';
const GIDEON = "Gideon's Sacrifice";
const BAIT = 'Take the Bait';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

/** Passes priority until the declare blockers step has begun, with `attackers` of seat 0 declared at seat `at` and nobody blocking. */
function attackAndGetToBlockers(g: ScenarioGame, attackers: readonly string[], at: number) {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers(attackers.map((attacker) => ({ attacker, target: { player: at } })));
  g.passAll();
  const d = g.state.pending;
  if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
}

describe('the real cards', () => {
  test('the AST the grammar writes for Comeuppance: a shield for each recipient that deals the damage back', () => {
    const face = real(COME).faces[0];
    const shield = {
      kind: 'preventDamage',
      scope: 'all',
      amount: 'all',
      duration: 'untilEndOfTurn',
      byFilter: { controller: 'opponent' },
      reflect: 'creatureOrController',
    } as const;
    expect(face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { ...shield, to: { kind: 'you' } },
        {
          ...shield,
          to: { kind: 'each', filter: { types: ['planeswalker'], controller: 'you' } },
        },
      ],
    });
  });

  test('the AST for Deflecting Palm: a source is chosen, then the next damage it would deal to you is prevented', () => {
    expect(real(PALM).faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'source',
          filter: {},
          count: 1,
          exactly: true,
          damageSource: true,
        },
        {
          kind: 'preventDamage',
          scope: 'all',
          amount: 'all',
          to: { kind: 'you' },
          by: { kind: 'chosen', id: 'source' },
          once: true,
          reflect: 'sourceController',
          duration: 'untilEndOfTurn',
        },
      ],
    });
  });

  test("the AST for Gideon's Sacrifice: a choice and a redirection to it", () => {
    expect(real(GIDEON).faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'chosen',
          filter: {
            controller: 'you',
            anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
          },
          count: 1,
          exactly: true,
        },
        {
          kind: 'redirectDamageTo',
          to: { kind: 'chosen', id: 'chosen' },
          duration: 'untilEndOfTurn',
        },
      ],
    });
  });

  test('the AST for Take the Bait: cast only during combat on an opponent’s turn, prevent, untap, goad, one more combat', () => {
    const face = real(BAIT).faces[0];
    expect(face?.abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: {
          kind: 'not',
          term: {
            kind: 'and',
            terms: [
              {
                kind: 'or',
                terms: [
                  'beginningOfCombat',
                  'declareAttackers',
                  'declareBlockers',
                  'firstStrikeDamage',
                  'combatDamage',
                  'endOfCombat',
                ].map((step) => ({ kind: 'duringStep', step })),
              },
              { kind: 'not', term: { kind: 'yourTurn' } },
            ],
          },
        },
      },
    ]);
    const attackers = {
      kind: 'each',
      filter: { zone: 'battlefield', types: ['creature'], attacking: true },
    };
    expect(face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'preventDamage',
          scope: 'combat',
          amount: 'all',
          duration: 'untilEndOfTurn',
          to: { kind: 'you' },
        },
        {
          kind: 'preventDamage',
          scope: 'combat',
          amount: 'all',
          duration: 'untilEndOfTurn',
          to: { kind: 'each', filter: { types: ['planeswalker'], controller: 'you' } },
        },
        { kind: 'untap', objects: attackers },
        { kind: 'goad', objects: attackers },
        { kind: 'extraCombat' },
      ],
    });
  });
});

describe('Comeuppance (CR 615.5, 609.7b, 120.3)', () => {
  const comeuppance = real(COME);
  /** Seat 0 has Bears and a Bolt; seat 1 has Comeuppance, a planeswalker and a Mountain; seat 2 and seat 3 (four seats) have a Bolt. */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(comeuppance)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', { count: 4 })
      .battlefield('Mountain')
      .battlefield(WALKER, { label: 'walker' })
      .hand(COME, BOLT)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(BOLT);
    return (
      seats === 4
        ? b
            .seat(3)
            .library(...LIBRARY)
            .battlefield('Mountain')
            .hand(BOLT)
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  /** Seat 0 passes with an empty stack and seat 1 casts Comeuppance, which resolves. */
  const withShield = (g: ScenarioGame) => {
    g.act(0).pass();
    g.act(1).cast(COME, { pay: true });
    g.passAll();
    return g;
  };

  test('a noncreature source: the damage is prevented and the spell deals that much to the source’s controller', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(COME, { pay: true });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 37);
    g.expect.invariants();
  });

  test('every other player’s source is covered, and its own controller takes the damage (3 seats)', () => {
    const g = withShield(game());
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 37);
    g.expect.life(0, 40);
  });

  test('every other player’s source is covered at four seats', () => {
    const g = withShield(game(4));
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(3, 37);
    g.expect.life(2, 40);
  });

  test('a planeswalker you control is covered, and the damage is dealt back', () => {
    const g = withShield(game());
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['walker'] });
    g.passAll();
    g.expect.counters('walker', { loyalty: 4 });
    g.expect.life(0, 37);
  });

  test('damage from a source you control, and damage to another player, is not prevented', () => {
    const g = withShield(game());
    g.act(0).pass();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(0, 40);
  });

  test('a creature source: that much damage is dealt to the creature, not to its controller', () => {
    const g = game();
    attackAndGetToBlockers(g, ['bears'], 1);
    g.act(0).pass();
    g.act(1).cast(COME, { pay: true });
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    // Two damage to a 2/2: it has been put into the graveyard by the damage the spell dealt.
    g.expect.zone('Grizzly Bears', 'graveyard');
  });

  test('the same creature attacking a player who is not protected deals its damage', () => {
    const g = game();
    attackAndGetToBlockers(g, ['bears'], 2);
    g.act(0).pass();
    g.act(1).cast(COME, { pay: true });
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(2, 38);
    g.expect.zone('Grizzly Bears', 'battlefield');
  });

  test('the shield ends with the turn', () => {
    const g = withShield(game());
    g.advanceTo('cleanup');
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'preventDamage')).toEqual([]);
  });
});

describe('Deflecting Palm (CR 609.7a, 615.8, 615.5)', () => {
  const palm = real(PALM);
  /** Seat 0 has Bears and two Bolts; seat 1 has the Palm; seat 2 (and seat 3 at four seats) has a Bolt. */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(palm)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', 'Mountain')
      .hand(PALM)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(BOLT);
    return (
      seats === 4
        ? b
            .seat(3)
            .library(...LIBRARY)
            .battlefield('Mountain')
            .hand(BOLT)
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('the controller chooses the Bolt on the stack; its damage to them is prevented and dealt to its controller', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    // The source is chosen as the spell resolves (CR 609.7a): the Bolt is on the stack.
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 37);
    g.expect.invariants();
  });

  test('a permanent can be chosen: the next damage it deals to the controller is prevented and dealt to its controller', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('bears');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.life(0, 38);
    g.expect.damage('bears', 0);
  });

  test('damage from another source is dealt, and the shield is used up by its first damage', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(1, 40);
    // Another Bolt from the same player, and one from another player: neither is the chosen source.
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(2, 40);
  });

  test('only damage to its controller is prevented, not damage to another player', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(0, 40);
  });

  test('at four seats the damage goes to the controller of the chosen source', () => {
    const g = game(4);
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('bears');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.life(0, 38);
    g.expect.life(3, 40);
  });
});

describe('Deflecting Palm is used up by the first damage it prevents (CR 615.8)', () => {
  test('a double striker chosen as the source: its first strike damage is prevented, its regular damage is dealt', () => {
    const g = scenario()
      .define(real(PALM))
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Fencing Ace', { label: 'ace' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', 'Mountain')
      .hand(PALM)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(PALM, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('ace');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'ace', target: { player: 1 } }]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    g.advanceTo('endOfCombat');
    // One damage prevented and dealt back to seat 0; the second event of the double strike is dealt to seat 1.
    g.expect.life(0, 39);
    g.expect.life(1, 39);
  });
});

describe("Gideon's Sacrifice (CR 614.9, 614.5, 616.1)", () => {
  const sacrifice = real(GIDEON);
  const V55 = 'SYNTHETIC Vanilla 5/5';
  /** Seat 1 has the Sacrifice, a 5/5, Bears and a planeswalker; seats 0 and 2 (and 3) have Bolts. */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(sacrifice)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield(BEARS, { label: 'attacker' })
      .hand(BOLT, BOLT, BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', 'Plains')
      .battlefield(V55, { label: 'big' })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(WALKER, { label: 'walker' })
      .hand(GIDEON, GIDEON)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(BOLT);
    return (
      seats === 4
        ? b
            .seat(3)
            .library(...LIBRARY)
            .battlefield('Mountain')
            .hand(BOLT)
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  /** Seat 0 passes and seat 1 casts the Sacrifice choosing `chosen`. */
  const withRedirect = (g: ScenarioGame, chosen: string) => {
    g.act(0).pass();
    g.act(1).cast(`${GIDEON}[0]`, { pay: true });
    g.passAll();
    g.act(1).choosePermanents(chosen);
    return g;
  };

  test('the choice is one of your creatures and planeswalkers', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(`${GIDEON}[0]`, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the choice');
    expect(d.legal.map((id) => id).sort()).toEqual(
      [g.id('big'), g.id('bears'), g.id('walker')].sort(),
    );
  });

  test('damage to you is dealt to the chosen permanent, by the same source', () => {
    const g = withRedirect(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.damage('big', 3);
    g.expect.invariants();
  });

  test('damage to another permanent you control is dealt to the chosen permanent', () => {
    const g = withRedirect(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['bears'] });
    g.passAll();
    g.expect.damage('bears', 0);
    g.expect.damage('big', 3);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['walker'] });
    g.passAll();
    g.expect.counters('walker', { loyalty: 4 });
    // Six damage in all kills the 5/5 that took it.
    g.expect.zone('SYNTHETIC Vanilla 5/5', 'graveyard');
  });

  test('damage to other players is not redirected (3 seats)', () => {
    const g = withRedirect(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.damage('big', 0);
  });

  test('damage from every other player’s source is redirected, at four seats', () => {
    const g = withRedirect(game(4), 'big');
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.damage('big', 3);
  });

  test('combat damage is redirected as a whole, to a permanent that need not survive it', () => {
    const g = withRedirect(game(), 'bears');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'attacker', target: { player: 1 } }]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'graveyard');
  });

  test('the damage is not redirected when the chosen permanent has left the battlefield (CR 614.9)', () => {
    const g = withRedirect(game(), 'bears');
    // Two damage kill the Bears; the redirection does not apply to damage to the Bears themselves, so it is dealt to them.
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['bears'] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.damage('big', 0);
  });

  test('damage to the chosen permanent itself is just dealt to it', () => {
    const g = withRedirect(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['big'] });
    g.passAll();
    g.expect.damage('big', 3);
  });

  test('two Sacrifices: the damaged player orders them (CR 616.1) and the damage is dealt once, to one of the chosen permanents (CR 614.5)', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(`${GIDEON}[0]`, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('big');
    g.act(0).pass();
    g.act(1).cast(`${GIDEON}[0]`, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('walker');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'replacement') {
      throw new Error('expected the question of the order of the two redirections');
    }
    expect(d.seat).toBe(1);
    expect(d.replacement?.choices.map((c) => c.kind)).toEqual(['redirect', 'redirect']);
    // Applying the redirection to the walker first leaves damage to the walker for the other one, which then deals it to the 5/5.
    g.act(1).chooseOption(d.options[0] ?? '');
    g.passAll();
    g.expect.life(1, 40);
    const dealtToBig = g.object('big').damage;
    const dealtToWalker = 4 - (g.object('walker').counters.loyalty ?? 0);
    expect(dealtToBig + dealtToWalker).toBe(3);
    expect(dealtToBig === 3 || dealtToWalker === 3).toBe(true);
    g.expect.invariants();
  });

  test('with no creature or planeswalker to choose, nothing happens', () => {
    const g = scenario()
      .define(sacrifice)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains')
      .hand(GIDEON)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(`${GIDEON}[0]`, { pay: true });
    g.passAll();
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'redirectDamage')).toEqual([]);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
  });
});

describe('Take the Bait (CR 101.2, 601.3, 615.1, 701.15, 701.26, 500.8, 506.4)', () => {
  const bait = real(BAIT);
  /** Seat 0 attacks with two Bears; seat 1 has the card, a planeswalker and six lands; seat 2 (and seat 3) are the other opponents. */
  const game = (seats: 3 | 4 = 3): ScenarioGame => {
    const b = scenario({ seats })
      .define(bait)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .battlefield(BEARS, { label: 'b2' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains', 'Plains', 'Mountain', 'Mountain')
      .battlefield(WALKER, { label: 'walker' })
      .hand(BAIT)
      .seat(2)
      .library(...LIBRARY);
    return (seats === 4 ? b.seat(3).library(...LIBRARY) : b)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const noBlocks = (g: ScenarioGame) => {
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
  };

  test('it can be cast during combat on an opponent’s turn, in any step of it, and not before combat or on your own turn', () => {
    const g = game();
    g.act(0).pass();
    g.expect.illegal(1, { cast: BAIT });
    g.advanceTo('beginningOfCombat');
    g.act(0).pass();
    g.expect.legal(1, { cast: BAIT });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'b1', target: { player: 1 } }]);
    g.act(0).pass();
    g.expect.legal(1, { cast: BAIT });
  });

  test('it cannot be cast on its controller’s own turn', () => {
    const g = scenario()
      .define(bait)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Plains', 'Plains', 'Mountain', 'Mountain')
      .hand(BAIT)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: true });
    g.expect.illegal(0, { cast: BAIT });
  });

  test('the combat damage to you and your planeswalker is prevented, the attackers untap and are goaded, and a combat phase is added', () => {
    const g = game();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'b1', target: { player: 1 } },
      { attacker: 'b2', target: 'walker' },
    ]);
    g.passAll();
    noBlocks(g);
    g.act(0).pass();
    g.act(1).cast(BAIT, { pay: true });
    g.passAll();
    g.expect.tapped('b1', false);
    g.expect.tapped('b2', false);
    // Combat damage: neither the player nor the planeswalker is dealt any.
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.counters('walker', { loyalty: 4 });
    // Both creatures are still in combat (CR 506.4): untapping and goading do not remove them.
    expect(g.state.combat?.attackers.length).toBe(2);
    // The added combat phase: the creatures are goaded by seat 1 and must attack, and not seat 1 (CR 701.15b).
    for (let i = 0; i < 20; i += 1) {
      if (g.state.pending?.kind === 'declareAttackers') break;
      g.pass();
    }
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers') throw new Error('expected the added combat phase');
    expect([...d.mustAttack].sort()).toEqual([g.id('b1'), g.id('b2')].sort());
    for (const c of d.candidates) {
      expect(c.targets.some((t) => t.kind === 'player' && t.seat === 1)).toBe(false);
    }
  });

  test('the creatures of every attacker are untapped and goaded, at four seats', () => {
    const g = game(4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'b1', target: { player: 1 } },
      { attacker: 'b2', target: { player: 1 } },
    ]);
    g.passAll();
    noBlocks(g);
    g.act(0).pass();
    g.act(1).cast(BAIT, { pay: true });
    g.passAll();
    g.expect.tapped('b1', false);
    g.expect.tapped('b2', false);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.invariants();
  });
});
