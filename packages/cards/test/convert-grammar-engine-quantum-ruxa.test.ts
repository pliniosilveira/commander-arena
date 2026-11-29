// Quantum Quandrix deck (Ruxa, Patient Professor): the REAL Oracle text goes through the grammar with no override, is defined in an engine scenario and played through applyAction.
// "Whenever ~ enters or attacks, return target creature card with no abilities from your graveyard to your hand." / "Creatures you control with no abilities get +1/+1." /
// "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked."
// Pins: CR 113.12 (a creature with no abilities; an effect that gives an ability takes it out of the group, one that only states a quality does not), CR 613.1f, 613.8 (read after layer 6),
// CR 603.2 (an enters or attacks trigger), CR 510.1b and 510.1c (who gets a creature's combat damage), the rulings of 2021-04-16: no rules text at all, cycling and other abilities that work
// only in another zone count, the choice is per creature and never a split. The creature cards are SYNTHETIC, parsed from text.
import { readFileSync } from 'node:fs';
import {
  type Action,
  type CardDefinition,
  type GameState,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const creature = (name: string, power: string, toughness: string, text = '') =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', text, { manaCost: '{1}', power, toughness });
const RUXA = real('Ruxa, Patient Professor'); // 4/4
const VANILLA = creature('Vanilla Bear', '2', '2');
const VANILLA_TWO = creature('Second Vanilla Bear', '3', '3');
const OPPONENT_BEAR = creature('Opposing Bear', '2', '2');
const FLYER = creature('Flying Bear', '2', '2', 'Flying');
const CYCLER = creature('Cycling Bear', '2', '2', 'Cycling {2}');
const FILLER = Array.from({ length: 10 }, () => 'Forest');

/** Settles the stack, choosing `target` for a pending target decision. */
function settle(
  g: {
    state: GameState;
    passAll(): unknown;
    legalActions(seat: 0 | 1 | 2): readonly Action[];
    choose(seat: 0 | 1 | 2, action: Action): unknown;
    act(seat: 0 | 1 | 2): { chooseTargets(...names: string[]): unknown };
  },
  target?: string,
) {
  for (let i = 0; i < 20; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'targets' && target !== undefined) {
      g.act(d.seat as 0 | 1 | 2).chooseTargets(target);
    } else if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as 0 | 1 | 2, g.legalActions(d.seat as 0 | 1 | 2)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

describe('Ruxa, Patient Professor: the grammar reads all three lines', () => {
  test('the card is supported and its abilities are the ones of the text', () => {
    const abilities = RUXA.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['triggered', 'triggered', 'static', 'static']);
    const statics = abilities.flatMap((a) => (a.kind === 'static' ? [a.static] : []));
    expect(statics.map((s) => s.kind)).toEqual(['modifyPt', 'restriction']);
    for (const s of statics) {
      expect(s).toMatchObject({
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', noAbilities: true },
        },
      });
    }
    expect(statics[1]).toMatchObject({ restriction: 'mayAssignDamageAsUnblocked' });
  });

  test('the trigger names a creature card with no abilities in your graveyard', () => {
    const triggers = (RUXA.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a] : [],
    );
    expect(triggers.map((t) => t.trigger.kind)).toEqual(['entersBattlefield', 'attacks']);
    for (const t of triggers) {
      expect(t.targets?.[0]?.what).toMatchObject({
        kind: 'object',
        filter: { zone: 'graveyard', types: ['creature'], noAbilities: true, controller: 'you' },
      });
    }
  });
});

