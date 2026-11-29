// Blame Game deck, counting group: the opponents skipping extra turns and the list of events of one opponent, read from the wording of Trouble in Pairs (CR 614.10, 500.7, 603.2c, 508.1b,
// 121.1, 601.2i, 102.2). The card name starts with "SYNTHETIC"; the Oracle text is the real wording of the abilities.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 30 }, () => 'Island');
const NAME = 'SYNTHETIC Parsed Pairs';
const BEARS = 'Grizzly Bears';

const pairs = parsed(
  NAME,
  'Enchantment',
  'If an opponent would begin an extra turn, that player skips that turn instead.\nWhenever an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn, you draw a card.',
  { manaCost: '{2}{W}{W}', colors: ['W'] },
);

describe('the lowering', () => {
  test('the skip of extra turns is a static ability of the permanent', () => {
    expect(pairs.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'opponentsSkipExtraTurns' },
    });
  });

  test('the list is three triggered abilities that share the effect, for opponents', () => {
    const triggers = (pairs.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a.trigger] : [],
    );
    expect(triggers).toEqual([
      { kind: 'attackBatch', who: 'opponent', atLeast: 2, attackedYou: true },
      { kind: 'drawn', who: 'opponent', nth: 2 },
      expect.objectContaining({ kind: 'castSpell', by: 'opponent', nth: 2 }),
    ]);
  });
});

describe('"attacks you with two or more creatures" (CR 508.1b, 603.2c)', () => {
  const build = () =>
    scenario({ seats: 4 })
      .define(pairs)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, BEARS, BEARS)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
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

  test('two creatures, only one of them at you: nothing (the creatures counted attack you)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: `${BEARS}[0]`, target: { player: 0 } },
      { attacker: `${BEARS}[1]`, target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('three creatures, two at you and one at another player: draw once', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: `${BEARS}[0]`, target: { player: 0 } },
      { attacker: `${BEARS}[1]`, target: { player: 0 } },
      { attacker: `${BEARS}[2]`, target: { player: 3 } },
    ]);
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('"draws their second card each turn" and "casts their second spell each turn" (CR 121.1, 601.2i)', () => {
  const build = (hand: string[], active = 1, land = 'Island') => {
    const sixLands = Array.from({ length: 6 }, () => land);
    return scenario({ seats: 3 })
      .define(pairs)
      .seat(0)
      .library(...LIBRARY)
      .hand(...(active === 0 ? hand : []))
      .battlefield(NAME, ...(active === 0 ? sixLands : []))
      .seat(1)
      .library(...LIBRARY)
      .hand(...(active === 1 ? hand : []))
      .battlefield(...(active === 1 ? sixLands : ['Island']))
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active })
      .build();
  };

  test('an opponent drawing two cards makes the controller draw one, when the second is drawn', () => {
    const g = build(['Divination']);
    g.act(1).cast('Divination', { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('an opponent casting a second spell makes the controller draw one', () => {
    const g = build(['Lightning Bolt', 'Lightning Bolt'], 1, 'Mountain');
    g.act(1).cast(`Lightning Bolt[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
    g.expect.handSize(0, 0);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('the controller drawing and casting two itself does not trigger it', () => {
    const g = build(['Divination'], 0);
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });
});

describe('"If an opponent would begin an extra turn, that player skips that turn instead" (CR 614.10, 500.7)', () => {
  const build = (hand0: string[], hand1: string[]) =>
    scenario({ seats: 3 })
      .define(pairs)
      .seat(0)
      .library(...LIBRARY)
      .hand(...hand0)
      .battlefield(NAME, 'Island')
      .seat(1)
      .library(...LIBRARY)
      .hand(...hand1)
      .battlefield('Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();

  test('an extra turn of an opponent is skipped: the turn order goes on with the next player', () => {
    const g = build([], ['SYNTHETIC Time Lesson']);
    g.act(1).cast('SYNTHETIC Time Lesson', { pay: true });
    g.passAll();
    expect(g.state.extraTurns).toEqual([1]);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(2);
    expect(g.state.turn.extra).toBeUndefined();
    expect(g.state.extraTurns ?? []).toEqual([]);
  });

  test('the controller of the permanent takes its own extra turn', () => {
    const g = scenario({ seats: 3 })
      .define(pairs)
      .seat(0)
      .library(...LIBRARY)
      .hand('SYNTHETIC Time Lesson')
      .battlefield(NAME, 'Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('SYNTHETIC Time Lesson', { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    expect(g.state.turn.extra).toBe(true);
  });
});
