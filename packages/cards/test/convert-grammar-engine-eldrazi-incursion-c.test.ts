// The Eldrazi Incursion deck (issue 115), group C: "When you cast this spell" abilities that work over each opponent, and counters on colorless creatures. REAL cards of the golden corpus
// read through the grammar only (no override), defined in an engine scenario and played through applyAction on three and four seats: Titans' Vanguard ("When you cast this spell and
// whenever this creature attacks, put a +1/+1 counter on each colorless creature you control", CR 601.2i, 603.2c, 508.1, 122.6) and Vile Redeemer ("When you cast this spell, you may pay
// {C}. If you do, create a 1/1 colorless Eldrazi Scion creature token for each nontoken creature that died under your control this turn. Those tokens have ...", CR 700.4, 107.4c, 111.4) and Hideous
// Taskmaster ("When you cast this spell, for each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain trample,
// haste, and annihilator 1 until end of turn", CR 115.1, 613.1b, 701.26a, 702.86a) and Mutated Cultist ("When you cast this spell, remove all counters from up to one target
// permanent or opponent. The next spell you cast this turn costs {1} less to cast for each counter removed this way", CR 115.1, 122.1, 608.2c, 601.2f, 118.7a) and Benthic Anomaly
// ("When you cast this spell, for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total
// power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature", CR 101.4, 608.2d, 707.2, 707.9b, 707.9d).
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

const VANGUARD = real("Titans' Vanguard");
const REDEEMER = real('Vile Redeemer');
const TASKMASTER = real('Hideous Taskmaster');
const CULTIST = real('Mutated Cultist');
const ANOMALY = real('Benthic Anomaly');
const BEARS = 'Grizzly Bears'; // {1}{G}, green
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
// SYNTHETIC: a colorless creature with no abilities.
const DRONE = parsed('SYNTHETIC Colorless Drone', 'Creature — Eldrazi Drone', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
  colors: [],
});

describe('the cards read', () => {
  test.each([VANGUARD, REDEEMER, TASKMASTER, CULTIST, ANOMALY])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test("Titans' Vanguard: one ability, two events (the cast of the spell itself and its attack), the same counters", () => {
    const triggered = VANGUARD.card.definition.faces[0]?.abilities.filter(
      (a) => a.kind === 'triggered',
    );
    const effect = {
      kind: 'addCounters',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], colorless: true, controller: 'you' },
      },
      counter: '+1/+1',
      count: 1,
    };
    expect(triggered).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
        effect,
      },
      { kind: 'triggered', trigger: { kind: 'attacks', what: { kind: 'this' } }, effect },
    ]);
  });

  test('Hideous Taskmaster: one target of each opponent, the control and the untap, then three keywords of the turn for those targets', () => {
    const cast = TASKMASTER.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const t1 = { kind: 'target', id: 't1' };
    const grant = (keyword: object) => ({
      kind: 'grantKeyword',
      objects: t1,
      keyword,
      duration: 'untilEndOfTurn',
    });
    expect(cast).toEqual({
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
          onePerOpponent: true,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainControl', objects: t1, duration: 'untilEndOfTurn' },
          { kind: 'untap', objects: t1 },
          grant({ kind: 'trample' }),
          grant({ kind: 'haste' }),
          grant({ kind: 'annihilator', count: 1 }),
        ],
      },
    });
  });
});

describe('the cards read: Mutated Cultist', () => {
  test('one target, a permanent or an opponent; the counters of either come off, and the next spell of any kind costs that much less', () => {
    const cast = CULTIST.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const t1 = { kind: 'target', id: 't1' };
    expect(cast).toEqual({
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
      targets: [
        {
          id: 't1',
          what: { kind: 'playerOrObject', player: 'opponent', filter: {} },
          min: 0,
          max: 1,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'removeAllCounters', objects: t1 },
          { kind: 'removeAllPlayerCounters', player: t1 },
          {
            kind: 'nextSpellModifier',
            spells: {},
            lessGeneric: { kind: 'thisWay', what: 'countersRemoved' },
          },
        ],
      },
    });
  });
});

