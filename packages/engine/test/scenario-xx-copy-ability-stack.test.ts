// Copying an activated or triggered ability on the stack (CR 707.10, 707.10c, 113.7a, 603.4): `copySpell` of a target ability ("Copy target activated or triggered ability you control",
// "Copy target triggered ability you control", "Copy target permanent spell you control") and the `activatesAbility` trigger with `sacrificedAsCost` ("if one or more permanents were
// sacrificed to activate it").
// Pins: CR 707.10 (a copy of an ability has the choices of the original, is controlled by who puts it on the stack and is not activated), 707.10c (new targets, any may stay),
// 707.10f (a copy of a permanent spell becomes a token as it resolves), 602.2b and 118.3 (the sacrifice in the cost of an ability), 605.3a (a mana ability's own cost is not a cost
// of the ability the mana pays for), 603.4 (the "if" about the event), 113.7a (an ability on the stack is independent of its source).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-copy-ability.ts) or real fixtures (Grizzly Bears, Mountain).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ECHO = 'SYNTHETIC Sacrifice Echo'; // whenever you activate an ability of an artifact or creature, if permanents were sacrificed to activate it, you may copy it
const ENGINE = 'SYNTHETIC Echo Engine'; // {2},{T}: copy target activated or triggered ability you control; {4},{T}: copy target permanent spell you control
const ROD = 'SYNTHETIC Echo Rod'; // {2},{T}: copy target triggered ability you control
const ALTAR = 'SYNTHETIC Copy-Ability Altar'; // {1}, sacrifice a creature: 2 damage to target player
const PRICK = 'SYNTHETIC Prick Rod'; // {1},{T}: 1 damage to target player
const IDOL = 'SYNTHETIC Spent Idol'; // {T}, sacrifice: add {C}{C}
const SCOUT = 'SYNTHETIC Needling Scout'; // when it enters: 1 damage to target player
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');

/** The object on top of the stack (an ability has no name of its own to look it up by). */
const top = (g: { readonly state: { readonly stack: readonly string[] } }): string =>
  g.state.stack.at(-1) ?? '';

describe('the cards are valid', () => {
  test.each([ECHO, ENGINE, ROD, ALTAR, PRICK, IDOL, SCOUT])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('sacrificedAsCost is true when present', () => {
    const base = syntheticCard(ECHO);
    const face = base.faces[0];
    const ability = face?.abilities[0];
    if (face === undefined || ability === undefined) throw new Error('no ability');
    const withFlag = (flag: unknown) => ({
      ...base,
      faces: [
        {
          ...face,
          abilities: [
            {
              ...ability,
              trigger: { kind: 'activatesAbility', who: 'you', sacrificedAsCost: flag },
            },
          ],
        },
      ],
    });
    expect(validateCard(withFlag(true) as never)).toEqual([]);
    expect(validateCard(withFlag(false) as never).length).toBeGreaterThan(0);
  });
});

