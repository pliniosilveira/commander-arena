// Illusionary Mask (issue 248, Enchantress Rubinia). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar with no override and is played at a table of
// three seats, with SYNTHETIC creatures. Pins: CR 608.2g, 107.3a, 708.4 (the creature the mana spent on {X} could pay for, cast face down), 614.1 (turned face up instead of dealing
// or being dealt damage, or becoming tapped), 708.8 (no enters trigger).
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function build(card: Parameters<typeof fromGoldenCard>[0]): CardDefinition {
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, card.name).toEqual([]);
  return imported.definition;
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return build(card);
}

const MASK = real('Illusionary Mask');
const BASE = GOLDEN.find((c) => c.name === 'Illusionary Mask') as (typeof GOLDEN)[number];

/** A SYNTHETIC creature card. */
function creature(name: string, manaCost: string, power: number, toughness: number, text = '') {
  return build({
    ...BASE,
    name,
    faces: [
      {
        name,
        manaCost,
        typeLine: 'Creature — Beast',
        oracleText: text,
        power: String(power),
        toughness: String(toughness),
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
  });
}

const BLUE = creature('SYNTHETIC Blue Beast', '{1}{U}', 5, 4);
const GREEN = creature('SYNTHETIC Green Beast', '{G}{G}', 4, 4);
const BIG = creature('SYNTHETIC Big Beast', '{2}{U}', 6, 6);
const SEER = creature(
  'SYNTHETIC Seer Beast',
  '{2}',
  1,
  1,
  'When SYNTHETIC Seer Beast enters, draw a card.',
);
/** A SYNTHETIC noncreature card. */
function spell(name: string, typeLine: 'Instant' | 'Sorcery', text: string) {
  return build({
    ...BASE,
    name,
    faces: [
      {
        name,
        manaCost: '{1}',
        typeLine,
        oracleText: text,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
  });
}

const FIGHT = spell(
  'SYNTHETIC Brawl',
  'Sorcery',
  "Target creature you control fights target creature you don't control.",
);
const TAPPER = spell('SYNTHETIC Freeze', 'Instant', 'Tap target creature.');
const BITE = spell(
  'SYNTHETIC Bite',
  'Sorcery',
  'Target creature you control deals damage equal to its power to target player.',
);
const SMASH = spell('SYNTHETIC Smash', 'Instant', 'Destroy target artifact.');
const WALL = creature('SYNTHETIC Wall Beast', '{3}', 0, 5);
const ARC = spell(
  'SYNTHETIC Arc',
  'Instant',
  'SYNTHETIC Arc deals 3 damage divided as you choose among one, two, or three targets.',
);
const ALL = [WALL, ARC, MASK, BLUE, GREEN, BIG, SEER, FIGHT, TAPPER, BITE, SMASH];

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of ALL) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library('Plains', 'Plains', 'Plains');
  return s;
};

const nameOfDefinition = (g: Game, id: ObjectId) => {
  const card = g.state.objects[id]?.card;
  return card === null || card === undefined
    ? undefined
    : g.state.definitions[g.state.cards[card]?.definition ?? -1]?.name;
};

const permanentOf = (g: Game, name: string) =>
  g.state.battlefield.find((id) => nameOfDefinition(g, id) === name) as ObjectId;

/** The names of the cards the question of the cast offers. */
const offered = (g: Game) => {
  const d = g.state.pending;
  return d?.kind === 'chooseCards' ? d.legal.map((id) => nameOfDefinition(g, id)) : [];
};

const activate = (g: Game, x: number) => {
  g.act(0).activate(MASK.name, { x, pay: true });
  g.passAll();
};

test('the cards are valid', () => {
  for (const card of ALL) expect(validateCard(card)).toEqual([]);
});

describe('casting with Illusionary Mask', () => {
  const game = (lands: string[], hand: CardDefinition[]) =>
    base()
      .seat(0)
      .hand(...hand.map((c) => c.name))
      .battlefield(MASK.name, ...lands)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('offers only the creature cards the mana spent on X could pay for, by amount and by color', () => {
    const g = game(['Island', 'Island'], [BLUE, GREEN, BIG, SEER]);
    activate(g, 2);
    expect(offered(g).sort()).toEqual([BLUE.name, SEER.name].sort());
  });

  test('casts the chosen card face down as a 2/2 spell for no more mana, and its enters trigger does not happen', () => {
    const g = game(['Island', 'Island'], [SEER]);
    activate(g, 2);
    g.act(0).chooseCards(SEER.name);
    const onStack = g.state.stack.at(-1) as ObjectId;
    expect(g.state.objects[onStack]?.faceDown?.by).toBe('mask');
    g.passAll();
    const id = permanentOf(g, SEER.name);
    expect(g.state.objects[id]?.faceDown?.by).toBe('mask');
    g.expect.pt(id, 2, 2);
    expect(g.state.stack).toEqual([]);
    expect(g.state.seats[0]?.hand).toEqual([]);
  });

  test('keeps the card hidden from the other seats while it is a spell and a permanent (CR 708.4, 708.5)', () => {
    const g = game(['Island', 'Island'], [SEER]);
    activate(g, 2);
    g.act(0).chooseCards(SEER.name);
    for (const seat of [1, 2] as const) {
      expect(JSON.stringify(getView(g.state, seat))).not.toContain('Seer');
    }
    g.passAll();
    expect(permanentOf(g, SEER.name)).toBeDefined();
    for (const seat of [1, 2] as const) {
      expect(JSON.stringify(getView(g.state, seat))).not.toContain('Seer');
    }
  });

  test('may be declined, and with nothing payable nothing is asked', () => {
    const g = game(['Island', 'Island'], [BLUE]);
    activate(g, 2);
    g.act(0).chooseCards();
    expect(g.state.stack).toEqual([]);
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    const none = game(['Island', 'Island'], [GREEN, BIG]);
    activate(none, 2);
    expect(none.state.pending?.kind).not.toBe('chooseCards');
  });

  test('can be activated only as a sorcery', () => {
    const g = base()
      .seat(0)
      .battlefield(MASK.name, 'Island')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    expect(() => g.act(0).activate(MASK.name, { x: 0 })).toThrow();
  });
});

describe('turned face up instead', () => {
  const board = () =>
    base()
      .seat(0)
      .hand(FIGHT.name, BITE.name)
      .battlefield(BLUE.name, { faceDown: 'mask' })
      .battlefield(MASK.name)
      .battlefield('Island', 'Island')
      .seat(1)
      .hand('Lightning Bolt', TAPPER.name, SMASH.name, ARC.name)
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .battlefield(SEER.name, WALL.name);

  const faceUp = (g: Game, id: ObjectId) => {
    expect(g.state.objects[id]?.faceDown).toBeUndefined();
    g.expect.pt(id, 5, 4);
  };

  test('as it attacks (it becomes tapped), and it deals the damage of the card', () => {
    const g = board().at('precombatMain', { active: 0, turn: 5 }).build();
    const id = permanentOf(g, BLUE.name);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(id, { player: 1 });
    expect(g.state.objects[id]?.faceDown).toBeUndefined();
    g.expect.pt(id, 5, 4);
    g.advanceTo('postcombatMain');
    expect(g.state.seats[1]?.life).toBe(35);
  });

  test('before it is dealt damage, so the damage is marked on the card as it is', () => {
    const g = board().at('precombatMain', { active: 1, turn: 6 }).build();
    const id = permanentOf(g, BLUE.name);
    g.act(1).cast('Lightning Bolt', { targets: [id], pay: true });
    g.passAll();
    expect(g.state.objects[id]?.faceDown).toBeUndefined();
    expect(g.state.objects[id]?.damage).toBe(3);
    expect(g.state.battlefield).toContain(id);
  });

  test('before damage divided among targets is dealt to it', () => {
    const g = board().at('precombatMain', { active: 1, turn: 6 }).build();
    const id = permanentOf(g, BLUE.name);
    g.act(1).cast(ARC.name, { targets: [id], divide: [3], pay: true });
    g.passAll();
    faceUp(g, id);
    expect(g.state.objects[id]?.damage).toBe(3);
  });

  test('before it fights a creature, its own power deciding what dies', () => {
    const g = board().at('precombatMain', { active: 0, turn: 5 }).build();
    const id = permanentOf(g, BLUE.name);
    const wall = permanentOf(g, WALL.name);
    g.act(0).cast(FIGHT.name, { targets: [id, wall], pay: true });
    g.passAll();
    faceUp(g, id);
    expect(g.state.battlefield).not.toContain(wall);
  });

  test('as an effect taps it', () => {
    const g = board().at('precombatMain', { active: 1, turn: 6 }).build();
    const id = permanentOf(g, BLUE.name);
    g.act(1).cast(TAPPER.name, { targets: [id], pay: true });
    g.passAll();
    faceUp(g, id);
    expect(g.state.objects[id]?.tapped).toBe(true);
  });

  test('before it fights, so it deals its own power', () => {
    const g = board().at('precombatMain', { active: 0, turn: 5 }).build();
    const id = permanentOf(g, BLUE.name);
    const other = permanentOf(g, SEER.name);
    g.act(0).cast(FIGHT.name, { targets: [id, other], pay: true });
    g.passAll();
    faceUp(g, id);
    expect(g.state.battlefield).not.toContain(other);
    expect(g.state.objects[id]?.damage).toBe(1);
  });

  test('before it deals noncombat damage equal to its power', () => {
    const g = board().at('precombatMain', { active: 0, turn: 5 }).build();
    const id = permanentOf(g, BLUE.name);
    g.act(0).cast(BITE.name, { targets: [id, { player: 2 }], pay: true });
    g.passAll();
    faceUp(g, id);
    expect(g.state.seats[2]?.life).toBe(35);
  });

  test('as it blocks, before combat damage, and it stays so without the Mask', () => {
    const g = base()
      .seat(0)
      .battlefield(BLUE.name, { faceDown: 'mask' })
      .seat(2)
      .battlefield(GREEN.name)
      .at('precombatMain', { active: 2, turn: 7 })
      .build();
    const id = permanentOf(g, BLUE.name);
    const attacker = permanentOf(g, GREEN.name);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(2).attack(attacker, { player: 0 });
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: id, attacker }]);
    g.advanceTo('postcombatMain');
    expect(g.state.battlefield).not.toContain(attacker);
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('the replacement works when the Mask has left the battlefield', () => {
    const g = board().at('precombatMain', { active: 1, turn: 6 }).build();
    const id = permanentOf(g, BLUE.name);
    g.act(1).cast(SMASH.name, { targets: [permanentOf(g, MASK.name)], pay: true });
    g.passAll();
    g.act(1).cast(TAPPER.name, { targets: [id], pay: true });
    g.passAll();
    faceUp(g, id);
  });
});
