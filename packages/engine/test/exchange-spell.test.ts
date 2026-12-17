// "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it." (Sudden Substitution, issue 202): `exchangeControl`
// with a spell on the stack as one side, then `chooseNewTargets` with `chooser: 'spellController'`. Pins CR 701.12a (all or nothing), 701.12b (two players, each gains control of what
// the other controlled; the same player does nothing), CR 112.2 (a spell's controller is, by default, the player who put it on the stack), CR 110.2b and 608.3a (the permanent a spell
// another player gained control of is controlled by that player, its controller by default is the caster), CR 115.7d (choose new targets), CR 608.2b (an illegal target), CR 800.4a
// and 800.4c (a player who leaves the game: their control effects end), CR 702.88a (Rebound: "your hand"), with three and four seats.
// The cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { leaveGame } from '../src/rules/leave-game';
import { exileHeldByLeftPlayers } from '../src/rules/left-controller';
import { giveSpell, revertSpellControl } from '../src/rules/spell-control';
import type { GameEvent } from '../src/state/events';
import { patchObject } from '../src/state/ops';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { targetsDecision } from './pending-helpers';

const BEARS = 'Grizzly Bears';
const SUB = 'SYNTHETIC Substitution'; // {U}{U} instant: exchange control of target noncreature spell and target creature; the spell's controller may choose new targets
const SIPHON = 'SYNTHETIC Siphon Bolt'; // {R} instant: 2 damage to any target, you gain 2 life
const AURA = 'SYNTHETIC Mind Seize'; // {U} Aura: enchant creature, you control enchanted creature
const IDOL = 'SYNTHETIC Chosen Idol'; // {1} artifact: as it enters choose a color; when it enters you gain 3 life
const PENDANT = 'SYNTHETIC Gift Pendant'; // {1} artifact: as it enters it enters under the control of an opponent of your choice
const ECHO = 'SYNTHETIC Echo Siphon'; // {R} instant with rebound: you gain 2 life
const FILLER = Array.from({ length: 10 }, () => 'Plains');
const SPELL = { kind: 'target', id: 's' } as const;
const CREATURE = { kind: 'target', id: 'c' } as const;
const YOU = { kind: 'you' } as const;

const sub = singleFaceCard({
  name: SUB,
  manaCost: ['U', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "SYNTHETIC: Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it.",
  spell: {
    targets: [
      {
        id: 's',
        what: { kind: 'object', filter: { stackKind: 'spell', notTypes: ['creature'] } },
      },
      { id: 'c', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'exchangeControl', first: SPELL, second: CREATURE },
        { kind: 'chooseNewTargets', spell: SPELL, chooser: 'spellController' },
      ],
    },
  },
});

const siphon = singleFaceCard({
  name: SIPHON,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: Deals 2 damage to any target. You gain 2 life.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
        { kind: 'gainLife', player: YOU, amount: 2 },
      ],
    },
  },
});

const aura = singleFaceCard({
  name: AURA,
  manaCost: ['U'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: Enchant creature. You control enchanted creature.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    { kind: 'static', static: { kind: 'controlAttached', by: 'controller' } },
  ],
});

const idol = singleFaceCard({
  name: IDOL,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: As this enters, choose a color. When this enters, you gain 3 life.',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'gainLife', player: YOU, amount: 3 },
    },
  ],
});

const pendant = singleFaceCard({
  name: PENDANT,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: As this enters, choose an opponent. It enters under their control.',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'opponentControl' } },
  ],
});

const echo = singleFaceCard({
  name: ECHO,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: Rebound. You gain 2 life.',
  abilities: [{ kind: 'keyword', keyword: { kind: 'rebound' } }],
  spell: { effect: { kind: 'gainLife', player: YOU, amount: 2 } },
});

/**
 * Three seats. Seat 0 holds the spell to steal, seat 1 holds the Substitution, seat 2 has the creature. `extra` are more cards seat 0 holds. Seat 0 has the turn, so it casts first and
 * passes; seat 1 casts the Substitution in response.
 */
