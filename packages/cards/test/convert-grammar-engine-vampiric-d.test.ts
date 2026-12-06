// Vampiric Bloodline deck, group D: Crimson Honor Guard (each player's end step: 4 damage to that player unless they control a commander), Midnight Arsonist and Mob Rule. The lines
// are the real wordings of the cards; the cards defined here are SYNTHETIC copies (a SYNTHETIC name, the words the grammar reads). The engine runs what is lowered, through applyAction.
// Rules cited are those the repository's own code already cites (CR 903.3d, 603.2b, 608.2c, 120.3); they are not looked up here: the CR text is not in this checkout.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GUARD_TEXT =
  "At the beginning of each player's end step, ~ deals 4 damage to that player unless they control a commander.";
const guard = parsed('SYNTHETIC Parsed Honor Guard', 'Creature — Vampire Knight', GUARD_TEXT, {
  manaCost: '{3}{R}{R}',
  colors: ['R'],
  power: '4',
  toughness: '5',
});
const BEARS = parsed('SYNTHETIC Parsed Commander Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('Crimson Honor Guard: 4 damage to the player of each end step unless they control a commander', () => {
  test('reads as a conditional damage to the player of the step, unless that player controls a commander', () => {
    const [ability] = readAll(GUARD_TEXT, 'creature').abilities ?? [];
    expect(ability).toEqual({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      effect: {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'triggerPlayerControlsCommander' } },
        effect: { kind: 'dealDamage', amount: 4, to: { kind: 'triggerPlayer' } },
      },
    });
  });

  test('the condition is read only in a trigger about a player', () => {
    expect(
      dropped(
        'When ~ enters, ~ deals 4 damage to target player unless they control a commander.',
        'creature',
      ),
    ).toBeDefined();
  });

  test('a player with no commander takes 4 in their own end step, with three seats (CR 120.3)', () => {
    const g = scenario({ seats: 3 })
      .define(guard)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 2 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(2, 16);
    g.expect.life(0, 20);
    g.expect.life(1, 20);
  });

  test('the controller of the creature takes the damage too when they have no commander', () => {
    const g = scenario()
      .define(guard)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 16);
    g.expect.life(1, 20);
  });

  test('a player who controls a commander takes nothing', () => {
    const g = scenario({ seats: 3 })
      .define(guard)
      .define(BEARS)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .battlefield(BEARS.name, { commander: true })
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('postcombatMain', { active: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 20);
    g.expect.life(0, 20);
    g.expect.life(2, 20);
  });

  test('a commander in the command zone (not on the battlefield) is not controlled', () => {
    const g = scenario()
      .define(guard)
      .define(BEARS)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(guard.name)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .hand(BEARS.name, { commander: true })
      .at('postcombatMain', { active: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.life(1, 16);
  });
});

const ARSONIST_TEXT =
  'When ~ enters, destroy up to X target artifacts without mana abilities, where X is the number of Vampires you control.';
const arsonist = parsed('SYNTHETIC Parsed Arsonist', 'Creature — Vampire', ARSONIST_TEXT, {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '3',
  toughness: '2',
});
const vampire = parsed('SYNTHETIC Parsed Vampire', 'Creature — Vampire', '', {
  manaCost: '{B}',
  colors: ['B'],
  power: '1',
  toughness: '1',
});
const rock = parsed('SYNTHETIC Parsed Mana Rock', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const relic = parsed('SYNTHETIC Parsed Plain Relic', 'Artifact', '', { manaCost: '{2}' });

describe('Midnight Arsonist: destroy up to X target artifacts without mana abilities, X the Vampires you control', () => {
  const board = (extraVampires: number) =>
    scenario({ seats: 3 })
      .define(arsonist)
      .define(vampire)
      .define(rock)
      .define(relic)
      .seat(0)
      .library(...FILLER)
      .hand(arsonist.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield(...Array.from({ length: extraVampires }, () => vampire.name))
      .battlefield(relic.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(relic.name, relic.name, rock.name)
      .seat(2)
      .library(...FILLER)
      .battlefield(relic.name, rock.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('reads as a destroy of up to X targets, X the Vampires you control, whose filter has no mana ability', () => {
    const [ability] = readAll(ARSONIST_TEXT, 'creature').abilities ?? [];
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield' },
      effect: { kind: 'destroy' },
      targets: [
        {
          upToAmount: { kind: 'countOf' },
          what: { kind: 'object', filter: { types: ['artifact'], noManaAbilities: true } },
        },
      ],
    });
  });

  test('"without" is read only for the plural words', () => {
    expect(
      dropped(
        'When ~ enters, destroy up to X target artifact without a mana ability, where X is the number of Vampires you control.',
        'creature',
      ),
    ).toBeDefined();
  });

  test('with only itself a Vampire, one target: artifacts with a mana ability are not offered, those of every seat are (CR 605.1)', () => {
    const g = board(0);
    g.act(0).cast(arsonist.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]?.min).toBe(0);
    expect(d.specs[0]?.max).toBe(1);
    // the relics of the three seats (one, two, one), not the two mana rocks
    expect(d.specs[0]?.legal).toHaveLength(4);
    g.act(0).chooseTargets(`${relic.name}[1]`);
    g.passAll();
    g.expect.zone(relic.name, 'battlefield', { count: 3 });
    g.expect.zone(rock.name, 'battlefield', { count: 2 });
    g.expect.invariants();
  });

  test('X counts every Vampire you control, the creature itself included', () => {
    const g = board(2);
    g.act(0).cast(arsonist.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]?.max).toBe(3);
    g.act(0).chooseTargets(`${relic.name}[0]`, `${relic.name}[1]`, `${relic.name}[2]`);
    g.passAll();
    g.expect.zone(relic.name, 'battlefield', { count: 1 });
    g.expect.zone(rock.name, 'battlefield', { count: 2 });
    g.expect.invariants();
  });

  test('choosing no target is legal and nothing is destroyed', () => {
    const g = board(0);
    g.act(0).cast(arsonist.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(relic.name, 'battlefield', { count: 4 });
  });
});

const MOB_TEXT =
  'Choose one —\n• Gain control of all creatures with power 4 or greater until end of turn. Untap those creatures. They gain haste until end of turn.\n• Gain control of all creatures with power 3 or less until end of turn. Untap those creatures. They gain haste until end of turn.';
const MOB = real('Mob Rule');
const OGRE = parsed('SYNTHETIC Parsed Ogre', 'Creature — Ogre', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const GIANT = parsed('SYNTHETIC Parsed Giant', 'Creature — Giant', '', {
  manaCost: '{5}',
  power: '5',
  toughness: '5',
});
const LIBRARY = Array.from({ length: 14 }, () => 'Island');

function mobBoard(seats: 3 | 4) {
  const b = scenario({ seats });
  b.define(MOB).define(OGRE).define(GIANT);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...LIBRARY);
  b.seat(0)
    .hand(MOB.name)
    .battlefield('Mountain', { count: 6 })
    .battlefield(GIANT.name, { label: 'myGiant', tapped: true })
    .battlefield(OGRE.name, { label: 'myOgre', tapped: true });
  b.seat(1)
    .battlefield(GIANT.name, { label: 'giant1', tapped: true })
    .battlefield(OGRE.name, { label: 'ogre1' });
  b.seat(2).battlefield(GIANT.name, { label: 'giant2' }).battlefield(OGRE.name, { label: 'ogre2' });
  if (seats === 4) b.seat(3).battlefield(GIANT.name, { label: 'giant3' });
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

const controlOf = (g: ReturnType<typeof mobBoard>, label: string) =>
  g.view(0).battlefield.find((o) => o.id === g.id(label))?.controller;
const hasHaste = (g: ReturnType<typeof mobBoard>, label: string) =>
  g
    .view(0)
    .battlefield.find((o) => o.id === g.id(label))
    ?.keywords?.includes('haste') === true;

describe('Mob Rule: gain control of all creatures with power 4 or greater (or 3 or less) until end of turn (CR 613.1b, 611.2c)', () => {
  test('the real card reads as two modes, each a group control change then the untap and haste of the creatures it named', () => {
    const { spell } = readAll(MOB_TEXT, 'sorcery');
    expect(spell?.chooseModes).toEqual({ min: 1, max: 1 });
    expect(spell?.modes).toHaveLength(2);
    expect(spell?.modes?.[0]?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'gainControl',
          objects: {
            kind: 'each',
            filter: { types: ['creature'], power: { cmp: 'atLeast', value: 4 } },
          },
          duration: 'untilEndOfTurn',
        },
        { kind: 'untap', objects: { kind: 'moved' } },
        { kind: 'grantKeyword', objects: { kind: 'moved' }, keyword: { kind: 'haste' } },
      ],
    });
  });

  test('the first mode takes the big creatures of every opponent (3 seats), untaps them and gives them haste; the small ones stay', () => {
    const g = mobBoard(3);
    g.act(0).cast(MOB.name, { modes: [0], pay: true });
    g.passAll();
    expect(controlOf(g, 'giant1')).toBe(0);
    expect(controlOf(g, 'giant2')).toBe(0);
    expect(controlOf(g, 'ogre1')).toBe(1);
    expect(controlOf(g, 'ogre2')).toBe(2);
    g.expect.tapped('giant1', false);
    g.expect.tapped('myGiant', false);
    expect(hasHaste(g, 'giant1')).toBe(true);
    // Creatures you already control are untapped and given haste too (ruling 2014-11-24); a small one is not.
    expect(hasHaste(g, 'myGiant')).toBe(true);
    g.expect.tapped('myOgre', true);
    expect(hasHaste(g, 'myOgre')).toBe(false);
    expect(hasHaste(g, 'ogre1')).toBe(false);
    g.expect.invariants();
  });

  test('the second mode takes the small creatures of every opponent (4 seats) and leaves the big ones', () => {
    const g = mobBoard(4);
    g.act(0).cast(MOB.name, { modes: [1], pay: true });
    g.passAll();
    expect(controlOf(g, 'ogre1')).toBe(0);
    expect(controlOf(g, 'ogre2')).toBe(0);
    expect(controlOf(g, 'giant1')).toBe(1);
    expect(controlOf(g, 'giant2')).toBe(2);
    expect(controlOf(g, 'giant3')).toBe(3);
    g.expect.tapped('myOgre', false);
    expect(hasHaste(g, 'ogre2')).toBe(true);
    expect(hasHaste(g, 'giant2')).toBe(false);
    g.expect.invariants();
  });

  test('the creatures go back at the end of the turn', () => {
    const g = mobBoard(3);
    g.act(0).cast(MOB.name, { modes: [0], pay: true });
    g.passAll();
    expect(controlOf(g, 'giant1')).toBe(0);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(controlOf(g, 'giant1')).toBe(1);
    expect(controlOf(g, 'giant2')).toBe(2);
  });
});