describe('Ruxa, Patient Professor: when it enters or attacks', () => {
  const game = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats });
    for (const c of [RUXA, VANILLA, VANILLA_TWO, FLYER, CYCLER]) b = b.define(c);
    return b
      .seat(0)
      .hand(RUXA.name)
      .battlefield('Forest', { count: 4 })
      .graveyard(VANILLA.name, FLYER.name, CYCLER.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('entering returns a vanilla creature card, and no creature card with an ability is a target (CR 113.12)', () => {
    const g = game();
    g.act(0).cast(RUXA.name, { pay: true });
    g.passAll();
    // The vanilla card is the only legal target: the flyer and the card with cycling (an ability that works only from the hand, ruling 2021-04-16) are not, so none is asked for.
    settle(g, VANILLA.name);
    g.expect.zone(VANILLA.name, 'hand', { seat: 0 });
    g.expect.zone(FLYER.name, 'graveyard', { seat: 0 });
    g.expect.zone(CYCLER.name, 'graveyard', { seat: 0 });
  });

  test('a graveyard with only creature cards that have abilities gives the trigger no target', () => {
    let b = scenario();
    for (const c of [RUXA, FLYER, CYCLER]) b = b.define(c);
    const g = b
      .seat(0)
      .hand(RUXA.name)
      .battlefield('Forest', { count: 4 })
      .graveyard(FLYER.name, CYCLER.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(RUXA.name, { pay: true });
    g.passAll();
    settle(g);
    g.expect.zone(FLYER.name, 'graveyard', { seat: 0 });
    g.expect.zone(CYCLER.name, 'graveyard', { seat: 0 });
    g.expect.zone(RUXA.name, 'battlefield', { seat: 0 });
  });

  test('attacking triggers it too', () => {
    const g = scenario();
    let b = g;
    for (const c of [RUXA, VANILLA, VANILLA_TWO, FLYER, CYCLER]) b = b.define(c);
    const game2 = b
      .seat(0)
      .battlefield(RUXA.name)
      .graveyard(VANILLA_TWO.name, FLYER.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    game2.advanceTo('declareAttackers');
    game2.act(0).attack(RUXA.name);
    settle(game2, VANILLA_TWO.name);
    game2.expect.zone(VANILLA_TWO.name, 'hand', { seat: 0 });
    game2.expect.zone(FLYER.name, 'graveyard', { seat: 0 });
  });
});

describe('Ruxa, Patient Professor: "Creatures you control with no abilities get +1/+1."', () => {
  const board = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats });
    for (const c of [RUXA, VANILLA, FLYER, CYCLER, OPPONENT_BEAR]) b = b.define(c);
    return b
      .seat(0)
      .battlefield(RUXA.name, VANILLA.name, FLYER.name, CYCLER.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(OPPONENT_BEAR.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('a vanilla creature you control gets it; Ruxa herself, a flyer and a creature with cycling do not', () => {
    const g = board();
    g.expect.pt(VANILLA.name, 3, 3);
    g.expect.pt(RUXA.name, 4, 4);
    g.expect.pt(FLYER.name, 2, 2);
    g.expect.pt(CYCLER.name, 2, 2);
  });

  test('a creature another player controls does not (at a table of two or three)', () => {
    for (const seats of [2, 3] as const) {
      const g = board(seats);
      g.expect.pt(OPPONENT_BEAR.name, 2, 2);
    }
  });
});

describe('Ruxa, Patient Professor: "you may have that creature assign its combat damage as though it weren\'t blocked."', () => {
  const board = (seats: 2 | 3) => {
    let b = scenario({ seats });
    for (const c of [RUXA, VANILLA, VANILLA_TWO, FLYER]) b = b.define(c);
    return b
      .seat(0)
      .battlefield(RUXA.name, VANILLA_TWO.name, FLYER.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .battlefield(VANILLA.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('a blocked creature with no abilities asks, and all of its damage may go to the player it attacks (3 seats)', () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(VANILLA_TWO.name, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: VANILLA.name, attacker: VANILLA_TWO.name }]);
    g.passAll();
    g.expect.pending('assignDamage', 0);
    // 3/3 with Ruxa's +1/+1: 4 damage.
    g.act(0).assignDamage([{ from: VANILLA_TWO.name, to: { player: 2 }, amount: 4 }]);
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.zone(VANILLA.name, 'battlefield', { seat: 2 });
  });

  test('the blocker may instead take it, and a split is refused (the ruling of 2021-04-16)', () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(VANILLA_TWO.name, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: VANILLA.name, attacker: VANILLA_TWO.name }]);
    g.passAll();
    g.expect.illegal(0, {
      assignDamage: [
        { from: VANILLA_TWO.name, to: VANILLA.name, amount: 2 },
        { from: VANILLA_TWO.name, to: { player: 2 }, amount: 2 },
      ],
    });
    g.act(0).assignDamage([{ from: VANILLA_TWO.name, to: VANILLA.name, amount: 4 }]);
    g.expect.life(2, 40);
    g.expect.zone(VANILLA.name, 'graveyard', { seat: 2 });
  });
});

describe('"with no abilities" in the grammar: what it may be given (CR 113.12, 613.8)', () => {
  const support = (text: string, typeLine = 'Enchantment') =>
    parseOnly(
      syntheticCard({ name: 'SYNTHETIC Group', typeLine, oracleText: text, manaCost: '{1}' }),
    ).support;

  test('a "+N/+N" and a combat rule are read', () => {
    expect(support('Creatures you control with no abilities get +2/+2.').status).toBe('supported');
    expect(
      support(
        "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked.",
      ).status,
    ).toBe('supported');
  });

  test('an ability or a keyword given to the group is not: it would take its creatures out of it', () => {
    expect(support('Creatures you control with no abilities have flying.').status).toBe(
      'unsupported',
    );
    expect(
      support('Creatures you control with no abilities get +1/+1 and have flying.').status,
    ).toBe('unsupported');
  });

  test('a graveyard card with no abilities is a target of a spell', () => {
    expect(
      support(
        'Return target creature card with no abilities from your graveyard to your hand.',
        'Sorcery',
      ).status,
    ).toBe('supported');
  });
});