function table(seats: 3 | 4 = 3, hand0: readonly string[] = [SIPHON]): ScenarioGame {
  const b = scenario({ seats })
    .define(sub)
    .define(siphon)
    .define(aura)
    .define(idol)
    .define(pendant)
    .define(echo)
    .seat(0)
    .hand(...hand0)
    .battlefield('Mountain', 'Island', 'Island')
    .library(...FILLER)
    .seat(1)
    .hand(SUB, 'Unsummon')
    .battlefield('Island', 'Island', 'Island')
    .library(...FILLER)
    .seat(2)
    .hand('Counterspell')
    .battlefield(BEARS, 'Island', 'Island')
    .library(...FILLER);
  return (seats === 4 ? b.seat(3).library(...FILLER) : b).at('precombatMain').build();
}

const who = (g: ScenarioGame, name: string, zone: 'battlefield' | 'stack' = 'battlefield') => {
  const [found] = g.find({ name, zone });
  if (found === undefined) throw new Error(`${name} is not in ${zone}`);
  return controllerOf(g.state, found);
};

/** Seat 0 casts `spell` (aimed at `targets`) and passes; seat 1 casts the Substitution on it and on `creature`. The stack is left for the players to pass. */
function exchange(
  g: ScenarioGame,
  spell: string,
  targets: readonly (string | { player: number })[] | null,
  creature = BEARS,
) {
  g.act(0).cast(spell, targets === null ? { pay: true } : { targets, pay: true });
  g.act(0).pass();
  g.act(1).cast(SUB, { targets: [spell, creature], pay: true });
}

const kinds = (events: readonly GameEvent[], kind: GameEvent['kind']) =>
  events.filter((e) => e.kind === kind);

describe('the card is valid', () => {
  test('validateCard accepts exchangeControl of a target spell and chooseNewTargets with a chooser', () => {
    expect(validateCard(sub)).toEqual([]);
  });

  test('a chooser needs the spell it names, and must be spellController', () => {
    const bad = (effect: object) =>
      validateCard(
        singleFaceCard({
          name: 'SYNTHETIC Bad Chooser',
          manaCost: ['U'],
          types: ['instant'],
          colors: ['U'],
          colorIdentity: ['U'],
          oracleText: 'SYNTHETIC',
          spell: { effect: effect as never },
        }),
      ).map((i) => i.message);
    expect(bad({ kind: 'chooseNewTargets', chooser: 'spellController' }).join('\n')).toContain(
      'chooser spellController needs the spell it names',
    );
    expect(bad({ kind: 'chooseNewTargets', spell: SPELL, chooser: 'player' }).join('\n')).toContain(
      'unknown chooser',
    );
  });
});

