// The Eldrazi Incursion deck (issue 115), group E1: statics, choices and keyword grants. REAL cards of the golden corpus read through the grammar only (no override),
// defined in an engine scenario and played through applyAction on three and four seats: Eldritch Immunity ("Target creature you control gains protection from each color until
// end of turn", with overload, CR 702.16a, 105.1, 702.96a) and Endbringer ("{C}, {T}: Target creature can't attack or block this turn", CR 508.1a, 509.1a, 611.2a).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const IMMUNITY = real('Eldritch Immunity');
const ENDBRINGER = real('Endbringer');
const AZLASK = real('Azlask, the Swelling Scourge');
const MOROPHON = real('Morophon, the Boundless');
const TWINS = real('Twins of Discord');
/** SYNTHETIC colorless creatures: an Eldrazi Drone and an Eldrazi Scion (no colored mana symbol, CR 202.2). */
const DRONE = parsed('SYNTHETIC Eldrazi Drone', 'Creature — Eldrazi Drone', '', {
  manaCost: '{2}',
  power: '1',
  toughness: '1',
});
const SCION = parsed('SYNTHETIC Eldrazi Scion', 'Creature — Eldrazi Scion', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

describe('the cards read', () => {
  test.each([IMMUNITY, ENDBRINGER, AZLASK, MOROPHON, TWINS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Eldritch Immunity: protection from the five colors for one target creature you control, and overload', () => {
    const face = IMMUNITY.card.definition.faces[0];
    expect(face?.spell?.effect).toEqual({
      kind: 'grantKeyword',
      objects: { kind: 'target', id: 't1' },
      keyword: { kind: 'protection', from: 'color', colors: ['W', 'U', 'B', 'R', 'G'] },
      duration: 'untilEndOfTurn',
    });
    expect(face?.alternativeCosts).toEqual([
      { kind: 'overload', cost: [{ kind: 'mana', symbols: ['4', 'C'] }] },
    ]);
  });

  test('Morophon, the Boundless: one mana of each color off the spells of the chosen type, colored mana only', () => {
    const statics = MOROPHON.card.definition.faces[0]?.abilities.filter((a) => a.kind === 'static');
    expect(statics?.[0]).toEqual({
      kind: 'static',
      static: {
        kind: 'colorCostReduction',
        spells: { controller: 'you', chosenType: true },
        colors: ['W', 'U', 'B', 'R', 'G'],
      },
    });
  });

  test('Twins of Discord: a choice of two group restrictions by mana value parity, and a grant of bloodthirst 2', () => {
    const [trigger, grant] = TWINS.card.definition.faces[0]?.abilities ?? [];
    const parity = (manaValueParity: 'odd' | 'even') => ({
      label: manaValueParity,
      effect: {
        kind: 'restrictGroup',
        creatures: { types: ['creature'], manaValueParity },
        restriction: 'cantBlock',
        duration: 'untilEndOfTurn',
      },
    });
    expect(trigger).toEqual({
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you', atLeast: 1 },
      effect: { kind: 'chooseOne', options: [parity('odd'), parity('even')] },
    });
    expect(grant).toEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], colorless: true, controller: 'you' },
          other: true,
        },
        keyword: { kind: 'bloodthirst', count: 2 },
      },
    });
  });

  test('Endbringer: the two restrictions of one target for the turn, paid with {C} and {T}', () => {
    const restrict = ENDBRINGER.card.definition.faces[0]?.abilities[2];
    expect(restrict).toEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['C'] }, { kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'restrict',
            objects: { kind: 'target', id: 't1' },
            restriction: 'cantAttack',
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'restrict',
            objects: { kind: 'target', id: 't1' },
            restriction: 'cantBlock',
            duration: 'untilEndOfTurn',
          },
        ],
      },
    });
  });
});

