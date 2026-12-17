// "Whenever a nontoken creature you control enters, if you didn't cast it from your hand, ..." (Chainer, Nightmare Adept; CR 601.2a, 603.4, 400.7): the intervening "if" reads the permanent
// itself (`ObjectFilter.wasNotCastFromHand`, from `GameObject.castFrom`): a creature put onto the battlefield by an effect, or cast from another zone, is matched; one cast from a hand is not.
// The watcher and the reanimator are written here (not Oracle text); three seats, the watcher's owner is seat 0.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const WATCHER = singleFace({
  name: 'SYNTHETIC Not-From-Hand Watcher',
  manaCost: ['1', 'B'],
  types: ['enchantment'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    "Whenever a nontoken creature you control enters, if you didn't cast it from your hand, you gain 3 life.",
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['creature'], token: false, controller: 'you' },
      },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
      interveningIf: { kind: 'subjectMatches', filter: { wasNotCastFromHand: true } },
    },
  ],
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const table = (
  build: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
): ScenarioGame =>
  build(
    scenario({ seats: 3 })
      .define(WATCHER)
      .seat(0)
      .life(20)
      .battlefield(WATCHER.faces[0]?.name ?? '')
      .library(...FILLER),
  )
    .seat(1)
    .life(20)
    .library(...FILLER)
    .seat(2)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('wasNotCastFromHand', () => {
  test('cast from the hand: it does not match', () => {
    const g = table((b) => b.hand('Grizzly Bears').battlefield('Forest', { count: 2 }));
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.life(0, 20);
    expect(g.state.stack).toHaveLength(0);
  });

  test('cast from the command zone: it matches (CR 903.8)', () => {
    const g = table((b) => b.commander('Grizzly Bears').battlefield('Forest', { count: 2 }));
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.life(0, 23);
  });

  test('a creature of an opponent does not match the "you control"', () => {
    const g = scenario({ seats: 3 })
      .define(WATCHER)
      .seat(0)
      .life(20)
      .battlefield(WATCHER.faces[0]?.name ?? '')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .commander('Grizzly Bears')
      .battlefield('Forest', { count: 2 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.act(1).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.life(0, 20);
    g.expect.life(1, 20);
  });
});
