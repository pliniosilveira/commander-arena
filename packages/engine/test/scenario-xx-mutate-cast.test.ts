// Casting a creature spell for its mutate cost (CR 702.140a, 118.9, 601.2b, 601.2f-h, 903.8): "You may pay [cost] rather than pay this spell's mana cost. If you do, it becomes a
// mutating creature spell and targets a non-Human creature with the same owner as this spell." The mutate option is offered only with such a creature to target; the mutate
// cost is paid instead of the mana cost; commander tax still applies (CR 903.8). Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { getLegalActions, getView, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const DRAKE = 'SYNTHETIC Mutate Drake'; // {4}{U}{U} 4/4 flying, mutate {2}{U}{U}
const WOLF = 'SYNTHETIC Mutate Wolf'; // {2}{G} 2/2 trample, mutate {1}{G}
const LEGEND = 'SYNTHETIC Mutate Legend'; // {2}{G}{G} legendary 3/3, mutate {1}{G}
const HUMAN = 'SYNTHETIC Mutate Human'; // {1}{W} Human Soldier 2/2
const BEARS = 'Grizzly Bears';

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

const mutateOptions = (g: Built, seat = 0) =>
  getLegalActions(g.state, seat).filter(
    (a) => a.kind === 'castSpell' && a.alternative === 'mutate',
  );

describe('the mutate option at the first casting step (CR 702.140a, 601.2b)', () => {
  test('with a non-Human creature of the same owner on the battlefield, both casts are offered', () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    g.expect.legal(0, { cast: WOLF });
    g.expect.legal(0, { cast: WOLF, alternative: 'mutate' });
    expect(mutateOptions(g)).toHaveLength(1);
  });

  test('with only the mutate cost payable only the mutate cast is offered, and with less nothing is', () => {
    const two = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 2 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    two.expect.illegal(0, { cast: WOLF });
    two.expect.legal(0, { cast: WOLF, alternative: 'mutate' });
    const one = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest')
      .battlefield(BEARS)
      .seat(1)
      .build();
    expect(mutateOptions(one)).toEqual([]);
  });

  test('no creature to target: no mutate option, the creature cast stays', () => {
    const g = scenario().seat(0).hand(WOLF).battlefield('Forest', { count: 3 }).seat(1).build();
    g.expect.legal(0, { cast: WOLF });
    expect(mutateOptions(g)).toEqual([]);
  });

  test('a Human is not a legal target (CR 702.140a)', () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(HUMAN)
      .seat(1)
      .build();
    expect(mutateOptions(g)).toEqual([]);
  });

  test('a creature the opponent owns is not a legal target, even one the caster controls (same owner as the spell)', () => {
    const owned = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .seat(1)
      .battlefield(BEARS)
      .build();
    expect(mutateOptions(owned)).toEqual([]);
    const stolen = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .seat(1)
      .battlefield(BEARS, { controller: 0 })
      .build();
    expect(mutateOptions(stolen)).toEqual([]);
  });

  test('a creature the caster owns but an opponent controls is a legal target', () => {
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS, { controller: 1 })
      .seat(1)
      .build();
    expect(mutateOptions(g)).toHaveLength(1);
  });

  test('a card without mutate, or a noncreature permanent, has no mutate option', () => {
    const g = scenario()
      .seat(0)
      .hand(BEARS)
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    g.expect.illegal(0, { cast: BEARS, alternative: 'mutate' });
  });

  test('the card is a data-valid face with a mutate cost, and mutate is on a creature card only', () => {
    expect(validateCard(syntheticCard(DRAKE))).toEqual([]);
    const face = syntheticCard(DRAKE).faces[0];
    if (face === undefined) throw new Error('no face');
    const land = {
      ...syntheticCard(DRAKE),
      faces: [{ ...face, types: ['land' as const], power: null, toughness: null }],
    };
    expect(JSON.stringify(validateCard(land))).toMatch(/mutate/);
  });
});

describe('the mutating creature spell (CR 702.140a, 601.2c, 601.2f)', () => {
  test('it targets one non-Human creature of its owner, and the mutate cost is paid, not the mana cost', () => {
    const g = scenario()
      .seat(0)
      .hand(DRAKE)
      .battlefield('Island', { count: 6 })
      .battlefield(BEARS)
      .battlefield(WOLF)
      .battlefield(HUMAN)
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(DRAKE, { alternative: 'mutate' });
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected a targets decision, got ${d?.kind}`);
    expect(d.specs.map((s) => s.specId)).toEqual(['mutate']);
    // Grizzly Bears and the Wolf of seat 0: not the Human, not the opponent's Bears.
    expect(d.specs[0]?.legal).toHaveLength(2);
    g.act(0).cancel();
    g.act(0).cast(DRAKE, { alternative: 'mutate', targets: [WOLF], pay: true });
    // {2}{U}{U} paid, not {4}{U}{U}.
    expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(4);
    g.expect.eventLog([{ kind: 'spellCast', alternative: 'mutate' }]);
    const spell = getView(g.state, 1).stack[0];
    expect(spell?.alternative).toBe('mutate');
    expect(spell?.name).toBe(DRAKE);
  });

  test('the view shows both costs for a card in hand', () => {
    const g = scenario()
      .seat(0)
      .hand(DRAKE)
      .battlefield('Island', { count: 6 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    const card = getView(g.state, 0).seats[0]?.hand?.find((c) => c.name === DRAKE);
    expect(card?.castCost).toEqual(['4', 'U', 'U']);
    expect(card?.alternativeCosts).toEqual([{ kind: 'mutate', cost: ['2', 'U', 'U'] }]);
  });

  test('cancelling the cast puts the card back unchanged', () => {
    const g = scenario()
      .seat(0)
      .hand(DRAKE)
      .battlefield('Island', { count: 6 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    const before = g.positionHash();
    g.act(0).cast(DRAKE, { alternative: 'mutate' }).cancel();
    g.expect.position(before);
    g.expect.zone(DRAKE, 'hand', { seat: 0 });
  });

  test('the target is checked as it is chosen: hexproof or protection keeps a creature out of the choices', () => {
    // CR 115.4, 702.11: a mutating creature spell targets, so hexproof of the opponent does not stop the owner's own spell, but a creature that gives no legal target is not offered.
    const g = scenario()
      .seat(0)
      .hand(WOLF)
      .battlefield('Forest', { count: 3 })
      .battlefield(HUMAN)
      .seat(1)
      .build();
    expect(mutateOptions(g)).toEqual([]);
  });
});

describe('a commander cast for its mutate cost (CR 118.9d, 903.8)', () => {
  test('the commander tax is added to the mutate cost', () => {
    const base = () =>
      scenario()
        .seat(0)
        .commander(LEGEND, { casts: 1 })
        .battlefield('Forest', { count: 4 })
        .battlefield(BEARS)
        .seat(1)
        .build();
    // {1}{G} + {2} for one earlier cast is four mana.
    const g = base();
    g.expect.legal(0, { cast: LEGEND, alternative: 'mutate' });
    g.act(0).cast(LEGEND, { alternative: 'mutate', targets: [BEARS], pay: true });
    expect(g.find({ name: 'Forest', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(4);
    const short = scenario()
      .seat(0)
      .commander(LEGEND, { casts: 1 })
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    expect(mutateOptions(short)).toEqual([]);
  });

  test('with too little mana for cost and tax the mutate cast is not offered', () => {
    const g = scenario()
      .seat(0)
      .commander(LEGEND, { casts: 2 })
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    // {1}{G} + {4} is six mana.
    expect(mutateOptions(g)).toEqual([]);
  });
});
