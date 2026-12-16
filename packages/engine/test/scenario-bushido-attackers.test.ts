// "~ has bushido X, where X is the number of attacking creatures." (the Fumiko the Lowblood shape, CR 702.45a, 107.3): the keyword `bushido` with `count: 'attackingCreatures'`.
// Pins: CR 702.45a (blocks or becomes blocked, +X/+X until end of turn), CR 107.3 (X is read as the ability resolves: the ruling says the bonus is calculated each time the bushido
// trigger resolves), CR 506.4 (an attacking creature is one declared as an attacker still in combat; every player's attackers count, so with several opponents all of them are
// counted), CR 702.45b (each instance triggers separately). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SAMURAI = 'SYNTHETIC Bushido Crowd Samurai';
const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = ['Island', 'Island', 'Island'] as const;

const card = (count: unknown, name = SAMURAI): CardDefinition =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: has bushido X, where X is the number of attacking creatures.',
    abilities: [{ kind: 'keyword', keyword: { kind: 'bushido', count } as never }],
  });

describe('validation', () => {
  test('attackingCreatures is a bushido count; other words and numbers below 1 are not', () => {
    expect(validateCard(card('attackingCreatures'))).toEqual([]);
    expect(validateCard(card(3))).toEqual([]);
    for (const bad of ['x', 'power', 0, -1, 1.5, null]) {
      expect(validateCard(card(bad)).length, String(bad)).toBeGreaterThan(0);
    }
  });
});

describe('bushido X for the number of attacking creatures (CR 702.45a, 107.3)', () => {
  const table = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats })
      .define(card('attackingCreatures'))
      .seat(0)
      .battlefield(BEARS, 'Giant Spider', 'Llanowar Elves')
      .library(...FILLER)
      .seat(1)
      .battlefield(SAMURAI)
      .library(...FILLER);
    for (let s = 2; s < seats; s += 1) b.seat(s as 2 | 3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('blocking: the blocker gets +X/+X for every attacking creature, of every opponent it is facing', () => {
    const g = table(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'Giant Spider', target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
      { attacker: 'Llanowar Elves', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: SAMURAI, attacker: 'Giant Spider' }]);
    g.expect.stack([`${SAMURAI} (ability)`]);
    g.passAll();
    // Three attacking creatures: 2/2 becomes 5/5.
    g.expect.pt(SAMURAI, 5, 5);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt(SAMURAI, 2, 2);
  });

  test('becoming blocked: the attacker gets +X/+X, X counting every attacker of the combat', () => {
    const g = scenario({ seats: 3 })
      .define(card('attackingCreatures'))
      .seat(0)
      .battlefield(SAMURAI, 'Llanowar Elves')
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: SAMURAI, target: { player: 1 } },
      { attacker: 'Llanowar Elves', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: SAMURAI }]);
    g.passAll();
    g.expect.pt(SAMURAI, 4, 4);
  });

  test('X is worked out as the trigger resolves: an attacker that leaves in response lowers it', () => {
    const g = scenario()
      .define(card('attackingCreatures'))
      .seat(0)
      .battlefield(BEARS, 'Giant Spider')
      .library(...FILLER)
      .seat(1)
      .battlefield(SAMURAI, 'Mountain')
      .hand('Lightning Bolt')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BEARS, 'Giant Spider']);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: SAMURAI, attacker: 'Giant Spider' }]);
    g.pass(0);
    g.act(1).cast('Lightning Bolt', { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // One attacker is left when the bushido trigger resolves: 2/2 becomes 3/3, not 4/4.
    g.expect.pt(SAMURAI, 3, 3);
  });

  test('with no attackers left the bonus is 0 (CR 107.1b)', () => {
    const g = scenario()
      .define(card('attackingCreatures'))
      .seat(0)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(1)
      .battlefield(SAMURAI, 'Mountain')
      .hand('Lightning Bolt')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BEARS]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: SAMURAI, attacker: BEARS }]);
    g.pass(0);
    g.act(1).cast('Lightning Bolt', { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(SAMURAI, 2, 2);
  });
});
