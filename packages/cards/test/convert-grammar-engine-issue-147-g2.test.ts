// Issue 147 (Raining Cats and Dogs), group G2: Komainu Battle Armor, Marisi, Breaker of the Coil and Kitt Kanto, Mayhem Diva, read from their real Oracle wording by the grammar alone
// (no override) and run by the engine through applyAction. Every card name starts with "SYNTHETIC".
// Pins: CR 701.15a and 701.15b (goad: attacks each combat if able and attacks a player other than the goader if able, until the goader's next turn), CR 510.2 and 603.2c (combat damage
// to a player triggers once for each source), CR 301.5 (an Equipment is attached to another permanent), CR 101.2 and 500.1 (a restriction on casting during the combat phase), CR 603.12
// (a reflexive triggered ability), CR 701.26a and 608.2d (tap creatures you choose), CR 115.1 (targets), CR 107.1 and 613.4c (the +2/+2).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

/** The creatures the declare attackers decision says must attack (CR 701.15b), as the ids of the named cards, sorted. */
function mustAttack(g: ScenarioGame): string[] {
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`expected attackers, got ${d?.kind}`);
  return [...d.mustAttack].map(String).sort();
}

/** The ids of the named cards, sorted as `mustAttack` is. */
const ids = (g: ScenarioGame, ...names: string[]): string[] =>
  names.map((n) => String(g.id(n))).sort();

const KOMAINU = parsed(
  'SYNTHETIC Komainu Battle Armor',
  'Artifact Creature — Equipment Dog',
  "Menace\nEquipped creature gets +2/+2 and has menace.\nWhenever ~ or equipped creature deals combat damage to a player, goad each creature that player controls.\nReconfigure {4} ({4}: Attach to target creature you control; or unattach from a creature. Reconfigure only as a sorcery. While attached, this isn't a creature.)",
  { manaCost: '{3}{W}', power: '3', toughness: '3', colors: ['W'] },
);

const MARISI = parsed(
  'SYNTHETIC Marisi, Breaker of the Coil',
  'Legendary Creature — Human Warrior',
  "Your opponents can't cast spells during combat.\nWhenever a creature you control deals combat damage to a player, goad each creature that player controls. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)",
  { manaCost: '{R}{G}{W}', power: '4', toughness: '4', colors: ['R', 'G', 'W'] },
);

const KITT = parsed(
  'SYNTHETIC Kitt Kanto, Mayhem Diva',
  'Legendary Creature — Cat Bard',
  "When ~ enters, create a 1/1 green and white Citizen creature token.\nAt the beginning of combat on each player's turn, you may tap two untapped creatures you control. When you do, target creature that player controls gets +2/+2 and gains trample until end of turn. Goad that creature.",
  { manaCost: '{2}{R}{G}{W}', power: '3', toughness: '3', colors: ['R', 'G', 'W'] },
);