describe('Endbringer (CR 508.1a, 509.1a, 611.2a, 502.3)', () => {
  const NAME = ENDBRINGER.golden.name;
  /** The ability "{C}, {T}: Target creature can't attack or block this turn." among its abilities. */
  const RESTRICT = 2;
  const table = (active: 0 | 1) =>
    scenario({ seats: 4 })
      .define(ENDBRINGER.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, 'Sol Ring', 'Raging Goblin')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILLER)
      .battlefield('Giant Spider')
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 3 })
      .build();
  /** On the turn of seat 1, the other players pass in turn order until seat 0 has priority (CR 117.3d). */
  const toSeatZero = (g: ReturnType<typeof table>) => {
    for (const seat of [1, 2, 3] as const) g.act(seat).pass();
  };

  test("on an opponent's turn the creature it names can't attack; it untaps in the next player's untap step", () => {
    const g = table(1);
    toSeatZero(g);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.tapped(NAME, true);
    g.advanceTo('declareAttackers', { attack: false });
    // Its only creature can't attack, so the engine asks for no attackers at all.
    g.expect.canAttack(BEARS, false);
    // Its own static ability untaps it in the untap step of seat 2.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.expect.tapped(NAME, false);
  });

  test('without it, the same creature may attack (the control)', () => {
    const g = table(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(BEARS, true);
  });

  test("on its controller's turn the creature it names can't block", () => {
    const g = table(0);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Raging Goblin', { player: 1 });
    g.advanceTo('combatDamage', { block: false });
    g.expect.combat({ unblocked: ['Raging Goblin'] });
  });

  test('without it, the same creature may block (the control)', () => {
    const g = table(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Raging Goblin', { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: 'Raging Goblin' }]);
    g.expect.combat({ blocked: ['Raging Goblin'] });
  });

  test('the ruling: activated after the creature was declared an attacker, it stays attacking', () => {
    const g = table(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS, { player: 0 });
    toSeatZero(g);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.combat({ attackers: [BEARS] });
  });
});