describe('the cards read: Benthic Anomaly', () => {
  test('a creature of each opponent chosen, one of them copied with the totals, colorless and an Eldrazi creature instead of its other types', () => {
    const cast = ANOMALY.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const total = (stat: string) => ({
      kind: 'aggregate',
      how: 'total',
      stat,
      filter: {},
      chosen: 'perOpponent',
    });
    expect(cast).toEqual({
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'chooseObjects',
            id: 'perOpponent',
            filter: { zone: 'battlefield', types: ['creature'] },
            count: 1,
            exactly: true,
            perOpponent: true,
          },
          {
            kind: 'chooseObjects',
            id: 'perOpponentCopied',
            filter: { zone: 'battlefield' },
            count: 1,
            exactly: true,
            fromChosen: 'perOpponent',
          },
          {
            kind: 'createToken',
            token: {
              kind: 'copyOf',
              object: { kind: 'chosen', id: 'perOpponentCopied' },
              ptAmounts: { power: total('power'), toughness: total('toughness') },
              setColors: [],
              setTypes: ['creature'],
              setCreatureTypes: ['Eldrazi'],
            },
            count: 1,
          },
        ],
      },
    });
  });
});

describe("Titans' Vanguard (CR 601.2i, 603.2c, 508.1, 122.6)", () => {
  const NAME = VANGUARD.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Mountain', 'Forest', 'Forest', 'Forest', 'Forest', DRONE.name, BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(DRONE.name)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('cast: the trigger resolves before the spell, so only the colorless creatures already there get a counter (the ruling), and only the caster’s', () => {
    const g = table(4);
    g.act(0).cast(NAME, { pay: true });
    g.expect.stack([`${NAME} (ability)`, NAME]);
    g.passAll();
    g.expect.counters({ name: DRONE.name, seat: 0 }, { '+1/+1': 1 });
    g.expect.counters(BEARS, {});
    g.expect.counters({ name: DRONE.name, seat: 1 }, {});
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(NAME, {});
  });

  test('attack: every colorless creature its controller has, itself included (devoid: colorless), gets a counter', () => {
    const g = scenario({ seats: 3 })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, DRONE.name, BEARS)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: 2 });
    g.passAll();
    g.expect.counters(NAME, { '+1/+1': 1 });
    g.expect.counters(DRONE.name, { '+1/+1': 1 });
    g.expect.counters(BEARS, {});
    g.expect.pt(NAME, 6, 6);
  });

  test('the ruling: countered in response, the trigger still resolves', () => {
    const counter = parsed('SYNTHETIC Vanguard Denial', 'Instant', 'Counter target spell.', {
      manaCost: '{0}',
    });
    const g = scenario({ seats: 3 })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .define(counter)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Mountain', 'Forest', 'Forest', 'Forest', 'Forest', DRONE.name)
      .seat(1)
      .library(...FILLER)
      .hand(counter.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.pass(0);
    g.act(1).cast(counter.name, { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.counters(DRONE.name, { '+1/+1': 1 });
  });
});

describe('Vile Redeemer (CR 601.2i, 700.4, 107.4c, 111.4, 605.1a)', () => {
  const NAME = REDEEMER.golden.name;
  // SYNTHETIC: a land that makes colorless mana, an instant that makes a token and a sorcery that destroys every creature.
  const WASTES = parsed('SYNTHETIC Colorless Land', 'Land', '{T}: Add {C}.');
  const SOLDIER = parsed(
    'SYNTHETIC Soldier Call',
    'Instant',
    'Create a 1/1 white Soldier creature token.',
    { manaCost: '{0}' },
  );
  const WIPE = parsed('SYNTHETIC Mass Grave', 'Sorcery', 'Destroy all creatures.', {
    manaCost: '{0}',
  });
  const SCION = 'Eldrazi Scion';
  /** Seat 0 controls its own Bears and a Bears seat 1 owns (stolen), makes a Soldier token, and destroys every creature; seat 1 keeps a Bears of its own. */
  const afterWipe = (lands: readonly string[]) => {
    const g = scenario({ seats: 4 })
      .define(REDEEMER.card.definition)
      .define(WASTES)
      .define(SOLDIER)
      .define(WIPE)
      .seat(0)
      .library(...FILLER)
      .hand(NAME, SOLDIER.name, WIPE.name)
      .battlefield(BEARS, ...lands)
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'stolen', controller: 0 })
      .battlefield(BEARS, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SOLDIER.name, { pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0 });
    g.act(0).cast(WIPE.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 2 });
    return g;
  };
  /** Casts the Redeemer with the three Forests, so the other land stays untapped. */
  const castWithForests = (g: ReturnType<typeof afterWipe>) => {
    for (const forest of ['Forest[0]', 'Forest[1]', 'Forest[2]']) g.act(0).tapForMana(forest);
    g.act(0).cast(NAME, { pay: true });
  };

  test('paid with {C}: a Scion for each nontoken creature that died under its controller’s control, a stolen one included, no token, nobody else’s', () => {
    const g = afterWipe(['Forest', 'Forest', 'Forest', WASTES.name]);
    castWithForests(g);
    g.expect.tapped(WASTES.name, false);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.tapped(WASTES.name, true);
    g.expect.stack([NAME]);
    g.expect.zone(SCION, 'battlefield', { seat: 0, count: 2 });
    g.expect.pt(`${SCION}[0]`, 1, 1);
    g.expect.derived(`${SCION}[0]`, { colors: [], subtypes: ['Eldrazi', 'Scion'] });
  });

  test('the tokens have "Sacrifice this token: Add {C}" (a mana ability)', () => {
    const g = afterWipe(['Forest', 'Forest', 'Forest', WASTES.name]);
    castWithForests(g);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.act(0).tapForMana(`${SCION}[0]`);
    g.expect.pool(0, { C: 1 });
    g.expect.zone(SCION, 'battlefield', { seat: 0, count: 1 });
  });

  test('declined: no token', () => {
    const g = afterWipe(['Forest', 'Forest', 'Forest', WASTES.name]);
    castWithForests(g);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.noObject(SCION);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test('{C} is colorless mana only: with only green mana left the cost can’t be paid (CR 107.4c), so no token', () => {
    const g = afterWipe(['Forest', 'Forest', 'Forest', 'Forest']);
    castWithForests(g);
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.noObject(SCION);
    g.expect.tapped('Forest[3]', false);
  });
});

