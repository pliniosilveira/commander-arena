// Counterspells and prohibitions of the top-500 list (Pyroblast, Force of Will, Force of Negation, Pact of Negation, Mana Drain, Grand Abolisher, Hexing Squelcher): the REAL Oracle text
// from the golden corpus is imported through the grammar only and run through `applyAction` with the scenario DSL. Pins: CR 701.6a (counter), 608.2b and 608.2c (a spell whose target is no
// longer legal, an instruction with a condition), 118.9 and 601.2b (alternative costs), 118.3 and 601.2h (costs paid as the spell is cast), 614.1a ("instead"), 603.7 and 603.7c (delayed
// triggered abilities), 118.12a ("unless pays"), 104.3a (losing the game), 202.3 (mana value), 101.2 and 602.5 ("can't"), 605.1a (mana abilities), 702.21a (ward) and 613.1f (granted abilities).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
};

const FILLER = Array.from({ length: 20 }, () => 'Plains');

const PYROBLAST = real('Pyroblast');
const FORCE_OF_WILL = real('Force of Will');
const FORCE_OF_NEGATION = real('Force of Negation');
const PACT = real('Pact of Negation');
const MANA_DRAIN = real('Mana Drain');
const ABOLISHER = real('Grand Abolisher');
const SQUELCHER = real('Hexing Squelcher');