describe('Eldritch Immunity (CR 702.16a, 105.1, 702.96a)', () => {
  const NAME = IMMUNITY.golden.name;
  const table = () =>
    scenario({ seats: 4 })
      .define(IMMUNITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(BEARS, 'Serra Angel', 'Sol Ring', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain', BEARS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the target gains protection from each color: a red spell of an opponent can no longer target it', () => {
    const g = table();
    g.act(0).cast(NAME, { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance'] });
    g.act(0).pass();
    g.act(1).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('the Bolt asks for its target');
    const legal = JSON.stringify(pending.specs[0]?.legal);
    const id = (name: string, seat: 0 | 1) => g.find({ name, seat, zone: 'battlefield' })[0]?.id;
    expect(legal).not.toContain(`"${id(BEARS, 0)}"`);
    // The Angel and the opponent's own Bears were not the target: they can still be aimed at.
    expect(legal).toContain(`"${id('Serra Angel', 0)}"`);
    expect(legal).toContain(`"${id(BEARS, 1)}"`);
  });

  test('overloaded: each creature you control gains it, and no creature of an opponent', () => {
    const g = table();
    g.act(0).cast(NAME, { alternative: 'overload', pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance', 'protection'] });
    g.expect.derived({ name: BEARS, seat: 1 }, { keywords: [] });
  });
});

describe('Azlask, the Swelling Scourge (CR 122.1, 107.3c, 611.2c, 702.86a)', () => {
  const NAME = AZLASK.golden.name;
  const FIVE = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] as const;
  const table = () =>
    scenario({ seats: 4 })
      .define(AZLASK.card.definition)
      .define(DRONE)
      .define(SCION)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, BOLT)
      .battlefield(NAME, DRONE.name, SCION.name, BEARS, ...FIVE, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .battlefield('Giant Spider')
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const experience = (g: ReturnType<typeof table>) => g.state.seats[0]?.experience ?? 0;

  test('another colorless creature you control dies: an experience counter; a green one: none', () => {
    const g = table();
    g.act(0).cast(`${BOLT}[0]`, { targets: [BEARS], pay: true });
    g.passAll();
    expect(experience(g)).toBe(0);
    g.act(0).cast(`${BOLT}[0]`, { targets: [DRONE.name], pay: true });
    g.passAll();
    g.passAll();
    expect(experience(g)).toBe(1);
  });

  test('+X/+X for X experience counters, and the Scions gain indestructible and annihilator 1; X is read as it resolves', () => {
    const g = table();
    g.act(0).cast(`${BOLT}[0]`, { targets: [DRONE.name], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.pt(NAME, 3, 3);
    g.expect.pt(BEARS, 3, 3);
    g.expect.pt(SCION.name, 2, 2);
    g.expect.derived(SCION.name, { keywords: ['indestructible', 'annihilator'] });
    g.expect.derived(BEARS, { keywords: [] });
    // The ruling: X was fixed as the ability resolved, so a later experience counter (Azlask itself dies) changes nothing (CR 611.2c).
    g.act(0).cast(`${BOLT}[0]`, { targets: [NAME], pay: true });
    g.passAll();
    g.passAll();
    expect(experience(g)).toBe(2);
    g.expect.pt(SCION.name, 2, 2);
    g.expect.pt(BEARS, 3, 3);
  });

  test('the Scion attacks with annihilator 1: the defending player sacrifices a permanent', () => {
    const g = table();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SCION.name, { player: 1 });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
  });
});

describe('Morophon, the Boundless (CR 614.12a, 601.2f, 118.7)', () => {
  const NAME = MOROPHON.golden.name;
  const onBattlefield = (lands: readonly string[], hand: readonly string[]) =>
    scenario({ seats: 4 })
      .define(MOROPHON.card.definition)
      .define(IMMUNITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(...hand)
      .battlefield(NAME, { chosen: { creatureType: 'Bear' } })
      .battlefield(...lands)
      .seat(1)
      .library(...FILLER)
      .hand(BEARS)
      .battlefield('Mountain')
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('cast: it asks for a creature type as it enters, and the other creatures of that type get +1/+1', () => {
    const g = scenario({ seats: 3 })
      .define(MOROPHON.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(BEARS, 'Sol Ring', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Bear');
    g.expect.chosen(NAME, { creatureType: 'Bear' });
    g.expect.pt(BEARS, 3, 3);
    g.expect.pt(NAME, 6, 6);
  });

  test('a creature spell of the chosen type costs {G} less: Grizzly Bears for one Mountain', () => {
    const g = onBattlefield(['Mountain'], [BEARS]);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.pt({ name: BEARS, seat: 0, zone: 'battlefield' }, 3, 3);
  });

  test('a spell of another type is not reduced', () => {
    // Serra Angel is no Bear: {3}{W}{W} is not paid by four lands (reduced, {3}{W} would be).
    const g = onBattlefield(['Plains', 'Plains', 'Mountain', 'Mountain'], ['Serra Angel']);
    g.expect.illegal(0, { cast: 'Serra Angel' });
  });

  test('colorless mana is not colored: a Kindred Eldrazi spell of the chosen type still costs its {C}', () => {
    const g = scenario({ seats: 4 })
      .define(MOROPHON.card.definition)
      .define(IMMUNITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(IMMUNITY.golden.name)
      .battlefield(NAME, { chosen: { creatureType: 'Eldrazi' } })
      .battlefield(BEARS, 'Plains')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { cast: IMMUNITY.golden.name });
  });

  test("an opponent's spell of the chosen type is not reduced", () => {
    const g = onBattlefield([], []);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    g.expect.illegal(1, { cast: BEARS });
  });
});

describe('Twins of Discord: odd or even (CR 608.2d, 202.3, 509.1a, 611.2c)', () => {
  const NAME = TWINS.golden.name;
  const attacked = (parity: 'odd' | 'even') => {
    const g = scenario({ seats: 4 })
      .define(TWINS.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .seat(1)
      .library(...FILLER)
      .battlefield('Raging Goblin', BEARS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(NAME, { player: 1 });
    g.passAll();
    g.act(0).chooseOption(parity);
    g.advanceTo('declareBlockers', { block: false });
    return g;
  };
  /** The creatures of the defending player that the declare blockers decision lets block. */
  const blockers = (g: ReturnType<typeof attacked>) => {
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('the defending player declares blockers');
    const able = d.candidates.filter((c) => c.canBlock.length > 0).map((c) => c.blocker);
    return [BEARS, 'Raging Goblin'].filter((name) =>
      able.includes(g.find({ name, seat: 1, zone: 'battlefield' })[0]?.id ?? ('' as never)),
    );
  };

  test('odd: the Goblin (mana value 1) cannot block, the Bears (2) can', () => {
    expect(blockers(attacked('odd'))).toEqual([BEARS]);
  });

  test('even: the Bears cannot block, the Goblin can', () => {
    expect(blockers(attacked('even'))).toEqual(['Raging Goblin']);
  });
});

describe('Twins of Discord: bloodthirst 2 (CR 702.54a, 702.54c, 614.12)', () => {
  const NAME = TWINS.golden.name;
  const THIRSTY = parsed('SYNTHETIC Thirsty Drone', 'Creature — Eldrazi Drone', 'Bloodthirst 1', {
    manaCost: '{2}',
    power: '1',
    toughness: '1',
  });
  const table = () =>
    scenario({ seats: 4 })
      .define(TWINS.card.definition)
      .define(DRONE)
      .define(THIRSTY)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, DRONE.name, THIRSTY.name, BEARS)
      .battlefield(NAME, 'Mountain', 'Forest', 'Sol Ring', 'Sol Ring')
      .seat(1)
      .library(...FILLER)
      .hand(DRONE.name)
      .battlefield('Sol Ring')
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const boltOpponent = (g: ReturnType<typeof table>, seat: 0 | 1) => {
    g.act(0).cast(BOLT, { targets: [{ player: seat }], pay: true });
    g.passAll();
  };

  test('an opponent was dealt damage: another colorless creature you control enters with two +1/+1 counters', () => {
    const g = table();
    boltOpponent(g, 1);
    g.act(0).cast({ name: DRONE.name, seat: 0 }, { pay: true });
    g.passAll();
    g.expect.counters({ name: DRONE.name, seat: 0, zone: 'battlefield' }, { '+1/+1': 2 });
    g.expect.derived(
      { name: DRONE.name, seat: 0, zone: 'battlefield' },
      { keywords: ['bloodthirst'] },
    );
  });

  test('no opponent was dealt damage (only you were): no counters', () => {
    const g = table();
    boltOpponent(g, 0);
    g.act(0).cast({ name: DRONE.name, seat: 0 }, { pay: true });
    g.passAll();
    g.expect.counters({ name: DRONE.name, seat: 0, zone: 'battlefield' }, {});
  });

  test('the ruling: instances add up, a creature with bloodthirst 1 enters with three counters', () => {
    const g = table();
    boltOpponent(g, 1);
    g.act(0).cast(THIRSTY.name, { pay: true });
    g.passAll();
    g.expect.counters(THIRSTY.name, { '+1/+1': 3 });
  });

  test('a colorless token you create gets it too (CR 614.12: as it would be on the battlefield)', () => {
    const maker = parsed(
      'SYNTHETIC Scion Maker',
      'Sorcery',
      'Create a 1/1 colorless Eldrazi Scion creature token.',
      { manaCost: '{1}' },
    );
    const g = scenario({ seats: 3 })
      .define(TWINS.card.definition)
      .define(maker)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, maker.name)
      .battlefield(NAME, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).cast(maker.name, { pay: true });
    g.passAll();
    g.expect.counters('Eldrazi Scion', { '+1/+1': 2 });
  });

  test('a green creature is not colorless: no counters', () => {
    const g = table();
    boltOpponent(g, 1);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(BEARS, {});
  });

  test("an opponent's colorless creature is not given it", () => {
    const g = table();
    boltOpponent(g, 1);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast({ name: DRONE.name, seat: 1 }, { pay: true });
    g.passAll();
    g.expect.counters({ name: DRONE.name, seat: 1, zone: 'battlefield' }, {});
  });
});
