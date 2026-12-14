// Moira Brown, Guide Author: "When ~ enters, create a colorless Book Equipment artifact token named Wasteland Survival Guide with \"Equipped creature gets +1/+1 for each quest counter
// among permanents you control\" and equip {1}." and "Whenever you attack, put a quest counter on target nonland permanent you control." The Oracle lines are the real ones. Goes through
// the grammar (NO_OVERRIDES) and is played through applyAction.
// Pins: CR 111.4 (the token has the name the effect gives it), CR 702.6a (equip), CR 122.1, 613.4c (the bonus counts the quest counters on the permanents of its controller, one per counter,
// and follows each one put on afterwards), CR 701.3 (attach).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const GUIDE = 'Wasteland Survival Guide';

const MOIRA = parsed(
  'Moira Brown, Guide Author',
  'Legendary Creature — Human Citizen',
  'When ~ enters, create a colorless Book Equipment artifact token named Wasteland Survival Guide with "Equipped creature gets +1/+1 for each quest counter among permanents you control" and equip {1}.\nWhenever you attack, put a quest counter on target nonland permanent you control.',
  { manaCost: '{1}{R}{W}', power: '2', toughness: '3', colors: ['R', 'W'] },
);

/** `bears` quest counters on the Bears and `theirs` on a creature of the opponent, before Moira is cast. */
const game = (bears = 0, theirs = 0) => {
  const g = scenario()
    .define(MOIRA)
    .seat(0)
    .library(...LIBRARY)
    .hand(MOIRA.name)
    .battlefield(BEARS, { counters: { quest: bears } })
    .battlefield('Mountain', 'Plains', 'Plains', 'Plains', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Llanowar Elves', { counters: { quest: theirs } })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(MOIRA.name, { pay: true });
  g.passAll(); // the creature spell and its enters trigger
  return g;
};

describe('Moira Brown, Guide Author: the lowering', () => {
  test('is valid; the token is a Book Equipment with its equip ability and a bonus that counts quest counters', () => {
    expect(validateCard(MOIRA)).toEqual([]);
    expect(MOIRA.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield' },
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: GUIDE,
            types: ['artifact'],
            subtypes: ['Book', 'Equipment'],
            colors: [],
            abilities: [
              { kind: 'keyword', keyword: { kind: 'equip', cost: [{ symbols: ['1'] }] } },
              {
                kind: 'static',
                static: {
                  kind: 'modifyPt',
                  subject: { kind: 'attached' },
                  power: { kind: 'countersAmong', counter: 'quest' },
                  toughness: { kind: 'countersAmong', counter: 'quest' },
                },
              },
            ],
          },
        },
      },
    });
  });
});

describe('Moira Brown, Guide Author: the Wasteland Survival Guide (CR 702.6a, 613.4c)', () => {
  test('entering makes the Equipment, which gives nothing while no permanent has a quest counter', () => {
    const g = game();
    g.expect.zone(GUIDE, 'battlefield', { seat: 0, count: 1 });
    g.expect.derived(GUIDE, { subtypes: ['Book', 'Equipment'] });
    g.act(0).activate(GUIDE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(GUIDE, BEARS);
    g.expect.pt(BEARS, 2, 2);
  });

  test('attacking puts a quest counter on a nonland permanent, and the equipped creature gets +1/+1 for each', () => {
    const g = game();
    g.act(0).activate(GUIDE, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    g.act(0).chooseTargets(MOIRA.name);
    g.passAll();
    g.expect.counters(MOIRA.name, { quest: 1 });
    g.expect.pt(BEARS, 3, 3);
  });

  test('quest counters on any permanent of the controller count, one for each counter', () => {
    const g = game(2);
    g.act(0).activate(GUIDE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 4, 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    g.act(0).chooseTargets(MOIRA.name);
    g.passAll();
    g.expect.pt(BEARS, 5, 5);
    g.expect.invariants();
  });

  test('a quest counter on a permanent of an opponent does not count', () => {
    const g = game(0, 3);
    g.act(0).activate(GUIDE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 2, 2);
  });
});
