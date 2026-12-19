// Sauron deck of issue 1123 (Foray of Orcs, Widespread Brutality, Goblin Plate Mail, Bolg of the North, Glorious Gale, The Great Goblin): the REAL Oracle text of each card (the
// corpus's golden.jsonl, card data from the issue's author) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction,
// so the nodes the parser writes for the real text are what the engine runs. Pins: CR 701.47a and 701.47b (amass; "the amassed Army" is the Army chosen, even with no counter put),
// CR 603.12 (reflexive abilities), CR 120.10 (excess damage), CR 701.54a (the Ring tempts you), CR 701.6a (counter), CR 122.6 (put counters on a permanent). Scryfall's rulings were
// fetched by the deck-support workflow and read for the build; they are not committed. The near misses of each new phrase are the `rejects` of the rules (`parser-registry.test.ts`).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

function synthetic(name: string, typeLine: string, oracleText: string, pt?: [string, string]) {
  const parsed = parseOnly(
    syntheticCard({
      name,
      typeLine,
      manaCost: '{1}',
      oracleText,
      ...(pt === undefined ? {} : { power: pt[0], toughness: pt[1] }),
    }),
  );
  expect(parsed.support.status, name).toBe('supported');
  return parsed.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const ARMY_CARD = 'SYNTHETIC Orc Army Veteran'; // 2/2 Orc Army creature card

const spell = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC Spell',
      typeLine: 'Sorcery',
      manaCost: '{1}',
      oracleText: text,
    }),
  ).support.status;

const foray = real('Foray of Orcs');

describe('Foray of Orcs', () => {
  test('is valid, and the reflexive ability carries the amassed Army', () => {
    expect(validateCard(foray)).toEqual([]);
    expect(foray.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'amass', subtype: 'Orc', count: 2 },
        {
          kind: 'reflexive',
          carriesMoved: true,
          ifMoved: true,
          effect: { kind: 'dealDamage', amount: { kind: 'powerOf', of: { kind: 'moved' } } },
        },
      ],
    });
  });

  test('deals the Army power (2/2 Army plus two counters: 4) to a creature of any opponent (3 seats, CR 603.12)', () => {
    const g = scenario({ seats: 3 })
      .define(foray)
      .seat(0)
      .library(...LIBRARY)
      .hand(foray.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', ARMY_CARD)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(foray.name, { pay: true });
    g.passAll();
    g.expect.counters(ARMY_CARD, { '+1/+1': 2 });
    // Its own creature is no legal target: "a creature an opponent controls".
    expect(() => g.act(0).chooseTargets({ name: ARMY_CARD, seat: 0 })).toThrow();
    g.act(0).chooseTargets({ name: 'Serra Angel', seat: 2 });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('with no Army, the new 0/0 Orc Army gets two counters and 2 damage is dealt', () => {
    const g = scenario()
      .define(foray)
      .seat(0)
      .library(...LIBRARY)
      .hand(foray.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(foray.name, { pay: true });
    g.passAll();
    g.expect.pt('Orc Army', 2, 2);
    // The only legal target is chosen by itself as the ability goes on the stack.
    g.passAll();
    g.expect.damage('Giant Spider', 2);
  });

  test('"the amassed Army" in a reflexive ability is read only after an amass', () => {
    expect(
      spell(
        "Draw a card. When you do, Foray deals X damage to target creature, where X is the amassed Army's power.",
      ),
    ).toBe('unsupported');
  });
});

const brutality = real('Widespread Brutality');
const plateMail = real('Goblin Plate Mail');

describe('Widespread Brutality', () => {
  test('is valid: the amassed Army deals damage equal to its power to each non-Army creature', () => {
    expect(validateCard(brutality)).toEqual([]);
    expect(brutality.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'amass', subtype: 'Zombie', count: 2 },
        {
          kind: 'dealDamage',
          amount: { kind: 'powerOf', of: { kind: 'moved' } },
          to: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], notSubtypes: ['Army'] },
          },
          from: { kind: 'moved' },
        },
      ],
    });
  });

  test('the Army (2/2 plus two counters) deals 4 to every non-Army creature of every player, and none to itself (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(brutality)
      .seat(0)
      .library(...LIBRARY)
      .hand(brutality.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Swamp', ARMY_CARD, 'Giant Spider')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(brutality.name, { pay: true });
    g.passAll();
    g.expect.counters(ARMY_CARD, { '+1/+1': 2 });
    g.expect.damage(ARMY_CARD, 0);
    g.expect.derived(ARMY_CARD, { subtypes: ['Orc', 'Army', 'Zombie'] });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('"the Army you amassed" is read only right after an amass', () => {
    expect(
      spell(
        'Draw a card, then the Army you amassed deals damage equal to its power to each non-Army creature.',
      ),
    ).toBe('unsupported');
  });
});

