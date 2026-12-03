// The Eldrazi Incursion deck (issue 115), group F: keywords and kicker variants. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Angelic Aberration ("When this creature enters, sacrifice any number of creatures each with base power or toughness 1
// or less. Create that many 4/4 colorless Eldrazi Angel creature tokens with flying and vigilance.", CR 208.4b, 701.21a, 608.2c, 111.1) and Wastescape Battlemage ("Kicker {G} and/or
// {1}{U}" and "When you cast this spell, if it was kicked with its {G} kicker, exile target artifact or enchantment an opponent controls." and the same for its {1}{U} kicker, CR 702.33b,
// 702.33d, 702.33f, 601.2b, 603.4) and Elder Deep-Fiend ("Flash", "Emerge {5}{U}{U}" and "When you cast this spell, tap up to four target permanents.", CR 702.119a, 702.119c,
// 601.2f, 601.2h, 115.1, 701.26a).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const ABERRATION = real('Angelic Aberration');
const BATTLEMAGE = real('Wastescape Battlemage');
const FIEND = real('Elder Deep-Fiend');
const BEARS = 'Grizzly Bears'; // 2/2
const GOBLIN = 'Raging Goblin'; // 1/1
const WALL = 'Wall of Stone'; // 0/8
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([ABERRATION, BATTLEMAGE, FIEND])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Angelic Aberration: the sacrifice of any number of small creatures, then that many tokens', () => {
    const enters = ABERRATION.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered',
    );
    expect(enters).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'sacrifice',
            objects: {
              kind: 'choose',
              filter: { types: ['creature'], basePowerOrToughnessAtMost: 1 },
              anyNumber: true,
            },
          },
          { kind: 'createToken', count: { kind: 'thisWay', what: 'sacrificed' } },
        ],
      },
    });
  });
  test('Wastescape Battlemage: two kicker costs and a cast trigger for each, behind "if it was kicked with its [A] kicker"', () => {
    const abilities = BATTLEMAGE.card.definition.faces[0]?.abilities ?? [];
    expect(abilities[0]).toEqual({
      kind: 'keyword',
      keyword: {
        kind: 'kickerAndOr',
        costs: [[{ kind: 'mana', symbols: ['G'] }], [{ kind: 'mana', symbols: ['1', 'U'] }]],
      },
    });
    expect(abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'castSpell', self: true },
      interveningIf: { kind: 'kicked', withKicker: ['G'] },
      effect: { kind: 'exile' },
    });
    expect(abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'castSpell', self: true },
      interveningIf: { kind: 'kicked', withKicker: ['1', 'U'] },
      effect: { kind: 'moveToZone', to: 'hand' },
    });
  });
});