describe('the cards are valid', () => {
  test.each([KOMAINU, MARISI, KITT])('$name', (card: CardDefinition) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('Komainu: one combat damage trigger for the Equipment itself and one for the equipped creature', () => {
    const triggers = KOMAINU.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [];
    expect(triggers).toHaveLength(2);
    expect(triggers.map((t) => (t.kind === 'triggered' ? t.trigger.kind : null))).toEqual([
      'dealsCombatDamage',
      'dealsCombatDamage',
    ]);
  });

  test('Marisi: the restriction is a static ability of the combat phase only', () => {
    expect(MARISI.faces[0]?.abilities[0]).toMatchObject({
      kind: 'static',
      static: { kind: 'opponentsCantCastSpells', during: 'combat' },
    });
  });
});

describe('Komainu Battle Armor: goad each creature of the player it damaged', () => {
  const start = (equipped: boolean) =>
    scenario({ seats: 3 })
      .define(KOMAINU)
      .seat(0)
      .battlefield(BEARS)
      .battlefield(KOMAINU.name, equipped ? { attachedTo: BEARS } : {})
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Giant Spider', 'Serra Angel')
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Llanowar Elves')
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  /** The creature attacks seat 1, is unblocked and deals its damage; the trigger resolves. */
  const hit = (g: ScenarioGame, attacker: string) => {
    g.playCombat({ attack: [{ attacker, target: { player: 1 } }], until: 'combatDamage' });
    g.expect.stack([`${KOMAINU.name} (ability)`]);
    g.passAll();
  };

  test('equipped: the equipped creature deals combat damage, so each creature of that player is goaded (CR 701.15a)', () => {
    const g = start(true);
    g.expect.pt(BEARS, 4, 4);
    hit(g, BEARS);
    g.expect.life(1, 36);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.expect.step('declareAttackers', { active: 1 });
    expect(mustAttack(g)).toEqual(ids(g, 'Giant Spider', 'Serra Angel'));
  });

  test('it is the creature of the damaged player only: a third player’s creature is not goaded', () => {
    const g = start(true);
    hit(g, BEARS);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    expect(mustAttack(g)).not.toContain(String(g.id('Llanowar Elves')));
  });

  test('not attached: the Equipment is a creature, and when it deals combat damage it triggers too', () => {
    const g = start(false);
    g.expect.derived(KOMAINU.name, { types: ['artifact', 'creature'] });
    g.advanceTo('precombatMain');
    // Summoning sickness is not a rule of this test: the Equipment is on the battlefield since an earlier turn.
    hit(g, KOMAINU.name);
    g.expect.life(1, 37);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    expect(mustAttack(g)).toEqual(ids(g, 'Giant Spider', 'Serra Angel'));
  });

  test('a creature that is not equipped does not trigger it', () => {
    const g = start(false);
    g.playCombat({ attack: [{ attacker: BEARS, target: { player: 1 } }], until: 'combatDamage' });
    g.expect.stack([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    expect(mustAttack(g)).toEqual([]);
  });
});

describe('Marisi, Breaker of the Coil', () => {
  const BOLT = 'Lightning Bolt';
  const start = () =>
    scenario({ seats: 3 })
      .define(MARISI)
      .seat(0)
      .battlefield(MARISI.name)
      .battlefield(BEARS)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Giant Spider', 'Serra Angel', 'Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Llanowar Elves', 'Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature I control deals combat damage to a player: each creature of that player is goaded, not those of another (CR 701.15a)', () => {
    const g = start();
    g.playCombat({
      attack: [{ attacker: BEARS, target: { player: 1 } }],
      until: 'combatDamage',
    });
    g.expect.stack([`${MARISI.name} (ability)`]);
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    expect(mustAttack(g)).toEqual(ids(g, 'Giant Spider', 'Serra Angel'));
  });

  test('my opponents can cast spells before combat, and not during it (CR 101.2, 500.1)', () => {
    const g = start();
    // The main phase: the opponents have not been stopped yet (the instant is legal for seat 1 once it holds priority).
    g.act(0).cast(BOLT, { targets: ['Giant Spider'], pay: true });
    g.pass();
    g.expect.legal(1, { cast: BOLT });
    g.passAll();
    g.advanceTo('beginningOfCombat', { attack: false });
    g.pass();
    // Combat: no opponent of Marisi's controller can cast, whoever's turn it is; its controller still can.
    g.expect.illegal(1, { cast: BOLT });
    g.expect.illegal(2, { cast: BOLT });
  });

  test('on an opponent’s turn it stops that opponent too, and the controller of Marisi may still cast', () => {
    const g = scenario()
      .define(MARISI)
      .seat(0)
      .battlefield(MARISI.name)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.expect.legal(1, { cast: BOLT });
    g.advanceTo('beginningOfCombat', { attack: false });
    g.expect.illegal(1, { cast: BOLT });
    g.pass();
    g.expect.legal(0, { cast: BOLT });
    g.expect.illegal(1, { cast: BOLT });
  });
});

describe('Kitt Kanto, Mayhem Diva', () => {
  const start = (mine: readonly string[], active: 0 | 1 = 0) =>
    scenario()
      .define(KITT)
      .seat(0)
      .battlefield(KITT.name, ...mine)
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Giant Spider')
      .library(...LIBRARY)
      .at('precombatMain', { active, turn: 3 })
      .build();

  /** To the beginning of combat, where Kitt Kanto asks whether to tap two creatures. */
  const toTrigger = (g: ScenarioGame) => {
    g.advanceTo('beginningOfCombat', { attack: false });
    g.expect.stack([`${KITT.name} (ability)`]);
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
  };

  test('on my turn: tap two untapped creatures, then my creature gets +2/+2 and trample and is goaded (CR 603.12, 701.15a)', () => {
    const g = start([BEARS, 'Serra Angel']);
    toTrigger(g);
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS, 'Serra Angel');
    g.expect.tapped(BEARS);
    g.expect.tapped('Serra Angel');
    g.expect.tapped(KITT.name, false);
    g.act(0).chooseTargets(KITT.name);
    g.passAll();
    g.expect.pt(KITT.name, 5, 5);
    g.expect.derived(KITT.name, { keywords: ['trample'] });
    g.advanceTo('declareAttackers', { attack: false });
    expect(mustAttack(g)).toContain(String(g.id(KITT.name)));
  });

  test('on an opponent’s turn: the target is a creature of that player, not of mine (that player is whose turn it is)', () => {
    const g = start([BEARS, 'Serra Angel'], 1);
    toTrigger(g);
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS, 'Serra Angel');
    // The only creature of that player is the only legal target, so it is chosen as the ability goes on the stack.
    g.expect.stack([`${KITT.name} (ability)`]);
    g.passAll();
    g.expect.pt('Giant Spider', 4, 6);
    g.expect.derived('Giant Spider', { keywords: ['reach', 'trample'] });
    g.expect.pt(KITT.name, 3, 3);
    g.advanceTo('declareAttackers', { attack: false });
    expect(mustAttack(g)).toEqual(ids(g, 'Giant Spider'));
  });

  test('declined: nothing is tapped and no reflexive ability is made', () => {
    const g = start([BEARS, 'Serra Angel']);
    toTrigger(g);
    g.act(0).decline();
    g.expect.stack([]);
    g.expect.tapped(BEARS, false);
    g.expect.pt(KITT.name, 3, 3);
  });

  test('fewer than two untapped creatures: nothing can be tapped, so nothing is asked and the reflexive ability is not made (CR 608.2d)', () => {
    const lone = scenario()
      .define(KITT)
      .seat(0)
      .battlefield(KITT.name)
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Giant Spider')
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    lone.advanceTo('beginningOfCombat', { attack: false });
    lone.passAll();
    lone.expect.stack([]);
    expect(lone.state.pending?.kind).not.toBe('confirmOptional');
    lone.expect.pt(KITT.name, 3, 3);
  });
});