describe('Goblin Plate Mail', () => {
  test('is valid: it amasses Goblins 1, then attaches itself to the amassed Army', () => {
    expect(validateCard(plateMail)).toEqual([]);
    const [enters] = plateMail.faces[0]?.abilities ?? [];
    expect(enters).toEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'amass', subtype: 'Goblin', count: 1 },
          { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
        ],
      },
    });
  });

  test('with no Army, it makes a 0/0 Goblin Army with a counter and equips it (+1/+0 and menace)', () => {
    const g = scenario()
      .define(plateMail)
      .seat(0)
      .library(...LIBRARY)
      .hand(plateMail.name)
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(plateMail.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.attached(plateMail.name, 'Goblin Army');
    g.expect.pt('Goblin Army', 2, 1);
    g.expect.derived('Goblin Army', { keywords: ['menace'] });
  });

  test('with an Army already there, that Army is the one equipped', () => {
    const g = scenario()
      .define(plateMail)
      .seat(0)
      .library(...LIBRARY)
      .hand(plateMail.name)
      .battlefield('Swamp', 'Swamp', ARMY_CARD)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(plateMail.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.attached(plateMail.name, ARMY_CARD);
    g.expect.pt(ARMY_CARD, 4, 3);
  });

  test('"the amassed Army" is not read after another instruction', () => {
    expect(
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Equipment',
          typeLine: 'Artifact — Equipment',
          manaCost: '{1}',
          oracleText:
            'When this Equipment enters, draw a card, then attach ~ to the amassed Army.\nEquip {4}',
        }),
      ).support.status,
    ).toBe('unsupported');
  });
});

const gale = real('Glorious Gale');
const LEGEND = synthetic('SYNTHETIC Legendary Bear', 'Legendary Creature — Bear', '', ['2', '2']);

describe('Glorious Gale', () => {
  test('is valid: counter, then the Ring tempts you if the spell was legendary', () => {
    expect(validateCard(gale)).toEqual([]);
    expect(gale.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'counter', objects: { kind: 'target', id: 't1' } },
        {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: { kind: 'target', id: 't1' },
            filter: { supertypes: ['legendary'] },
          },
          effect: { kind: 'ringTempts' },
        },
      ],
    });
  });

  function counter(creature: string) {
    const g = scenario()
      .define(gale)
      .define(LEGEND)
      .seat(0)
      .library(...LIBRARY)
      .hand(creature)
      .battlefield('Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .hand(gale.name)
      .battlefield('Island', 'Island', 'Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(creature, { pay: true });
    g.pass(0);
    g.act(1).cast(gale.name, { targets: [creature], pay: true });
    g.passAll();
    g.expect.zone(creature, 'graveyard', { seat: 0 });
    return g;
  }

  test('a legendary creature spell countered: the Ring tempts the caster of Glorious Gale (CR 701.54a)', () => {
    const g = counter(LEGEND.name);
    g.expect.ringLevel(1, 1);
    g.expect.ringLevel(0, 0);
    g.expect.invariants();
  });

  test('a nonlegendary creature spell countered: the Ring does not tempt', () => {
    const g = counter('Grizzly Bears');
    g.expect.ringLevel(1, 0);
  });
});

const greatGoblin = real('The Great Goblin');
const BOOST = synthetic('SYNTHETIC Boost', 'Sorcery', 'Put a +1/+1 counter on target creature.');