describe('"if one or more permanents were sacrificed to activate it, you may copy that ability" (the trigger)', () => {
  const board = (lands = 1) =>
    scenario({ seats: 4 })
      .define(syntheticCard(ECHO))
      .define(syntheticCard(ALTAR))
      .define(syntheticCard(PRICK))
      .define(syntheticCard(IDOL))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ECHO, ALTAR, PRICK, IDOL, BEARS, ...Array.from({ length: lands }, () => 'Swamp'))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a sacrifice paid for the ability triggers it; the copy may take a new target among three opponents (CR 707.10c)', () => {
    const g = board();
    const mark = g.mark();
    g.act(0).activate(ALTAR, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents(BEARS);
    g.expect.stack([`${ECHO} (ability)`, `${ALTAR} (ability)`]);
    g.pass();
    g.pass();
    g.pass();
    g.pass();
    g.act(0).accept();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 3 });
    g.expect.stack([`${ALTAR} (ability)`, `${ALTAR} (ability)`]);
    const events = g.eventsSince(mark);
    expect(events.filter((e) => e.kind === 'spellCopied')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'abilityActivated')).toHaveLength(1); // the copy is not activated
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(3, 38);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('the copy may keep the target of the original', () => {
    const g = board();
    g.act(0).activate(ALTAR, { targets: [{ player: 2 }], pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 36);
  });

  test('declining the "may" makes no copy', () => {
    const g = board();
    g.act(0).activate(ALTAR, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.act(0).decline();
    g.expect.stack([`${ALTAR} (ability)`]);
    g.passAll();
    g.expect.life(1, 38);
  });

  test('an ability with no sacrifice in its cost does not trigger it', () => {
    const g = board(1);
    g.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([`${PRICK} (ability)`]);
  });

  test('a permanent sacrificed for mana (a mana ability of its own) is no cost of the ability it pays for (ruling 2022-10-14)', () => {
    const g = board(0);
    g.act(0)
      .activate(PRICK, { targets: [{ player: 1 }] })
      .payManual([IDOL]);
    g.expect.stack([`${PRICK} (ability)`]);
    g.expect.zone(IDOL, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('an opponent activating an ability with a sacrifice does not trigger it', () => {
    const g = scenario()
      .define(syntheticCard(ECHO))
      .define(syntheticCard(ALTAR))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ECHO)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ALTAR, BEARS, 'Swamp')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).activate(ALTAR, { targets: [{ player: 0 }], pay: true });
    g.expect.stack([`${ALTAR} (ability)`]);
  });
});

describe('"Copy target activated or triggered ability you control. You may choose new targets for the copy."', () => {
  const board = () =>
    scenario({ seats: 4 })
      .define(syntheticCard(ENGINE))
      .define(syntheticCard(PRICK))
      .define(syntheticCard(SCOUT))
      .seat(0)
      .library(...LIBRARY)
      .hand(SCOUT)
      .battlefield(ENGINE, PRICK, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it copies an activated ability of the controller, which may be aimed anew', () => {
    const g = board();
    g.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(ENGINE, { targets: [top(g)], pay: true });
    g.expect.stack([`${ENGINE} (ability)`, `${PRICK} (ability)`]);
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.expect.stack([`${PRICK} (ability)`, `${PRICK} (ability)`]);
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('it copies a triggered ability of the controller (CR 603.3)', () => {
    const g = board();
    g.act(0).cast(SCOUT, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.expect.stack([`${SCOUT} (ability)`]);
    g.act(0).activate(ENGINE, { targets: [top(g)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(3, 39);
    g.expect.invariants();
  });

  test('an opponent’s ability is no target of "you control"', () => {
    const g = scenario()
      .define(syntheticCard(ENGINE))
      .define(syntheticCard(PRICK))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ENGINE, 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(PRICK, 'Swamp')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).activate(PRICK, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    expect(() => g.act(0).activate(ENGINE, { targets: [top(g)], pay: true })).toThrow();
    g.expect.stack([`${PRICK} (ability)`]);
  });

  test('it cannot target its own ability: with nothing else on the stack it cannot be activated', () => {
    const g = board();
    expect(() => g.act(0).activate(ENGINE, { pay: true })).toThrow();
  });
});

describe('"Copy target triggered ability you control." (a triggered ability only)', () => {
  const board = () =>
    scenario({ seats: 4 })
      .define(syntheticCard(ROD))
      .define(syntheticCard(PRICK))
      .define(syntheticCard(SCOUT))
      .seat(0)
      .library(...LIBRARY)
      .hand(SCOUT)
      .battlefield(ROD, PRICK, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it copies a triggered ability', () => {
    const g = board();
    g.act(0).cast(SCOUT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(ROD, { targets: [top(g)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 38);
  });

  test('an activated ability is not a legal target', () => {
    const g = board();
    g.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    expect(() => g.act(0).activate(ROD, { targets: [top(g)], pay: true })).toThrow();
  });
});

describe('"Copy target permanent spell you control."', () => {
  test('the copy of a permanent spell becomes a token as it resolves (CR 707.10f)', () => {
    const g = scenario()
      .define(syntheticCard(ENGINE))
      .seat(0)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(ENGINE, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.act(0).activate(ENGINE, {
      ability: 1,
      targets: [top(g)],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });
});
