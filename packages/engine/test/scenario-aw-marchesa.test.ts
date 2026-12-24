// Marchesa, the Black Rose's two abilities for other creatures. Pins: CR 702.105a, 702.105b (Dethrone: given to a group by a static ability, each instance
// triggers separately; no trigger against a player with less life than another), CR 603.7 (a delayed triggered ability at the next end step), CR 400.7 (the
// card that returns is the one that died). The cards are SYNTHETIC, defined here with the abilities the parser reads from the real text.
import { describe, test } from 'vitest';
import { type PermanentOptions, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ROSE = 'SYNTHETIC Black Rose';
const THRONE_BEAR = 'SYNTHETIC Dethrone Bear';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

const rose = singleFaceCard({
  name: ROSE,
  manaCost: ['1', 'U', 'B', 'R'],
  supertypes: ['legendary'],
  types: ['creature'],
  colors: ['U', 'B', 'R'],
  colorIdentity: ['U', 'B', 'R'],
  power: 3,
  toughness: 3,
  oracleText:
    'Dethrone\nOther creatures you control have dethrone.\nWhenever a creature you control with a +1/+1 counter on it dies, return that card to the battlefield under your control at the beginning of the next end step.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'dethrone' } },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you' },
          other: true,
        },
        keyword: { kind: 'dethrone' },
      },
    },
    {
      kind: 'triggered',
      trigger: {
        kind: 'dies',
        what: { types: ['creature'], controller: 'you', hasCounter: '+1/+1' },
      },
      effect: {
        kind: 'delayedTrigger',
        at: { step: 'endStep', whose: 'each' },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'triggerCard' },
          to: 'battlefield',
          controller: 'you',
        },
      },
    },
  ],
});

const throneBear = singleFaceCard({
  name: THRONE_BEAR,
  manaCost: ['1', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'Dethrone',
  abilities: [{ kind: 'keyword', keyword: { kind: 'dethrone' } }],
});

/** Three seats, seat 0 with Marchesa and these creatures declaring attackers. */
function table(mine: readonly string[], lives: readonly [number, number, number] = [40, 40, 40]) {
  let b = scenario({ seats: 3 })
    .define(rose)
    .define(throneBear)
    .seat(0)
    .life(lives[0])
    .library(...LIBRARY)
    .battlefield(ROSE, ...mine);
  b = b
    .seat(1)
    .life(lives[1])
    .library(...LIBRARY);
  b = b
    .seat(2)
    .life(lives[2])
    .library(...LIBRARY);
  const g = b.build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

describe('other creatures you control have dethrone (CR 702.105a)', () => {
  test('a creature attacking the player with the most life gets a counter', () => {
    const g = table([BEARS], [20, 25, 40]);
    g.act(0).attack([BEARS], { player: 2 });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.counters(ROSE, {});
  });

  test('attacking a player with less life than another does nothing', () => {
    const g = table([BEARS], [20, 25, 40]);
    g.act(0).attack([BEARS], { player: 1 });
    g.passAll();
    g.expect.counters(BEARS, {});
  });

  test('a printed and a granted instance each trigger (CR 702.105b); she does not give herself a second one', () => {
    const g = table([THRONE_BEAR]);
    g.act(0).attack([THRONE_BEAR, ROSE], { player: 1 });
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters(THRONE_BEAR, { '+1/+1': 2 });
    g.expect.counters(ROSE, { '+1/+1': 1 });
  });
});

/** Seat 0 has Marchesa and a Bolt; the options are those of the creature the Bolt is to kill. */
function boltGame(target: string, options: PermanentOptions) {
  const mine = target === ROSE ? { ...options, damage: 1 } : {};
  const theirs = target === ROSE ? {} : options;
  return scenario({ seats: 3 })
    .define(rose)
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', 'Mountain')
    .battlefield(ROSE, mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, theirs)
    .seat(2)
    .library(...LIBRARY)
    .build();
}

describe('a creature of yours with a +1/+1 counter that dies comes back at the next end step', () => {
  test('a creature of an opponent that you control returns under your control', () => {
    const g = boltGame(BEARS, { controller: 0, counters: { '+1/+1': 1 } });
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters(BEARS, {});
  });

  test('a creature without a counter stays in the graveyard', () => {
    const g = boltGame(BEARS, { controller: 0 });
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('she returns herself (ruling: her own counter is enough)', () => {
    const g = boltGame(ROSE, { counters: { '+1/+1': 1 } });
    g.act(0).cast(BOLT, { targets: [ROSE], pay: true });
    g.passAll();
    g.expect.zone(ROSE, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(ROSE, 'battlefield', { seat: 0 });
  });
});