describe('the exchange of a spell on the stack (CR 701.12b, 112.2)', () => {
  test('the spell and the creature change hands, the new controller is asked for new targets and may move it, and "you" is the new controller', () => {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    const mark = g.events.length;
    g.passAll();
    // Siphon (seat 0) and the Bears (seat 2) were exchanged: seat 2 controls the spell, seat 0 the creature.
    expect(who(g, SIPHON, 'stack')).toBe(2);
    expect(who(g, BEARS)).toBe(0);
    const siphonObject = g.object(SIPHON);
    expect(siphonObject.controller).toBe(2);
    expect(siphonObject.stack?.gainedControl?.default).toBe(0);
    expect(siphonObject.stack?.gainedControl?.effects.map((e) => e.seat)).toEqual([2]);
    const events = g.events.slice(mark);
    expect(kinds(events, 'spellControlChanged')).toEqual([
      { kind: 'spellControlChanged', object: siphonObject.id, from: 0, to: 2 },
    ]);
    expect(kinds(events, 'controlChanged')).toHaveLength(1);
    // The player who now controls the spell is asked, nobody else.
    const ask = targetsDecision(g);
    expect(ask.seat).toBe(2);
    expect(ask.forCopy).toBe(true);
    expect(ask.subject).toBe(siphonObject.id);
    expect(g.legalActions(2).some((a) => a.kind === 'chooseTargets')).toBe(true);
    expect(() => g.act(0).chooseTargets({ player: 1 })).toThrow();
    expect(() => g.act(1).chooseTargets({ player: 1 })).toThrow();
    const asked = g.events.length;
    g.act(2).chooseTargets({ player: 0 });
    expect(g.eventsSince(asked).filter((e) => e.kind === 'targetChanged')).toMatchObject([
      { kind: 'targetChanged', seat: 2 },
    ]);
    g.passAll();
    g.expect.life(0, 38);
    g.expect.life(1, 40);
    g.expect.life(2, 42);
    g.expect.zone(SIPHON, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the new controller may leave the targets as they are (CR 115.7d)', () => {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    g.passAll();
    g.act(2).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 42);
    g.expect.invariants();
  });

  test('the exchange does not end: the creature stays with the other player when the spell is gone (ruling: it lasts indefinitely)', () => {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    g.passAll();
    g.act(2).chooseTargets({ player: 1 });
    g.passAll();
    expect(who(g, BEARS)).toBe(0);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(who(g, BEARS)).toBe(0);
  });

  test('an Aura spell resolves attached to its target and is controlled by the player who gained it, which makes that player control the creature (CR 608.3c, 110.2b)', () => {
    const g = scenario({ seats: 3 })
      .define(sub)
      .define(aura)
      .seat(0)
      .hand(AURA)
      .battlefield('Island', BEARS)
      .library(...FILLER)
      .seat(1)
      .hand(SUB)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(2)
      .battlefield('Serra Angel')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(AURA, { targets: [BEARS], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUB, { targets: [AURA, 'Serra Angel'], pay: true });
    g.passAll();
    // The new controller of the Aura spell is asked, and keeps its target (the Bears are not the only creature: the Angel is a legal target too).
    g.expect.pending('targets', 2);
    g.act(2).chooseTargets(BEARS);
    g.passAll();
    expect(who(g, 'Serra Angel')).toBe(0);
    const [enchantment] = g.find({ name: AURA, zone: 'battlefield' });
    expect(enchantment).toBeDefined();
    if (enchantment === undefined) return;
    expect(enchantment.attachedTo).toBe(g.id(BEARS));
    expect(controllerOf(g.state, enchantment)).toBe(2);
    expect(enchantment.controller).toBe(0); // the controller by default is the player who put the spell on the stack (CR 110.2b)
    expect(who(g, BEARS)).toBe(2);
    g.expect.invariants();
  });

  test('a permanent spell enters under the control of the player who gained it: its choice is theirs, its enters trigger is theirs, the caster stays its controller by default (CR 110.2b, 608.3a)', () => {
    const g = table(3, [IDOL]);
    exchange(g, IDOL, null);
    g.passAll();
    // The answer to "choose a color" is asked of seat 2.
    g.expect.pending('chooseOption', 2);
    expect(() => g.act(0).chooseOption('R')).toThrow();
    g.act(2).chooseOption('R');
    g.passAll();
    const [artifact] = g.find({ name: IDOL, zone: 'battlefield' });
    expect(artifact).toBeDefined();
    if (artifact === undefined) return;
    expect(controllerOf(g.state, artifact)).toBe(2);
    expect(artifact.controller).toBe(0);
    g.expect.life(2, 43); // "you gain 3 life" is the trigger of the player who controls it
    g.expect.life(0, 40);
    g.expect.chosen(IDOL, { color: 'R' });
    g.expect.invariants();
  });

  test('a permanent that enters under the control of an opponent of the caster stays with the player the replacement names (CR 110.2a)', () => {
    const g = table(3, [PENDANT]);
    exchange(g, PENDANT, null);
    g.passAll();
    g.passAll();
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption('seat:1');
    g.passAll();
    expect(who(g, PENDANT)).toBe(1);
    const [artifact] = g.find({ name: PENDANT, zone: 'battlefield' });
    expect(artifact?.controller).toBe(1);
    g.expect.invariants();
  });

  test('a creature that leaves in response: no exchange, no change of control, and seat 0, the controller of the spell, is asked for new targets', () => {
    const g = scenario({ seats: 3 })
      .define(sub)
      .define(siphon)
      .seat(0)
      .hand(SIPHON)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(SUB)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(2)
      .hand('Unsummon')
      .battlefield(BEARS, 'Island')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(SIPHON, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUB, { targets: [SIPHON, BEARS], pay: true });
    g.act(1).pass();
    g.act(2).cast('Unsummon', { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    expect(who(g, SIPHON, 'stack')).toBe(0);
    expect(g.object(SIPHON).stack?.gainedControl).toBeUndefined();
    const ask = targetsDecision(g);
    expect(ask.seat).toBe(0);
    expect(ask.subject).toBe(g.id(SIPHON));
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(0, 42);
    g.expect.invariants();
  });

  test('the spell is countered before the Substitution resolves: nothing is exchanged and nobody is asked for new targets (CR 701.12a, 608.2b)', () => {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    g.act(1).pass();
    g.act(2).cast('Counterspell', { targets: [SIPHON], pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(who(g, BEARS)).toBe(2);
    expect(g.state.stack).toHaveLength(0);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('both are controlled by the same player: nothing is exchanged, and the spell may still get new targets from that player (CR 701.12b)', () => {
    const g = scenario({ seats: 3 })
      .define(sub)
      .define(siphon)
      .seat(0)
      .hand(SIPHON)
      .battlefield('Mountain', BEARS)
      .library(...FILLER)
      .seat(1)
      .hand(SUB)
      .battlefield('Island', 'Island')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(SIPHON, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUB, { targets: [SIPHON, BEARS], pay: true });
    g.passAll();
    expect(who(g, SIPHON, 'stack')).toBe(0);
    expect(who(g, BEARS)).toBe(0);
    expect(g.eventsSince(0).some((e) => e.kind === 'spellControlChanged')).toBe(false);
    expect(targetsDecision(g).seat).toBe(0);
  });
});

describe('a player leaves the game (CR 800.4a, 800.4c, 112.2)', () => {
  /** The spell of seat 0 has been exchanged to seat 2 and seat 2 answered the question about new targets (they kept the targets). */
  function stolen(): ScenarioGame {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    g.passAll();
    g.act(2).chooseTargets({ player: 1 });
    return g;
  }

  test('the player who gained the spell leaves: it goes back to the player who put it on the stack, and stays on the stack (not exiled)', () => {
    const g = stolen();
    expect(who(g, SIPHON, 'stack')).toBe(2);
    const mark = g.events.length;
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).concede();
    expect(who(g, SIPHON, 'stack')).toBe(0);
    expect(g.object(SIPHON).stack?.gainedControl).toBeUndefined();
    expect(kinds(g.eventsSince(mark), 'spellControlChanged')).toMatchObject([
      { kind: 'spellControlChanged', from: 2, to: 0 },
    ]);
    // The Bears were owned by the player who left: they left the game with them.
    g.expect.noObject(BEARS);
    g.passAll();
    g.expect.life(0, 42);
    g.expect.life(1, 38);
    g.expect.invariants();
  });

  test('the player who gained the spell leaves as they are asked for its new targets: the effect ends, nobody chooses, and the spell goes on as its first controller cast it (ruling)', () => {
    const g = table();
    exchange(g, SIPHON, [{ player: 1 }]);
    g.passAll();
    g.expect.pending('targets', 2);
    g.act(2).concede();
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(who(g, SIPHON, 'stack')).toBe(0);
    g.passAll();
    g.expect.life(0, 42);
    g.expect.life(1, 38);
    g.expect.invariants();
  });

  test('the player who put the spell on the stack leaves while another controls it: the spell, which they own, leaves the game', () => {
    const g = stolen();
    g.act(0).concede();
    g.expect.noObject(SIPHON);
    expect(g.state.stack).toEqual([]);
    g.expect.invariants();
  });

  test('a resolved permanent goes back to the player who put its spell on the stack when the player who gained it leaves', () => {
    const g = table(3, [IDOL]);
    exchange(g, IDOL, null);
    g.passAll();
    g.passAll();
    g.act(2).chooseOption('R');
    g.passAll();
    expect(who(g, IDOL)).toBe(2);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).concede();
    expect(who(g, IDOL)).toBe(0);
    g.expect.invariants();
  });

  test('a permanent whose spell was owned by one player and put on the stack by another is exiled when the effect of the player who gained it ends and the one who put it there has left (CR 800.4c)', () => {
    const g = scenario({ seats: 4 })
      .define(siphon)
      .seat(0)
      .hand(SIPHON)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(SIPHON, { targets: [{ player: 1 }], pay: true });
    const id = g.id(SIPHON);
    // Seat 1 put the spell, owned by seat 0, on the stack; seat 2 gained control of it; then seat 1 left and seat 2 leaves too.
    let state = patchObject(g.state, id, { owner: 0, controller: 1 });
    state = giveSpell(state, id, 2, 900).state;
    expect(controllerOf(state, state.objects[id] as never)).toBe(2);
    state = {
      ...state,
      seats: state.seats.map((s) => (s.id === 1 || s.id === 2 ? { ...s, hasLost: true } : s)),
    };
    const left = leaveGame(state, [2]);
    expect(left.state.objects[id]).toBeUndefined();
    expect(left.state.stack).toEqual([]);
    // Without the scan of the stack the spell would have stayed under the control of a player who left.
    const again = exileHeldByLeftPlayers(state);
    expect(again.state.stack).toEqual([]);
  });

  test('with three controllers in a row, each one who leaves hands the spell back to the one before (CR 800.4a)', () => {
    const g = table(4);
    g.act(0).cast(SIPHON, { targets: [{ player: 1 }], pay: true });
    const id = g.id(SIPHON);
    let state = giveSpell(g.state, id, 2, 900).state;
    state = giveSpell(state, id, 3, 901).state;
    const controller = (s: typeof state) => controllerOf(s, s.objects[id] as never);
    expect(controller(state)).toBe(3);
    expect(state.objects[id]?.stack?.gainedControl).toEqual({
      default: 0,
      effects: [
        { seat: 2, timestamp: 900 },
        { seat: 3, timestamp: 901 },
      ],
    });
    // A player who is not one of the controllers changes nothing.
    expect(revertSpellControl(state, new Set([1])).events).toEqual([]);
    // The middle one leaves: the last controller keeps it.
    const middle = revertSpellControl(state, new Set([2]));
    expect(controller(middle.state)).toBe(3);
    expect(middle.events).toEqual([]);
    // The last one leaves: back to the one before.
    const last = revertSpellControl(state, new Set([3]));
    expect(controller(last.state)).toBe(2);
    expect(last.events).toEqual([{ kind: 'spellControlChanged', object: id, from: 3, to: 2 }]);
    // Both leave: back to the player who put it on the stack, with no history.
    const both = revertSpellControl(state, new Set([2, 3]));
    expect(controller(both.state)).toBe(0);
    expect(both.state.objects[id]?.stack?.gainedControl).toBeUndefined();
  });
});

describe('Rebound (CR 702.88a)', () => {
  test('a rebound spell another player gained control of is not exiled: it goes to its owner graveyard and rebounds for nobody', () => {
    const g = table(3, [ECHO]);
    exchange(g, ECHO, null);
    g.passAll();
    g.passAll();
    g.expect.life(2, 42);
    g.expect.zone(ECHO, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('a rebound spell nobody took is exiled as it resolves (the control case)', () => {
    const g = table(3, [ECHO]);
    g.act(0).cast(ECHO, { pay: true });
    g.passAll();
    g.expect.zone(ECHO, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});
