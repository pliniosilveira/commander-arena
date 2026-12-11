// Wakanda Forever deck, group C (prevention, combat and counters): the words of Everett K. Ross, Hapless Attache; the lowering and the engine of each. The card names start with
// "SYNTHETIC"; the Oracle text is the real wording of the abilities.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 30 }, () => 'Island');
const BEARS = 'Grizzly Bears';

describe('Everett K. Ross: "Whenever an opponent attacks you with two or more creatures, draw a card." (CR 508.1b, 603.2)', () => {
  const NAME = 'SYNTHETIC Parsed Attache';
  const attache = parsed(
    NAME,
    'Legendary Creature — Human Advisor',
    'Commander creatures you control get +1/+1 and have lifelink.\nWhenever an opponent attacks you with two or more creatures, draw a card.',
    { manaCost: '{1}{W}{U}', colors: ['W', 'U'], power: '2', toughness: '3' },
  );

  test('the lowering is the attack batch of an opponent at you, two or more creatures', () => {
    const triggers = (attache.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a.trigger] : [],
    );
    expect(triggers).toEqual([
      { kind: 'attackBatch', who: 'opponent', atLeast: 2, attackedYou: true },
    ]);
  });

  const build = () =>
    scenario({ seats: 3 })
      .define(attache)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, BEARS)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, BEARS)
      .at('precombatMain', { active: 1 })
      .build();

  test('two creatures attacking you: draw a card', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([`${BEARS}[0]`, `${BEARS}[1]`], { player: 0 });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('one creature attacking you: nothing', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([`${BEARS}[0]`], { player: 0 });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('two creatures attacking another player: nothing (more than two seats)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([`${BEARS}[0]`, `${BEARS}[1]`], { player: 2 });
    g.passAll();
    g.expect.handSize(0, 0);
  });
});

describe('Fleecemane Lion: "As long as this creature is monstrous, it has hexproof and indestructible." (CR 701.37, 611.3a)', () => {
  const NAME = 'SYNTHETIC Parsed Lion';
  const lion = parsed(
    NAME,
    'Creature — Cat',
    '{3}{G}{W}: Monstrosity 1. (If this creature isn’t monstrous, put a +1/+1 counter on it and it becomes monstrous.)\nAs long as ~ is monstrous, it has hexproof and indestructible.',
    { manaCost: '{G}{W}', colors: ['G', 'W'], power: '3', toughness: '3' },
  );

  test('the lowering is two grants of the permanent itself, each with the condition', () => {
    const statics = (lion.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'static' ? [a] : [],
    );
    expect(statics).toEqual([
      {
        kind: 'static',
        static: { kind: 'grantKeyword', subject: { kind: 'this' }, keyword: { kind: 'hexproof' } },
        condition: { kind: 'thisMonstrous' },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'this' },
          keyword: { kind: 'indestructible' },
        },
        condition: { kind: 'thisMonstrous' },
      },
    ]);
  });

  const build = () =>
    scenario({ seats: 2 })
      .define(lion)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME, 'Forest', 'Forest', 'Forest', 'Forest', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('before monstrosity it has neither; once monstrous it has both (CR 701.37b)', () => {
    const g = build();
    g.expect.derived(NAME, { keywords: [] });
    g.expect.pt(NAME, 3, 3);
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.pt(NAME, 4, 4);
    g.expect.derived(NAME, { keywords: ['hexproof', 'indestructible'] });
  });
});

