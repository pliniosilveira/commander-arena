// "As this creature enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender" (Corrupted Shapeshifter):
// an `asEntersChoose` of `option` with `becomes`.
// Pins: CR 614.12a (the choice is made before it enters), CR 613.2a and 707.2 (the chosen form is a copiable effect of layer 1a: what copies the permanent gets it), CR 613.7 (a
// permanent that enters as a copy of it has the copied form and its own, the later one deciding power and toughness: the card's ruling of 2024-06-07), CR 208.2b (0/0 in every
// other zone). Cards are SYNTHETIC (src/cards/fixtures/synthetic-enters-become.ts, synthetic-ward.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const OOZE = 'SYNTHETIC Shifting Ooze';
const MIRROR = 'SYNTHETIC Mirror Ooze';
const SHIFT = 'SYNTHETIC Doppel Shift';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const FLYING = '3/3 creature with flying';
const VIGILANCE = '2/5 creature with vigilance';
const DEFENDER = '0/12 creature with defender';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');
const ISLANDS = ['Island', 'Island', 'Island', 'Island'] as const;

const game = (
  build: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 2,
) => {
  let b = build(
    scenario({ seats })
      .seat(0)
      .library(...LIBRARY),
  );
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library(...LIBRARY);
  return b.build();
};

describe('the card is valid', () => {
  test('the Ooze, and the shapes that are refused', () => {
    expect(validateCard(syntheticCard(OOZE))).toEqual([]);
    expect(validateCard(syntheticCard(MIRROR))).toEqual([]);
    const card = syntheticCard(OOZE);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const withChoice = (replacement: unknown) =>
      ({
        ...card,
        faces: [{ ...face, abilities: [{ kind: 'replacement', replacement }] }],
      }) as never;
    const form = { power: 1, toughness: 1, keywords: [] };
    // one form for each option
    expect(
      validateCard(
        withChoice({
          kind: 'asEntersChoose',
          what: 'option',
          options: ['a', 'b'],
          becomes: [form],
        }),
      ).length,
    ).toBeGreaterThan(0);
    // a whole power and toughness, and keywords a permanent can be given
    expect(
      validateCard(
        withChoice({
          kind: 'asEntersChoose',
          what: 'option',
          options: ['a', 'b'],
          becomes: [form, { power: -1, toughness: 1, keywords: [] }],
        }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(
        withChoice({
          kind: 'asEntersChoose',
          what: 'option',
          options: ['a', 'b'],
          becomes: [form, { power: 1, toughness: 1, keywords: [{ kind: 'notAKeyword' }] }],
        }),
      ).length,
    ).toBeGreaterThan(0);
    // only a choice among options becomes something
    expect(
      validateCard(withChoice({ kind: 'asEntersChoose', what: 'color', becomes: [form, form] }))
        .length,
    ).toBeGreaterThan(0);
    // without the choice, a printed '*' needs a characteristic-defining ability
    expect(
      validateCard({ ...card, faces: [{ ...face, abilities: [] }] } as never).length,
    ).toBeGreaterThan(0);
  });
});

describe('the choice as it enters', () => {
  test('the controller is asked, with the three forms, before it enters', () => {
    const g = game((b) => b.hand(OOZE).battlefield(...ISLANDS));
    g.act(0).cast(OOZE, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.options).toEqual([FLYING, VIGILANCE, DEFENDER]);
  });

  test.each([
    [FLYING, 3, 3, 'flying'],
    [VIGILANCE, 2, 5, 'vigilance'],
    [DEFENDER, 0, 12, 'defender'],
  ] as const)('%s', (option, power, toughness, keyword) => {
    const g = game((b) => b.hand(OOZE).battlefield(...ISLANDS));
    g.act(0).cast(OOZE, { pay: true });
    g.passAll();
    g.act(0).chooseOption(option);
    g.expect.zone(OOZE, 'battlefield', { seat: 0 });
    g.expect.pt(OOZE, power, toughness);
    g.expect.derived(OOZE, { types: ['creature'], subtypes: ['Ooze'], keywords: [keyword] });
    g.expect.invariants();
  });

  test('0/0 with no keyword in the hand and in the graveyard (CR 208.2b)', () => {
    const g = game((b) =>
      b
        .hand(OOZE)
        .battlefield(OOZE, { chosen: { option: FLYING } })
        .battlefield('Mountain')
        .hand(BOLT),
    );
    const inHand = { name: OOZE, zone: 'hand' } as const;
    const inPlay = { name: OOZE, zone: 'battlefield' } as const;
    const dead = { name: OOZE, zone: 'graveyard' } as const;
    g.expect.pt(inHand, 0, 0);
    g.expect.derived(inHand, { keywords: [] });
    g.expect.pt(inPlay, 3, 3);
    g.act(0).cast(BOLT, { targets: [inPlay], pay: true });
    g.passAll();
    g.expect.pt(dead, 0, 0);
    g.expect.derived(dead, { keywords: [] });
  });

  test('the form is the base: a -3/-3 or a +1/+1 counter applies on top of it', () => {
    const g = game((b) =>
      b.battlefield(OOZE, { chosen: { option: VIGILANCE }, counters: { '+1/+1': 1 } }),
    );
    g.expect.pt(OOZE, 3, 6);
  });
});

describe('copies (CR 707.2)', () => {
  test('a permanent that becomes a copy of it gets the chosen form', () => {
    const g = game((b) =>
      b
        .battlefield(OOZE, { chosen: { option: DEFENDER } })
        .battlefield(BEARS, 'Island', 'Island')
        .hand(SHIFT),
    );
    g.act(0).cast(SHIFT, {
      targets: [
        { name: BEARS, seat: 0 },
        { name: OOZE, seat: 0 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.pt(`${OOZE}[1]`, 0, 12);
    g.expect.derived(`${OOZE}[1]`, { subtypes: ['Ooze'], keywords: ['defender'] });
    g.expect.invariants();
  });

  test.each([
    [FLYING, 3, 3, ['defender', 'flying']],
    [DEFENDER, 0, 12, ['defender']],
  ] as const)(
    'one that enters as a copy of a 0/12 defender chooses %s: both effects, its own choice last',
    (option, power, toughness, keywords) => {
      const g = game((b) =>
        b
          .battlefield(OOZE, { chosen: { option: DEFENDER } })
          .hand(MIRROR)
          .battlefield(...ISLANDS),
      );
      g.act(0).cast(MIRROR, { pay: true });
      g.passAll();
      const d = g.state.pending;
      expect(d?.kind).toBe('choosePermanent');
      g.act(0).choosePermanents(OOZE);
      // CR 614.12a, 707.9: the copy has the Ooze's "as this creature enters" ability, so it asks too.
      expect(g.state.pending?.kind).toBe('chooseOption');
      g.act(0).chooseOption(option);
      g.expect.pt(`${OOZE}[1]`, power, toughness);
      g.expect.derived(`${OOZE}[1]`, { keywords: [...keywords] });
      // the original is unchanged
      g.expect.pt(`${OOZE}[0]`, 0, 12);
      g.expect.derived(`${OOZE}[0]`, { keywords: ['defender'] });
      g.expect.invariants();
    },
  );

  test('three seats: an opponent casts it, the choice is theirs and only their permanent changes', () => {
    const g = game(
      (b) =>
        b
          .at('precombatMain', { active: 1 })
          .seat(1)
          .hand(OOZE)
          .battlefield(...ISLANDS)
          .seat(2)
          .battlefield(OOZE, { chosen: { option: VIGILANCE } }),
      3,
    );
    g.act(1).cast(OOZE, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(FLYING);
    g.expect.pt({ name: OOZE, seat: 1 }, 3, 3);
    g.expect.pt({ name: OOZE, seat: 2 }, 2, 5);
    g.expect.invariants();
  });
});
