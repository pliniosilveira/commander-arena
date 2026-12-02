// Fabricate given by a static ability (Creative Energy deck, issue 114: Cayth, Famed Mechanist): "Other nontoken creatures you control have fabricate 1." The keyword is
// granted in layer 6 (CR 613.1f) and its enters trigger looks at the permanent as it is on the battlefield (CR 603.6a, 603.10a), so a creature that enters while the
// grant applies triggers; each instance triggers separately (CR 702.123b). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const GRANTOR = 'SYNTHETIC Fabricate Mechanist';
const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const grantor: CardDefinition = singleFace({
  name: GRANTOR,
  manaCost: ['1', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Other nontoken creatures you control have fabricate 1.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], token: false, controller: 'you' },
          other: true,
        },
        keyword: { kind: 'fabricate', count: 1 },
      },
    },
  ],
});

const board = (grantors = 1) =>
  scenario({ seats: 3 })
    .define(grantor)
    .seat(0)
    .library(...LIBRARY)
    .hand(BEARS)
    .battlefield(...Array.from({ length: grantors }, () => GRANTOR), 'Forest', 'Forest')
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('fabricate granted by a static ability (CR 702.123a, 613.1f)', () => {
  test('the card is valid', () => {
    expect(validateCard(grantor)).toEqual([]);
  });

  test('the other creature has the keyword; the grantor does not', () => {
    const g = scenario()
      .define(grantor)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(GRANTOR, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived(BEARS, { keywords: ['fabricate'] });
    const own = g.view(0).battlefield.find((o) => o.name === GRANTOR);
    expect(own?.keywords ?? []).not.toContain('fabricate');
  });

  test('a creature cast while the grant applies triggers; accepting puts a +1/+1 counter on it', () => {
    const g = board();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.zone('Servo', 'battlefield', { count: 0 });
  });

  test('declining creates a 1/1 Servo, which as a token does not trigger again', () => {
    const g = board();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Servo', 'battlefield', { count: 1 });
    g.expect.counters(BEARS, {});
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('two grantors give two instances, each triggering separately (CR 702.123b)', () => {
    const g = board(2);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
  });
});
