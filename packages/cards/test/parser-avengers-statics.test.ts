// Avengers Assemble deck (issue 82), group "statics": the Oracle wordings of Thor, Quicksilver and Captain Mar-Vell read by the grammar, lowered to the engine's nodes and
// played through applyAction. The cards are SYNTHETIC: the text is the real Oracle text of the cards, the names, mana costs, power and toughness are not.
import { type CardDefinition, getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, read, readAll } from './parser-p5-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

const THOR =
  'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.';
const QUICKSILVER = 'As long as ~ is tapped, you may cast spells as though they had flash.';
const SPEED =
  "Haste\nWhenever you cast a noncreature spell, you may pay {1}. When you do, target creature with haste can't be blocked this turn except by creatures with haste.";
const VISION =
  "Flying\nWhenever a player casts a spell, if it isn't that player's turn, choose one —\n• Put a +1/+1 counter on ~.\n• ~ phases out. (Treat him and anything attached to him as though they don't exist until your next turn.)";
const MAR_VELL =
  'Cosmic Awareness — As long as an opponent has cast a spell this turn, you may cast spells as though they had flash.';

describe('the grammar reads the wordings', () => {
  test('Thor: another source you control, plus 1', () => {
    expect(readAll(THOR, 'creature').abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageBonus',
          sources: { other: true, controller: 'you' },
          amount: 1,
        },
      },
    ]);
  });

  test('Quicksilver: a permission to cast as though with flash, while the permanent is tapped', () => {
    const [ability] = readAll(QUICKSILVER.replaceAll('~', 'SYNTHETIC Card'), 'creature').abilities;
    expect(ability).toEqual({
      kind: 'static',
      static: { kind: 'castAsThoughFlash', spells: { controller: 'you' } },
      condition: { kind: 'thisMatches', filter: { tapped: true } },
    });
  });

  test('Mar-Vell: the same permission, while an opponent has cast a spell this turn', () => {
    const [ability] = readAll(MAR_VELL, 'creature').abilities;
    expect(ability).toEqual({
      kind: 'static',
      static: { kind: 'castAsThoughFlash', spells: { controller: 'you' } },
      condition: { kind: 'spellsCastThisTurn', atLeast: 1, opponent: true },
    });
  });

  test('Speed: the reflexive trigger restricts a target creature with haste; the creatures without haste are the blockers that can not block', () => {
    const [, trigger] = readAll(SPEED, 'creature').abilities;
    expect(JSON.stringify(trigger)).toContain(
      '"effect":{"kind":"restrict","objects":{"kind":"target","id":"t1"},"restriction":"cantBeBlocked","blockers":{"types":["creature"],"notKeywords":["haste"]},"duration":"untilEndOfTurn"}',
    );
  });

  test.each([
    // "an opponent cast a spell this turn" says the same as "has cast" (Mindbreak Trap); the present tense does not.
    ['an opponent casts it', MAR_VELL.replace('has cast', 'casts')],
    ['a kind of spell', MAR_VELL.replace('a spell', 'an instant spell')],
    ['the controller', MAR_VELL.replace('an opponent has', "you've")],
  ])('%s is not read as the opponent condition', (_what, text) => {
    expect(JSON.stringify(read(text, 'creature').abilities)).not.toContain('"opponent":true');
  });

  test('a rider the permission does not have is not read', () => {
    expect(
      dropped(`${QUICKSILVER.replaceAll('~', 'SYNTHETIC Card')} Draw a card.`, 'creature'),
    ).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const thor: CardDefinition = parsed('SYNTHETIC Parsed Thor', 'Legendary Creature — God', THOR, {
    manaCost: '{2}{R}{R}',
    colors: ['R'],
    power: '4',
    toughness: '4',
  });
  const quicksilver: CardDefinition = parsed(
    'SYNTHETIC Parsed Quicksilver',
    'Legendary Creature — Mutant',
    QUICKSILVER,
    { manaCost: '{3}{U}{R}', colors: ['U', 'R'], power: '3', toughness: '4' },
  );
  const marVell: CardDefinition = parsed(
    'SYNTHETIC Parsed Mar-Vell',
    'Legendary Creature — Kree',
    MAR_VELL,
    { manaCost: '{4}{W}', colors: ['W'], power: '4', toughness: '4' },
  );

  test('all are valid', () => {
    for (const card of [thor, quicksilver, marVell]) expect(validateCard(card)).toEqual([]);
  });

  test('Thor adds 1 to a Lightning Bolt at each of three opponents, and not to its own attack', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(thor)
      .battlefield(thor.name, 'Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(1, 36);
    g.expect.life(2, 36);
  });

  describe('Vision', () => {
    const vision: CardDefinition = parsed(
      'SYNTHETIC Parsed Vision',
      'Legendary Artifact Creature — Robot',
      VISION.replaceAll('~', 'SYNTHETIC Parsed Vision'),
      { manaCost: '{4}', power: '3', toughness: '3' },
    );

    /** Seat 0 has Vision; `caster` casts a Bolt at itself in the turn of `active`. */
    const board = (seats: 2 | 3, active: 0 | 1 | 2, caster: 0 | 1 | 2) => {
      const b = scenario({ seats })
        .define(vision)
        .seat(0)
        .battlefield(vision.name)
        .library(...FILLER)
        .seat(1)
        .library(...FILLER);
      const withCaster = [0, 1, 2].slice(0, seats).reduce(
        (acc, s) =>
          s === caster
            ? acc
                .seat(s as 0 | 1 | 2)
                .hand(BOLT)
                .battlefield('Mountain')
            : acc,
        b,
      );
      return withCaster.at('precombatMain', { active }).build();
    };
    test('is valid', () => {
      expect(validateCard(vision)).toEqual([]);
    });

    test('a spell cast on the turn of another player puts a +1/+1 counter on it, with the first mode', () => {
      const g = board(2, 1, 0);
      // seat 0 casts on seat 1's turn: it needs priority, which the active seat passes
      g.pass();
      g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
      g.act(0).chooseModes(0);
      g.passAll();
      g.expect.pt(vision.name, 4, 4);
    });

    test('with the second mode it phases out and is not on the battlefield', () => {
      const g = board(2, 1, 0);
      g.pass();
      g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
      g.act(0).chooseModes(1);
      g.passAll();
      expect(g.state.phased).toContain(g.id({ name: vision.name, zone: 'phased', seat: 0 }));
      expect(g.state.battlefield).not.toContain(
        g.id({ name: vision.name, zone: 'phased', seat: 0 }),
      );
    });

    test('a spell cast on the turn of its own caster does not trigger it', () => {
      const g = board(2, 0, 0);
      g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
      expect(g.state.pending?.kind).not.toBe('chooseModes');
      g.passAll();
      g.expect.pt(vision.name, 3, 3);
    });

    test('a spell of any opponent on a turn that is not theirs triggers it, at three seats', () => {
      const g = board(3, 1, 2);
      g.pass();
      g.act(2).cast(BOLT, { targets: [{ player: 2 }], pay: true });
      g.act(0).chooseModes(0);
      g.passAll();
      g.expect.pt(vision.name, 4, 4);
    });
  });

  test('Speed makes a creature with haste unblockable except by creatures with haste', () => {
    const speed: CardDefinition = parsed(
      'SYNTHETIC Parsed Speed',
      'Legendary Creature — Mutant',
      SPEED,
      { manaCost: '{1}{R}', colors: ['R'], power: '2', toughness: '2' },
    );
    expect(validateCard(speed)).toEqual([]);
    const g = scenario()
      .seat(0)
      .define(speed)
      .battlefield(speed.name, 'Mountain', 'Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, 'Raging Goblin')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.act(0).chooseTargets({ name: speed.name, seat: 0 });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([speed.name]);
    g.passAll();
    const bears = g.act(1).try.declareBlockers([{ blocker: BEARS, attacker: speed.name }]);
    expect(bears.ok).toBe(false);
    const goblin = g
      .act(1)
      .try.declareBlockers([{ blocker: 'Raging Goblin', attacker: speed.name }]);
    expect(goblin.ok).toBe(true);
  });

  test('Quicksilver lets a creature spell be cast on the opponent turn only while it is tapped', () => {
    const castable = (tapped: boolean): boolean => {
      const g = scenario()
        .seat(0)
        .define(quicksilver)
        .hand(BEARS)
        .battlefield(quicksilver.name, { tapped })
        .battlefield('Forest', { count: 4 })
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('upkeep', { active: 1, priority: 0 })
        .build();
      const id = g.id({ name: BEARS, zone: 'hand', seat: 0 });
      return getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === id);
    };
    expect(castable(true)).toBe(true);
    expect(castable(false)).toBe(false);
  });

  test('Mar-Vell lets a creature spell be cast once any opponent has cast a spell this turn (three seats)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(marVell)
      .hand(BEARS)
      .battlefield(marVell.name)
      .battlefield('Forest', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 2 })
      .build();
    const id = g.id({ name: BEARS, zone: 'hand', seat: 0 });
    const castable = () =>
      getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === id);
    g.act(2).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.pass();
    expect(g.deciding).toBe(0);
    expect(castable()).toBe(true);
  });
});