const BLUE_BEAR = parsed('SYNTHETIC C5 Blue Bear', 'Creature — Bear', '', {
  manaCost: '{U}',
  colors: ['U'],
  power: '1',
  toughness: '1',
});
const BLUE_SORCERY = parsed('SYNTHETIC C5 Blue Sorcery', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{U}',
  colors: ['U'],
});
const RED_SORCERY = parsed('SYNTHETIC C5 Red Sorcery', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{R}',
  colors: ['R'],
});
const BLUE_BEAR_FOUR = parsed('SYNTHETIC C5 Blue Four', 'Creature — Bear', '', {
  manaCost: '{3}{U}',
  colors: ['U'],
  power: '2',
  toughness: '2',
});
const RED_BEAR = parsed('SYNTHETIC C5 Red Bear', 'Creature — Bear', '', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const ARTIFACT_MANA = parsed('SYNTHETIC C5 Mana Rock', 'Artifact', '{T}: Add {C}.', {
  manaCost: '{1}',
});
const COUNTER = parsed('SYNTHETIC C5 Counterspell', 'Instant', 'Counter target spell.', {
  manaCost: '{U}{U}',
  colors: ['U'],
});
const ZAP = parsed('SYNTHETIC C5 Zap', 'Instant', '~ deals 1 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});

describe('Pyroblast: counter target spell if it is blue, destroy target permanent if it is blue', () => {
  const stack = (spell: CardDefinition) =>
    scenario()
      .define(PYROBLAST)
      .define(spell)
      .seat(0)
      .hand(spell.name)
      .battlefield('Island')
      .library(...FILLER)
      .seat(1)
      .hand(PYROBLAST.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('mode one counters a blue spell', () => {
    const g = stack(BLUE_SORCERY);
    g.act(0).cast(BLUE_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(PYROBLAST.name, { modes: [0], targets: [BLUE_SORCERY.name], pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone(BLUE_SORCERY.name, 'graveyard');
  });

  test('mode one does nothing to a spell that is not blue (the target is legal, the condition fails)', () => {
    const g = scenario()
      .define(PYROBLAST)
      .define(RED_SORCERY)
      .seat(0)
      .hand(RED_SORCERY.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(PYROBLAST.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(RED_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(PYROBLAST.name, { modes: [0], targets: [RED_SORCERY.name], pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('mode two destroys a blue permanent', () => {
    const g = scenario()
      .define(PYROBLAST)
      .define(BLUE_BEAR)
      .seat(0)
      .battlefield(BLUE_BEAR.name)
      .library(...FILLER)
      .seat(1)
      .hand(PYROBLAST.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    g.act(1).cast(PYROBLAST.name, { modes: [1], targets: [BLUE_BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(BLUE_BEAR.name, 'graveyard');
  });

  test('mode two leaves a permanent that is not blue', () => {
    const g = scenario()
      .define(PYROBLAST)
      .define(RED_BEAR)
      .seat(0)
      .battlefield(RED_BEAR.name)
      .library(...FILLER)
      .seat(1)
      .hand(PYROBLAST.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    g.act(1).cast(PYROBLAST.name, { modes: [1], targets: [RED_BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(RED_BEAR.name, 'battlefield');
  });
});

describe('Force of Will: pay 1 life and exile a blue card from your hand rather than pay its mana cost', () => {
  const build = (hand: readonly string[]) =>
    scenario()
      .define(FORCE_OF_WILL)
      .define(BLUE_BEAR)
      .define(BLUE_SORCERY)
      .define(RED_SORCERY)
      .seat(0)
      .hand(RED_SORCERY.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(FORCE_OF_WILL.name, ...hand)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the cost is a payLife alternative that exiles a blue card of the hand', () => {
    expect(FORCE_OF_WILL.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'payLife',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        life: 1,
        exileFromHand: { colors: ['U'], zone: 'hand', card: true },
      },
    ]);
  });

  test('it counters the spell for no mana, at the price of 1 life and the blue card', () => {
    const g = build([BLUE_BEAR.name]);
    g.act(0).cast(RED_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.expect.legal(1, { cast: FORCE_OF_WILL.name, alternative: 'payLife' });
    const handle = g.act(1).cast(FORCE_OF_WILL.name, { alternative: 'payLife' });
    g.act(1).chooseCards(BLUE_BEAR.name);
    handle.targets([RED_SORCERY.name]).pay();
    g.expect.life(1, 39);
    g.expect.zone(BLUE_BEAR.name, 'exile', { seat: 1, count: 1 });
    g.passAll();
    g.expect.zone(RED_SORCERY.name, 'graveyard');
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('without a blue card in the hand the alternative cost is not offered', () => {
    const g = build([RED_SORCERY.name]);
    g.act(0).cast(RED_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.expect.illegal(1, { cast: FORCE_OF_WILL.name, alternative: 'payLife' });
  });
});

describe('Force of Negation: exile a blue card from your hand if it is not your turn', () => {
  const build = (active: 0 | 1) =>
    scenario()
      .define(FORCE_OF_NEGATION)
      .define(BLUE_BEAR)
      .define(BLUE_SORCERY)
      .define(BLUE_BEAR_FOUR)
      .seat(0)
      .hand(FORCE_OF_NEGATION.name, BLUE_BEAR.name, BLUE_SORCERY.name, BLUE_BEAR_FOUR.name)
      .battlefield('Island', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .hand(BLUE_SORCERY.name, BLUE_BEAR_FOUR.name)
      .battlefield('Island', { count: 6 })
      .library(...FILLER)
      .at('precombatMain', { active, turn: 1 })
      .build();

  test('the cost is a payMana alternative with no mana that exiles a blue card, while it is not your turn', () => {
    expect(FORCE_OF_NEGATION.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'payMana',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        exileFromHand: { colors: ['U'], zone: 'hand', card: true },
        condition: { kind: 'not', term: { kind: 'yourTurn' } },
      },
    ]);
  });

  test('on the turn of an opponent it counters a noncreature spell, which is exiled instead of going to the graveyard', () => {
    const g = build(1);
    g.act(1).cast(BLUE_SORCERY.name, { pay: true });
    g.act(1).pass();
    g.expect.legal(0, { cast: FORCE_OF_NEGATION.name, alternative: 'payMana' });
    const handle = g.act(0).cast(FORCE_OF_NEGATION.name, { alternative: 'payMana' });
    g.act(0).chooseCards(BLUE_BEAR.name);
    handle.targets([{ name: BLUE_SORCERY.name, seat: 1 }] as never).pay();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.zone(BLUE_SORCERY.name, 'exile', { seat: 1, count: 1 });
    g.expect.zone(BLUE_BEAR.name, 'exile', { seat: 0, count: 1 });
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('it cannot target a creature spell', () => {
    const g = build(1);
    g.act(1).cast(BLUE_BEAR_FOUR.name, { pay: true });
    g.act(1).pass();
    // A creature spell is no legal target (CR 115.1), so with only it on the stack the spell cannot be cast.
    g.expect.illegal(0, { cast: FORCE_OF_NEGATION.name, alternative: 'payMana' });
  });

  test('on your own turn the alternative cost is not offered', () => {
    const g = build(0);
    g.act(0).cast(BLUE_SORCERY.name, { pay: true });
    g.expect.illegal(0, { cast: FORCE_OF_NEGATION.name, alternative: 'payMana' });
  });
});

describe('Mana Drain: add {C} equal to the mana value of the countered spell at your next main phase', () => {
  test('the spell is countered and the next main phase of the caster gets {C}{C}{C}{C}', () => {
    const g = scenario()
      .define(MANA_DRAIN)
      .define(BLUE_BEAR_FOUR)
      .seat(0)
      .hand(BLUE_BEAR_FOUR.name)
      .battlefield('Island', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .hand(MANA_DRAIN.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BLUE_BEAR_FOUR.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(MANA_DRAIN.name, { targets: [BLUE_BEAR_FOUR.name], pay: true });
    g.passAll();
    g.expect.zone(BLUE_BEAR_FOUR.name, 'graveyard');
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    const pool = g.state.seats[1]?.manaPool.filter((m) => m.color === 'C').length ?? -1;
    expect(pool).toBe(4);
    g.expect.invariants();
  });
});

describe('Pact of Negation: pay {3}{U}{U} at your next upkeep or lose the game', () => {
  const build = () =>
    scenario()
      .define(PACT)
      .define(BLUE_SORCERY)
      .seat(0)
      .hand(BLUE_SORCERY.name)
      .battlefield('Island')
      .library(...FILLER)
      .seat(1)
      .hand(PACT.name)
      .battlefield('Island', { count: 5 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  const counter = (g: ReturnType<typeof build>) => {
    g.act(0).cast(BLUE_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(PACT.name, { targets: [BLUE_SORCERY.name], pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
  };

  test('paying the cost at the upkeep keeps the player in the game', () => {
    const g = build();
    counter(g);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.hasLost(1, false);
    g.expect.invariants();
  });

  test('not paying loses the game', () => {
    const g = build();
    counter(g);
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.hasLost(1, true);
    g.expect.gameOver({ win: 0 });
  });
});

describe("Grand Abolisher: during your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments", () => {
  const build = (active: 0 | 1) =>
    scenario()
      .define(ABOLISHER)
      .define(ARTIFACT_MANA)
      .define(ZAP)
      .define(RED_BEAR)
      .seat(0)
      .battlefield(ABOLISHER.name, ARTIFACT_MANA.name)
      .library(...FILLER)
      .seat(1)
      .hand(ZAP.name)
      .battlefield(ARTIFACT_MANA.name, RED_BEAR.name, 'Mountain')
      .library(...FILLER)
      .at('precombatMain', { active, turn: 1 })
      .build();

  test("on its controller's turn an opponent can't cast a spell", () => {
    const g = build(0);
    g.expect.illegal(1, { cast: ZAP.name });
  });

  test("on its controller's turn an opponent can't use the mana ability of an artifact, but a land is fine", () => {
    const g = build(0);
    g.act(0).pass();
    expect(() => g.act(1).tapForMana(ARTIFACT_MANA.name)).toThrow();
    g.act(1).tapForMana('Mountain');
  });

  test('on the opponent turn nothing is stopped, and the controller is never stopped', () => {
    const g = build(1);
    g.expect.legal(1, { cast: ZAP.name });
    g.act(1).tapForMana(ARTIFACT_MANA.name);
    const h = build(0);
    h.act(0).tapForMana(ARTIFACT_MANA.name);
  });
});

describe("Hexing Squelcher: spells you control can't be countered, other creatures you control have ward—pay 2 life", () => {
  const build = () =>
    scenario()
      .define(SQUELCHER)
      .define(RED_SORCERY)
      .define(COUNTER)
      .define(RED_BEAR)
      .define(ZAP)
      .seat(0)
      .hand(RED_SORCERY.name)
      .battlefield(SQUELCHER.name, RED_BEAR.name, 'Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name, ZAP.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('a spell its controller casts is not countered', () => {
    const g = build();
    g.act(0).cast(RED_SORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RED_SORCERY.name] });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('another creature of its controller has ward—pay 2 life: a spell aimed at it is countered unless its controller pays', () => {
    const declined = build();
    declined.act(0).pass();
    declined.act(1).cast(ZAP.name, { pay: true, targets: [RED_BEAR.name] });
    declined.passAll();
    declined.expect.pending('confirmOptional', 1);
    declined.act(1).decline();
    declined.passAll();
    declined.expect.zone(RED_BEAR.name, 'battlefield', { seat: 0 });
    declined.expect.life(1, 40);
    const paid = build();
    paid.act(0).pass();
    paid.act(1).cast(ZAP.name, { pay: true, targets: [RED_BEAR.name] });
    paid.passAll();
    paid.expect.pending('confirmOptional', 1);
    paid.act(1).accept();
    paid.passAll();
    paid.expect.life(1, 38);
    paid.expect.zone(RED_BEAR.name, 'graveyard', { seat: 0 });
  });

  test('the Squelcher itself is protected by its own ward line', () => {
    expect(SQUELCHER.faces[0]?.abilities.some((a) => a.kind === 'keyword')).toBe(true);
  });
});
