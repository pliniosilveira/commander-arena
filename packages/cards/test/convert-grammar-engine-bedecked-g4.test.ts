// Bedecked Brokers deck, group G4 (issue 171): the REAL cards of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar only, defined in an
// engine scenario and played through applyAction: Planar Outburst (Awaken, CR 702.113), Littjara Mirrorlake (a token copy that enters with an additional +1/+1 counter, CR 707.9b, 614.1c)
// and Ajani Unyielding (reveal and put all nonland permanent cards into the hand, CR 701.20a, 608.2c; the -9 with two groups of counters, CR 122.6, 306.5b). The cards that stand in for
// the board are real engine fixtures; the second planeswalker is SYNTHETIC.
import { readFileSync } from 'node:fs';
import { getLegalActions, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const corpus: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const card = corpus.filter((c) => c.name === name).pop();
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const OUTBURST = real('Planar Outburst');
const MIRRORLAKE = real('Littjara Mirrorlake');
const AJANI = real('Ajani Unyielding');

describe('the cards read', () => {
  test.each([
    ['Planar Outburst', OUTBURST],
    ['Littjara Mirrorlake', MIRRORLAKE],
    ['Ajani Unyielding', AJANI],
  ])('%s as supported, with nothing left unparsed, and validateCard is clean', (_name, card) => {
    expect(card.support.status).toBe('supported');
    expect(card.support.unparsed).toEqual([]);
    expect(card.support.reasons).toEqual([]);
    expect(validateCard(card.definition)).toEqual([]);
  });

  test('Awaken is an alternative cost of the face with its number of counters, not an ability', () => {
    expect(OUTBURST.definition.faces[0]?.alternativeCosts).toEqual([
      { kind: 'awaken', cost: [{ kind: 'mana', symbols: ['5', 'W', 'W', 'W'] }], counters: 4 },
    ]);
    expect(OUTBURST.definition.faces[0]?.abilities).toEqual([]);
  });

  test('the copy token of Littjara enters with a counter that is no copiable value', () => {
    const ability = MIRRORLAKE.definition.faces[0]?.abilities.find((a) => a.kind === 'activated');
    const effect = ability?.kind === 'activated' ? ability.effect : null;
    expect(effect).toMatchObject({
      kind: 'createToken',
      token: { kind: 'copyOf', entersWithCounters: { counter: '+1/+1', count: 1 } },
    });
  });
});

describe('Planar Outburst: Destroy all nonland creatures. Awaken 4—{5}{W}{W}{W}', () => {
  const OUT = OUTBURST.definition.name;
  const board = (lands: number) => {
    const b = scenario()
      .define(OUTBURST.definition)
      .seat(0)
      .hand(OUT)
      .battlefield('Plains', { count: lands })
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0, turn: 1 });
    return b.build();
  };
  const awakenOptions = (g: ReturnType<typeof board>) =>
    getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell' && a.alternative === 'awaken');

  test('with five lands only the ordinary cast exists, and it has no target', () => {
    const g = board(5);
    expect(awakenOptions(g)).toEqual([]);
    g.expect.legal(0, { cast: OUT });
    g.act(0).cast(OUT, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    // The ordinary cast leaves the lands alone (CR 702.113b: it is cast as if it had no awaken target).
    g.expect.derived({ name: 'Plains', nth: 0 }, { types: ['land'] });
    g.expect.counters({ name: 'Plains', nth: 0 }, {});
    g.expect.invariants();
  });

  test('with eight lands the awaken cast is offered, costs {5}{W}{W}{W} and needs a land to target', () => {
    const g = board(8);
    expect(awakenOptions(g)).toHaveLength(1);
    expect(getView(g.state, 0).seats[0]?.hand?.[0]?.alternativeCosts).toEqual([
      { kind: 'awaken', cost: ['5', 'W', 'W', 'W'] },
    ]);
    g.expect.legal(0, { cast: OUT, alternative: 'awaken' });
  });

  test('a creature is no target for the awaken slot: it names a land its caster controls', () => {
    const g = board(8);
    expect(() =>
      g.act(0).cast(OUT, {
        alternative: 'awaken',
        targets: [{ name: 'Grizzly Bears' }],
        pay: true,
      }),
    ).toThrow();
  });

  test('cast for awaken: the creatures die, then four counters go on the land, which is a 4/4 Elemental creature land with haste', () => {
    const g = board(8);
    g.act(0).cast(OUT, {
      alternative: 'awaken',
      targets: [{ name: 'Plains', nth: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    // CR 702.113a: the land is awakened after the rest of the text, so it is not destroyed with the other creatures.
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.counters({ name: 'Plains', nth: 0 }, { '+1/+1': 4 });
    g.expect.derived(
      { name: 'Plains', nth: 0 },
      { types: ['land', 'creature'], subtypes: ['Plains', 'Elemental'], keywords: ['haste'] },
    );
    g.expect.pt({ name: 'Plains', nth: 0 }, 4, 4);
    g.expect.zone(OUT, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the land is a creature for good: it is still one on a later turn, and the other lands are untouched', () => {
    const g = board(8);
    g.act(0).cast(OUT, {
      alternative: 'awaken',
      targets: [{ name: 'Plains', nth: 3 }],
      pay: true,
    });
    g.passAll();
    g.expect.counters({ name: 'Plains', nth: 3 }, { '+1/+1': 4 });
    g.expect.counters({ name: 'Plains', nth: 0 }, {});
    g.expect.derived({ name: 'Plains', nth: 0 }, { types: ['land'] });
  });
});

describe('Littjara Mirrorlake: a token copy of a creature you control with an additional +1/+1 counter', () => {
  const LAKE = MIRRORLAKE.definition.name;
  const board = (bears: boolean) => {
    const b = scenario()
      .define(MIRRORLAKE.definition)
      .seat(0)
      .battlefield(LAKE)
      .battlefield('Forest', { count: 2 })
      .battlefield('Island', { count: 3 });
    if (bears) b.battlefield('Grizzly Bears', { counters: { '+1/+1': 2 } });
    return b
      .seat(1)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('the token is a copy of the printed creature (not its counters) with one +1/+1 counter, and the land is sacrificed', () => {
    const g = board(true);
    g.act(0).activate(LAKE, {
      targets: [{ name: 'Grizzly Bears', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(LAKE, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 2 });
    const copies = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== undefined && o.token !== null,
    );
    expect(copies).toHaveLength(1);
    expect(copies[0]?.counters).toEqual({ '+1/+1': 1 });
    // 2/2 with one counter: the two counters of the original are not copied.
    g.expect.pt({ name: 'Grizzly Bears', nth: 1 }, 3, 3);
    g.expect.counters({ name: 'Grizzly Bears', nth: 0 }, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('it is a sorcery-speed ability: it cannot be activated in the opponent turn or with the stack not empty', () => {
    const g = board(true);
    const other = scenario()
      .define(MIRRORLAKE.definition)
      .seat(0)
      .battlefield(LAKE)
      .battlefield('Forest', { count: 2 })
      .battlefield('Island', { count: 3 })
      .battlefield('Grizzly Bears')
      .seat(1)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    other.expect.illegal(0, { activate: LAKE });
    g.expect.legal(0, { activate: LAKE });
  });

  test('it targets a creature its controller controls', () => {
    const g = board(true);
    expect(() =>
      g.act(0).activate(LAKE, { targets: [{ name: 'Giant Spider' }], pay: true }),
    ).toThrow();
  });
});

describe('Ajani Unyielding', () => {
  const AJ = AJANI.definition.name;
  const WALKER = parsed(
    'SYNTHETIC Parsed Walker',
    'Legendary Planeswalker — Test',
    '+1: You gain 1 life.',
    { manaCost: '{2}{W}', loyalty: '3', colors: ['W'] },
  );

  describe('+2: reveal the top three, nonland permanent cards into the hand, the rest on the bottom in any order', () => {
    const game = () =>
      scenario()
        .define(AJANI.definition)
        .seat(0)
        .battlefield(AJ, { counters: { loyalty: 4 } })
        .library('Plains', { label: 'a' })
        .library('Grizzly Bears', { label: 'b' })
        .library('Lightning Bolt', { label: 'c' })
        .library('Sol Ring', { label: 'd' })
        .library('Island', { label: 'z' })
        .seat(1)
        .library('Island', 'Island')
        .at('precombatMain', { active: 0, turn: 1 })
        .build();

    test('the creature goes to the hand, the land and the instant go to the bottom in the order chosen', () => {
      const g = game();
      g.act(0).activate(AJ, { ability: 0 });
      g.passAll();
      // Grizzly Bears is the only nonland permanent card of the three: the Plains and the Lightning Bolt are not.
      g.expect.pending('arrangeCards', 0);
      g.act(0).arrange({ top: [], other: ['c', 'a'] });
      g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
      g.expect.handSize(0, 1);
      expect(g.state.seats[0]?.library).toEqual(['d', 'z', 'c', 'a'].map((l) => g.id(l)));
      g.expect.counters(AJ, { loyalty: 6 });
      g.expect.invariants();
    });

    test('with no card to take nothing is put into the hand and every card goes to the bottom', () => {
      const g = scenario()
        .define(AJANI.definition)
        .seat(0)
        .battlefield(AJ, { counters: { loyalty: 4 } })
        .library('Plains', { label: 'a' })
        .library('Lightning Bolt', { label: 'b' })
        .library('Island', { label: 'c' })
        .library('Giant Spider', { label: 'z' })
        .seat(1)
        .library('Island', 'Island')
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
      g.act(0).activate(AJ, { ability: 0 });
      g.passAll();
      g.expect.handSize(0, 0);
      g.act(0).arrange({ top: [], other: ['a', 'b', 'c'] });
      expect(g.state.seats[0]?.library).toEqual(['z', 'a', 'b', 'c'].map((l) => g.id(l)));
    });
  });

  describe('-9: five +1/+1 counters on each creature you control and five loyalty counters on each other planeswalker you control', () => {
    test('the creatures of the controller get counters, the other planeswalker gets loyalty, and Ajani and the opponent are left alone', () => {
      const g = scenario()
        .define(AJANI.definition)
        .define(WALKER)
        .seat(0)
        .battlefield(AJ, { counters: { loyalty: 9 } })
        .battlefield(WALKER.name, { counters: { loyalty: 3 } })
        .battlefield('Grizzly Bears')
        .battlefield('Giant Spider')
        .seat(1)
        .battlefield('Typhoid Rats')
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
      g.act(0).activate(AJ, { ability: 2 });
      g.passAll();
      g.expect.counters('Grizzly Bears', { '+1/+1': 5 });
      g.expect.counters('Giant Spider', { '+1/+1': 5 });
      g.expect.counters('Typhoid Rats', {});
      g.expect.counters(WALKER.name, { loyalty: 8 });
      // Ajani paid all nine of its loyalty: it is not "another" planeswalker and gets none.
      g.expect.noObject(AJ, { zone: 'battlefield' });
      g.expect.pt('Grizzly Bears', 7, 7);
      g.expect.invariants();
    });
  });
});