describe('Panther Habit: "If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it." (CR 615.1, 615.5, 122.6)', () => {
  const NAME = 'SYNTHETIC Parsed Habit';
  const habit = parsed(
    NAME,
    'Artifact — Equipment',
    'If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it.\nEquip {2}',
    { manaCost: '{2}' },
  );

  test('the lowering is the prevention of the attached permanent with the counters', () => {
    expect(habit.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'preventDamageToThis',
        subject: { kind: 'attached' },
        scope: 'all',
        countersPrevented: '+1/+1',
      },
    });
  });

  const build = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(habit)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(NAME, { attachedTo: 'host' });
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2)
        .library(...LIBRARY)
        .hand('Lightning Bolt')
        .battlefield('Mountain');
    }
    return b.at('precombatMain', { active: 1 }).build();
  };

  test('damage to the equipped creature is prevented and it gets that many counters', () => {
    const g = build();
    g.act(1).cast('Lightning Bolt', { targets: ['host'], pay: true });
    g.passAll();
    g.expect.damage('host', 0);
    g.expect.counters('host', { '+1/+1': 3 });
    g.expect.pt('host', 5, 5);
    g.expect.noEvent({ kind: 'creatureDied' });
  });

  test('combat damage to the equipped creature is prevented too, with counters for it (CR 120.2)', () => {
    const g = scenario({ seats: 2 })
      .define(habit)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(NAME, { attachedTo: 'host' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'attacker' })
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(['attacker'], { player: 0 });
    g.passAll();
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: 'host', attacker: 'attacker' }]);
    g.advanceTo('endOfCombat');
    g.expect.damage('host', 0);
    g.expect.counters('host', { '+1/+1': 2 });
  });

  test('damage to a creature that is not equipped is dealt as usual', () => {
    const g = scenario({ seats: 2 })
      .define(habit)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(BEARS, { label: 'other' })
      .battlefield(NAME, { attachedTo: 'host' })
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['other'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    g.expect.counters('host', {});
  });

  test('the equipment unattached prevents nothing', () => {
    const g = scenario({ seats: 2 })
      .define(habit)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['host'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
  });

  test('works with three seats: the damage of any opponent is prevented', () => {
    const g = build(3);
    g.act(1).cast('Lightning Bolt', { targets: ['host'], pay: true });
    g.passAll();
    g.expect.counters('host', { '+1/+1': 3 });
  });
});

describe('Storm: "Whenever a creature with flying attacks you, ~ deals damage equal to her power to that creature." (CR 120.3, 603.2, 508.1b)', () => {
  const NAME = 'SYNTHETIC Parsed Storm';
  const storm = parsed(
    NAME,
    'Legendary Creature — Mutant Noble Hero',
    'Flying\nWhenever ~ attacks, until end of turn, another target attacking creature gains flying and gets +X/+0, where X is ~’s power.\nWhenever a creature with flying attacks you, ~ deals damage equal to her power to that creature.',
    { manaCost: '{2}{W}{W}', colors: ['W'], power: '4', toughness: '4' },
  );

  test('the lowering is the damage of this permanent’s power to the attacking creature', () => {
    const triggered = (storm.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a] : [],
    );
    expect(triggered[1]?.trigger).toEqual({
      kind: 'attacks',
      what: { types: ['creature'], keywords: ['flying'] },
      at: 'you',
    });
    expect(triggered[1]?.effect).toEqual({
      kind: 'dealDamage',
      amount: { kind: 'powerOf', of: { kind: 'this' } },
      to: { kind: 'triggerSubject' },
    });
  });

  const build = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(storm)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME);
    b = b
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', BEARS);
    if (seats === 3) b = b.seat(2).library(...LIBRARY);
    return b.at('precombatMain', { active: 1 }).build();
  };

  test('a flying creature attacking you is dealt damage equal to her power', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(['Serra Angel'], { player: 0 });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard');
  });

  test('a creature without flying attacking you is not dealt damage', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([BEARS], { player: 0 });
    g.passAll();
    g.expect.damage(BEARS, 0);
    g.expect.zone(BEARS, 'battlefield');
  });

  test('a flying creature attacking another player is not dealt damage (CR 508.1b)', () => {
    const g = build(3);
    g.advanceTo('declareAttackers');
    g.act(1).attack(['Serra Angel'], { player: 2 });
    g.passAll();
    g.expect.damage('Serra Angel', 0);
    g.expect.zone('Serra Angel', 'battlefield');
  });
});