describe('Hideous Taskmaster (CR 601.2i, 115.1, 613.1b, 611.2a, 701.26a, 702.86a)', () => {
  const NAME = TASKMASTER.golden.name;
  const ELVES = 'Llanowar Elves';
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(TASKMASTER.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
      )
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { tapped: true, label: 'taken' })
      .battlefield('Plains', 'Island')
      .seat(2)
      .library(...FILLER)
      .battlefield(ELVES);
    if (seats === 4)
      b.seat(3)
        .library(...FILLER)
        .battlefield(BEARS, { label: 'kept' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the trigger: one creature of each opponent at most (CR 115.1), taken, untapped and given trample, haste and annihilator 1 until end of turn', () => {
    const g = table(4);
    g.act(0).cast(NAME, { pay: true });
    g.act(0).chooseTargets('taken', ELVES);
    // The ruling: the trigger resolves before the spell.
    g.expect.stack([`${NAME} (ability)`, NAME]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 3, count: 1 });
    g.expect.tapped('taken', false);
    for (const stolen of ['taken', ELVES]) {
      g.expect.derived(stolen, { keywords: ['trample', 'haste', 'annihilator'] });
    }
  });

  test('two targets of the same opponent are refused (CR 115.1, one for each opponent)', () => {
    const g = scenario({ seats: 3 })
      .define(TASKMASTER.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
      )
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { count: 2 })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    expect(() => g.act(0).chooseTargets(`${BEARS}[0]`, `${BEARS}[1]`)).toThrow();
    g.act(0).chooseTargets(`${BEARS}[0]`);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
  });

  test('a stolen creature attacks its owner with haste and annihilator: the owner sacrifices a permanent; control returns at end of turn', () => {
    const g = table(3);
    g.act(0).cast(NAME, { pay: true });
    g.act(0).chooseTargets(BEARS, ELVES);
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
    g.act(1).choosePermanents({ name: 'Plains', seat: 1, zone: 'battlefield' });
    g.expect.zone('Plains', 'graveyard', { seat: 1 });
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.derived(BEARS, { keywords: [] });
  });
});