describe('The Great Goblin', () => {
  test('is valid: counters put on a Goblin, Orc, or Army you control', () => {
    expect(validateCard(greatGoblin)).toEqual([]);
    const [counters] = greatGoblin.faces[0]?.abilities ?? [];
    expect(counters).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'countersAdded',
        by: 'you',
        what: {
          controller: 'you',
          anyOf: [{ subtypes: ['Goblin'] }, { subtypes: ['Orc'] }, { subtypes: ['Army'] }],
        },
      },
      effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
    });
  });

  function boost(target: { name: string; seat: number }) {
    const g = scenario({ seats: 3 })
      .define(greatGoblin)
      .define(BOOST)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOOST.name)
      .battlefield('Swamp', greatGoblin.name, ARMY_CARD, 'Grizzly Bears')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Giant Spider')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOOST.name, { targets: [target], pay: true });
    g.passAll();
    return g;
  }

  test('a counter you put on an Army you control: 2 damage to the opponent you target (3 seats)', () => {
    const g = boost({ name: ARMY_CARD, seat: 0 });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.seats[2]?.life).toBe(38);
    expect(g.state.seats[1]?.life).toBe(40);
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('a counter on itself (a Goblin) triggers it too', () => {
    const g = boost({ name: greatGoblin.name, seat: 0 });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(38);
  });

  test("a counter on a creature of another type, or on an opponent's creature, does not", () => {
    for (const target of [
      { name: 'Grizzly Bears', seat: 0 },
      { name: 'Giant Spider', seat: 1 },
    ]) {
      const g = boost(target);
      g.expect.noEvent({ kind: 'damageDealt' });
      expect(g.state.pending?.kind).not.toBe('targets');
    }
  });
});

const bolg = real('Bolg of the North');

describe('Bolg of the North', () => {
  test('is valid: the excess of the reflexive damage is the X of the amass, under its "if"', () => {
    expect(validateCard(bolg)).toEqual([]);
    const [enters] = bolg.faces[0]?.abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'sacrifice' } },
          {
            kind: 'reflexive',
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'dealDamage',
                  amount: { kind: 'powerOf', of: { kind: 'sacrificed' } },
                  to: { kind: 'target', id: 't1' },
                },
                {
                  kind: 'conditional',
                  condition: { kind: 'thisWayAtLeast', what: 'excessDamageDealt', count: 1 },
                  effect: {
                    kind: 'amass',
                    subtype: 'Goblin',
                    count: { kind: 'thisWay', what: 'excessDamageDealt' },
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });

  function enters(victim: string, sacrificed: string) {
    const g = scenario({ seats: 3 })
      .define(bolg)
      .seat(0)
      .library(...LIBRARY)
      .hand(bolg.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Mountain', sacrificed)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Giant Spider')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(victim)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(bolg.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.pending('confirmOptional');
    g.act(0).accept();
    g.expect.zone(sacrificed, 'graveyard', { seat: 0 });
    return g;
  }

  test('sacrificing a 4/4 deals 4 to a 2/2 of any opponent: 2 excess, so Goblins 2 (a 2/2 Goblin Army)', () => {
    const g = enters('Grizzly Bears', 'Serra Angel');
    g.act(0).chooseTargets({ name: 'Grizzly Bears', seat: 2 });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    g.expect.pt('Goblin Army', 2, 2);
    g.expect.invariants();
  });

  test('no excess (4 damage to a 2/4): no amass, so no Army token', () => {
    const g = enters('Giant Spider', 'Serra Angel');
    g.act(0).chooseTargets({ name: 'Giant Spider', seat: 2 });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 2 });
    g.expect.noEvent({ kind: 'tokenCreated' });
  });

  test('"If excess damage was dealt this way" is read only right after damage', () => {
    expect(spell('Draw a card. If excess damage was dealt this way, you gain 2 life.')).toBe(
      'unsupported',
    );
    expect(
      spell(
        '~ deals 3 damage to target creature. If excess damage was dealt this way, amass Goblins X, where X is that excess damage.',
      ),
    ).toBe('supported');
  });
});