describe('Elder Deep-Fiend (CR 702.119a, 702.119c, 601.2f, 601.2h, 115.1)', () => {
  const NAME = FIEND.golden.name;
  const table = (seats: 3 | 4, mine: readonly string[]) => {
    const b = scenario({ seats }).define(FIEND.card.definition);
    b.seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(...mine);
    for (let seat = 1; seat < seats; seat++)
      b.seat(seat)
        .library(...FILLER)
        .battlefield(BEARS);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test("the emerge cost is the face's alternative cost of one creature, its mana value off the total cost", () => {
    expect(FIEND.card.definition.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'sacrificePermanents',
        cost: [{ kind: 'mana', symbols: ['5', 'U', 'U'] }],
        filter: { types: ['creature'] },
        count: 1,
        reduceByManaValue: true,
      },
    ]);
  });

  test.each([3, 4] as const)(
    '%i seats: cast for {3}{U}{U} by sacrificing a creature of mana value 2; the cast trigger taps up to four permanents of any players',
    (seats) => {
      const g = table(seats, [BEARS, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island']);
      g.act(0).cast(NAME, { alternative: 'sacrificePermanents', pay: true });
      g.expect.zone(BEARS, 'graveyard', { seat: 0 });
      // Five of the six Islands paid {3}{U}{U}.
      expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => !o.tapped)).toHaveLength(
        1,
      );
      const targets = [1, 2].map((seat) => ({ name: BEARS, seat, zone: 'battlefield' }) as const);
      g.act(0).chooseTargets(...targets);
      // The ruling: the trigger resolves before the spell.
      g.expect.stack([`${NAME} (ability)`, NAME]);
      g.passAll();
      for (const seat of [1, 2] as const)
        g.expect.tapped({ name: BEARS, seat, zone: 'battlefield' }, true);
      if (seats === 4) g.expect.tapped({ name: BEARS, seat: 3, zone: 'battlefield' }, false);
      g.passAll();
      g.expect.zone(NAME, 'battlefield', { seat: 0 });
      g.expect.invariants();
    },
  );

  test("flash: cast for its emerge cost in an opponent's turn", () => {
    const b = scenario({ seats: 4 }).define(FIEND.card.definition);
    b.seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(BEARS, 'Island', 'Island', 'Island', 'Island', 'Island');
    for (const seat of [1, 2, 3] as const) b.seat(seat).library(...FILLER);
    const g = b.at('precombatMain', { active: 1, turn: 3, priority: 0 }).build();
    g.act(0).cast(NAME, { alternative: 'sacrificePermanents', pay: true });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // "Up to four": none is a legal choice.
    g.act(0).chooseTargets();
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test('without a creature to sacrifice, the emerge cost cannot be chosen', () => {
    const g = table(4, ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island']);
    expect(g.act(0).try.cast(NAME, { alternative: 'sacrificePermanents' }).ok).toBe(false);
  });
});

describe('Wastescape Battlemage (CR 702.33b, 702.33d, 702.33f, 601.2b, 603.4)', () => {
  const NAME = BATTLEMAGE.golden.name;
  const RELIC = 'Sol Ring';
  const theirs = (name: string) => ({ name, seat: 1, zone: 'battlefield' }) as const;
  // Each opponent has an artifact and a creature: every trigger asks for its target.
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats }).define(BATTLEMAGE.card.definition);
    b.seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(RELIC, 'Forest', 'Island', 'Island');
    for (let seat = 1; seat < seats; seat++) {
      b.seat(seat)
        .library(...FILLER)
        .battlefield(RELIC, BEARS);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    "%i seats: kicked with both: an opponent's artifact is exiled and their creature returns to its owner's hand",
    (seats) => {
      const g = table(seats);
      g.act(0).cast(NAME).kicker(true).kicker(true).pay();
      // Both abilities trigger (CR 603.4): the caster orders them, then each chooses its target.
      g.act(0).orderTriggers(0, 1);
      g.act(0).chooseTargets(theirs(RELIC));
      g.act(0).chooseTargets(theirs(BEARS));
      g.passAll();
      g.passAll();
      g.passAll();
      g.expect.zone(RELIC, 'exile', { seat: 1 });
      g.expect.zone(BEARS, 'hand', { seat: 1 });
      for (let seat = 2; seat < seats; seat++) {
        g.expect.zone(RELIC, 'battlefield', { seat });
        g.expect.zone(BEARS, 'battlefield', { seat });
      }
      g.expect.zone(NAME, 'battlefield', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('kicked with {G} only: only the exile trigger', () => {
    const g = table(4);
    g.act(0).cast(NAME).kicker(true).kicker(false).pay();
    g.act(0).chooseTargets(theirs(RELIC));
    g.passAll();
    g.passAll();
    g.expect.zone(RELIC, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test('kicked with {1}{U} only: only the return trigger', () => {
    const g = table(4);
    g.act(0).cast(NAME).kicker(false).kicker(true).pay();
    g.act(0).chooseTargets(theirs(BEARS));
    g.passAll();
    g.passAll();
    g.expect.zone(RELIC, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'hand', { seat: 1 });
  });

  test('not kicked: no trigger, the spell alone', () => {
    const g = table(4);
    g.act(0).cast(NAME).kicker(false).kicker(false).pay();
    g.expect.stack([NAME]);
    g.passAll();
    g.expect.zone(RELIC, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });
});

describe('Angelic Aberration (CR 208.4b, 701.21a, 608.2c)', () => {
  const NAME = ABERRATION.golden.name;
  const table = (seats: 3 | 4, mine: readonly string[]) => {
    const b = scenario({ seats }).define(ABERRATION.card.definition);
    b.seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Plains', { count: 6 });
    for (const name of mine) b.battlefield(name);
    for (let seat = 1; seat < seats; seat++)
      b.seat(seat)
        .library(...FILLER)
        .battlefield(GOBLIN);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const angels = (g: ReturnType<typeof table>, seat: number) =>
    g
      .find({ name: 'Eldrazi Angel', zone: 'battlefield' })
      .filter((o) => o.owner === seat && o.token !== null);

  test.each([3, 4] as const)(
    "%i seats: two small creatures sacrificed make two 4/4 flying, vigilance Eldrazi Angels; a 2/2 and the opponents' creatures are not offered",
    (seats) => {
      const g = table(seats, [GOBLIN, WALL, BEARS]);
      g.act(0).cast(NAME, { pay: true });
      g.passAll();
      g.passAll();
      const pending = g.state.pending as { kind: string; legal?: readonly unknown[] };
      expect(pending.kind).toBe('choosePermanent');
      expect(pending.legal).toHaveLength(2);
      g.act(0).choosePermanents(GOBLIN, WALL);
      g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
      g.expect.zone(WALL, 'graveyard', { seat: 0 });
      g.expect.zone(BEARS, 'battlefield', { seat: 0 });
      const tokens = angels(g, 0);
      expect(tokens).toHaveLength(2);
      for (const token of tokens) {
        expect(token.token?.characteristics).toMatchObject({
          power: 4,
          toughness: 4,
          colors: [],
          subtypes: ['Eldrazi', 'Angel'],
        });
      }
      for (let seat = 1; seat < seats; seat++) g.expect.zone(GOBLIN, 'battlefield', { seat });
      g.expect.invariants();
    },
  );

  test('choosing none makes no token', () => {
    const g = table(4, [GOBLIN]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    expect(angels(g, 0)).toHaveLength(0);
  });

  test('a 1/1 with +1/+1 counters still has base power 1 and may be sacrificed', () => {
    const b = scenario({ seats: 4 }).define(ABERRATION.card.definition);
    b.seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Plains', { count: 6 })
      .battlefield(GOBLIN, { counters: { '+1/+1': 3 } });
    for (const seat of [1, 2, 3] as const) b.seat(seat).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents(GOBLIN);
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    expect(angels(g, 0)).toHaveLength(1);
  });
});