describe('Mutated Cultist (CR 601.2i, 115.1, 122.1, 608.2c, 601.2f, 118.7a)', () => {
  const NAME = CULTIST.golden.name;
  const SPIDER = 'Giant Spider'; // {3}{G}
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(CULTIST.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME, SPIDER)
      .battlefield('Swamp', 'Plains', 'Plains', 'Forest')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { counters: { '+1/+1': 2, stun: 1 } })
      .seat(2)
      .library(...FILLER)
      .poison(2)
      .energy(1);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  /** Casts the Cultist with the Swamp and the Plains, so the Forest stays for the next spell. */
  const cast = (g: ReturnType<typeof table>) => {
    for (const land of ['Swamp', 'Plains[0]', 'Plains[1]']) g.act(0).tapForMana(land);
    g.act(0).cast(NAME, { pay: true });
  };

  test('an opponent: their poison and energy counters come off (the ruling), and the next spell costs {1} less for each', () => {
    const g = table(4);
    cast(g);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.seats[2]?.poison).toBe(0);
    g.expect.energy(2, 0);
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
  });

  test('a permanent of any player: every kind of counter comes off (the ruling), each counted', () => {
    const g = table(3);
    cast(g);
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.counters(BEARS, {});
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
  });

  test('no target, or the caster (not an opponent): nothing removed, the next spell costs its full price', () => {
    const g = table(3);
    cast(g);
    expect(() => g.act(0).chooseTargets({ player: 0 })).toThrow();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.illegal(0, { cast: SPIDER });
  });
});

describe('Benthic Anomaly (CR 601.2i, 101.4, 608.2d, 707.2, 707.9b, 707.9d)', () => {
  const NAME = ANOMALY.golden.name;
  const SPIDER = 'Giant Spider'; // 2/4, green
  // SYNTHETIC: a legendary green artifact creature Elf Druid with flying, 3/1.
  const RELIC = parsed(
    'SYNTHETIC Legendary Relic Elf',
    'Legendary Artifact Creature — Elf Druid',
    'Flying',
    {
      manaCost: '{2}{G}',
      power: '3',
      toughness: '1',
      colors: ['G'],
    },
  );
  const ISLANDS = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(ANOMALY.card.definition)
      .define(RELIC)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(...ISLANDS, BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(RELIC.name, { counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'their bears' })
      .seat(2)
      .library(...FILLER)
      .battlefield(SPIDER);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('four seats: a creature of each opponent who has one (no target), one of them copied with the total power and toughness, before the spell resolves', () => {
    const g = table(4);
    g.act(0).cast(NAME, { pay: true });
    g.expect.stack([`${NAME} (ability)`, NAME]);
    g.passAll();
    // The controller chooses for seat 1, then seat 2; seat 3 has no creature and is not asked. Its own Bears are never offered.
    expect(() => g.act(0).choosePermanents({ name: BEARS, seat: 0 })).toThrow();
    g.act(0).choosePermanents({ name: RELIC.name, seat: 1 });
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    g.act(0).choosePermanents({ name: RELIC.name, seat: 1 });
    g.passAll();
    const token = { name: RELIC.name, seat: 0, zone: 'battlefield' } as const;
    // 4/2 (a counter on it) and 2/4: a 6/6. The counter is not copied (the ruling).
    g.expect.pt(token, 6, 6);
    g.expect.counters(token, {});
    // The ruling: an Eldrazi creature instead of its other types and subtypes, colorless; it keeps legendary and its abilities.
    g.expect.derived(token, {
      types: ['creature'],
      supertypes: ['legendary'],
      subtypes: ['Eldrazi'],
      colors: [],
      keywords: ['flying'],
    });
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test('three seats: the copy of a vanilla creature', () => {
    const g = table(3);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('their bears');
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    g.passAll();
    const token = { name: SPIDER, seat: 0, zone: 'battlefield' } as const;
    g.expect.pt(token, 4, 6);
    g.expect.derived(token, { types: ['creature'], subtypes: ['Eldrazi'], colors: [] });
  });
});
