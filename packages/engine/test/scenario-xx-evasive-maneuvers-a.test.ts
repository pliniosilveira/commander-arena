// Evasive Maneuvers deck, group A (issue 218). An activated ability of a card in the command zone (`functionsIn: 'command'`: "{1}{G}{W}{U}: Put ~ onto the battlefield from the command
// zone"), "that attacking player may tap or untap target permanent of their choice" (an Aura that enchants a player) and the two statics of an Equipment that read whether the equipped
// creature is tapped. Pins: CR 113.6b (the zones an ability works from), CR 602.2 (who activates), CR 400.7 (a new object), CR 903.8 (commander tax counts casts only; ruling of
// 2020-11-10), CR 603.3d and 608.2d (who chooses), CR 702.11b (hexproof is read for the controller of the ability), CR 613 and 704.5g (the toughness bonus lost as the creature taps).
// Every card is SYNTHETIC but the engine's real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 20 }, () => 'Island');
const SUMMONER = 'SYNTHETIC Summoned Commander';
const HEXER = 'SYNTHETIC Hexproof Guard';
const CURSE = 'SYNTHETIC Curse of Nudging';
const SWORD = 'SYNTHETIC Tide Sword';

const FROM_COMMAND = { name: SUMMONER, zone: 'command' as const };
const mana = (...symbols: string[]) => [{ kind: 'mana' as const, symbols: symbols as never }];

const COMMAND_ABILITY: Ability = {
  kind: 'activated',
  cost: mana('1', 'G', 'W', 'U'),
  functionsIn: 'command',
  effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'battlefield', controller: 'you' },
};
const summoner = (abilities: Ability[]) =>
  singleFace({
    name: SUMMONER,
    manaCost: ['G', 'W', 'U'],
    types: ['creature'],
    supertypes: ['legendary'],
    colors: ['G', 'W', 'U'],
    colorIdentity: ['G', 'W', 'U'],
    power: 2,
    toughness: 3,
    oracleText: 'SYNTHETIC',
    abilities,
  });
const SUMMONER_CARD = summoner([
  {
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
  } as Ability,
  COMMAND_ABILITY,
]);

const activations = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'activate');

function commandGame(where: 'command' | 'battlefield' | 'hand' = 'command') {
  const b = scenario({ seats: 3 }).define(SUMMONER_CARD).seat(0);
  b.battlefield('Forest', 'Plains', 'Island', 'Island').library(...FILLER);
  if (where === 'command') b.commander(SUMMONER);
  else if (where === 'hand') b.hand(SUMMONER);
  else b.battlefield(SUMMONER);
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('an ability of a card in the command zone', () => {
  test('the card is valid, a non-mana cost or another kind of ability is not', () => {
    expect(validateCard(SUMMONER_CARD)).toEqual([]);
    const tapCost = summoner([{ ...COMMAND_ABILITY, cost: [{ kind: 'tap' }] } as Ability]);
    expect(
      validateCard(tapCost)
        .map((i) => i.message)
        .join(' '),
    ).toContain('costs only mana');
    const triggered = summoner([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        functionsIn: 'command',
      } as never,
    ]);
    expect(validateCard(triggered)).not.toEqual([]);
  });

  test('its owner activates it from the command zone: the card enters, its enters ability triggers, and no tax is added', () => {
    const g = commandGame();
    expect(activations(g, 0)).toHaveLength(1);
    const tax = { ...g.state.commanderCasts };
    const card = g.object({ name: SUMMONER, seat: 0 });
    g.act(0).activate(FROM_COMMAND, { pay: true });
    // CR 602.2a: the ability is on the stack and the card is still in the command zone.
    expect(g.object({ name: SUMMONER, seat: 0 }).zone).toBe('command');
    g.passAll();
    const entered = g.object({ name: SUMMONER, seat: 0 });
    expect(entered.zone).toBe('battlefield');
    expect(entered.id).not.toBe(card.id);
    expect(g.state.seats[0]?.life).toBe(41);
    expect(g.state.commanderCasts).toEqual(tax);
  });

  test('not from the hand or the battlefield, and not by another player', () => {
    expect(activations(commandGame('hand'), 0)).toHaveLength(0);
    expect(activations(commandGame('battlefield'), 0)).toHaveLength(0);
    const g = commandGame();
    g.act(0).pass();
    expect(activations(g, 1)).toHaveLength(0);
    expect(activations(g, 2)).toHaveLength(0);
  });
});

const NUDGE: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attackBatch', who: 'any', atLeast: 1, attackedEnchantedPlayer: true },
  targets: [{ id: 't', what: { kind: 'object', filter: {} }, chosenBy: 'triggerPlayer' }],
  effect: {
    kind: 'chooseOne',
    chooser: { kind: 'triggerPlayer' },
    optional: true,
    options: [
      { label: 'Tap it', effect: { kind: 'tap', objects: { kind: 'target', id: 't' } } },
      { label: 'Untap it', effect: { kind: 'untap', objects: { kind: 'target', id: 't' } } },
    ],
  },
};
const CURSE_CARD = singleFace({
  name: CURSE,
  manaCost: ['2', 'U'],
  types: ['enchantment'],
  subtypes: ['Aura', 'Curse'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC',
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: {}, player: true } }, NUDGE],
});
const HEXER_CARD = singleFace({
  name: HEXER,
  manaCost: ['1', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC',
  abilities: [{ kind: 'keyword', keyword: { kind: 'hexproof' } }],
});

describe('a player attacking the enchanted player chooses the target and whether to tap or untap it', () => {
  /** Seat 0 controls the Curse on seat 1; seat 2 is the one attacking, not the first opponent of seat 0 in turn order. */
  function cursed() {
    const b = scenario({ seats: 3 }).define(CURSE_CARD).define(HEXER_CARD).seat(0);
    b.hand(CURSE)
      .battlefield(HEXER)
      .battlefield('Island', 'Island', 'Island')
      .library(...FILLER);
    b.seat(1)
      .battlefield(BEARS)
      .library(...FILLER);
    b.seat(2)
      .battlefield(GOBLIN)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(CURSE, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain');
    return g;
  }

  function attack(g: ScenarioGame, defender: 0 | 1 = 1) {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(2).attack(GOBLIN, { player: defender });
  }

  test('the attacker is asked for the target (a hexproof creature of the Curse controller is legal) and then for tap, untap or nothing', () => {
    const g = cursed();
    attack(g);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'targets', seat: 2, forController: 0 });
    g.act(2).chooseTargets({ name: HEXER, seat: 0 });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', seat: 2 });
    g.act(2).chooseOption('Tap it');
    expect(g.object({ name: HEXER, seat: 0 }).tapped).toBe(true);
  });

  test('doing nothing is one of the answers', () => {
    const g = cursed();
    attack(g);
    g.act(2).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.act(2).chooseOption('Do nothing');
    expect(g.object({ name: BEARS, seat: 1 }).tapped).toBe(false);
  });

  test('an attack on another player does not trigger it', () => {
    const g = cursed();
    attack(g, 0);
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(g.state.stack).toHaveLength(0);
  });
});

const SWORD_CARD = singleFace({
  name: SWORD,
  manaCost: ['4'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'static',
      condition: { kind: 'objectMatches', of: { kind: 'attached' }, filter: { tapped: true } },
      static: {
        kind: 'modifyPt',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', tapped: true },
        },
        power: 2,
        toughness: 0,
      },
    } as never,
    {
      kind: 'static',
      condition: { kind: 'objectMatches', of: { kind: 'attached' }, filter: { tapped: false } },
      static: {
        kind: 'modifyPt',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', tapped: false },
        },
        power: 0,
        toughness: 2,
      },
    } as never,
  ],
});

describe('statics that read whether the equipped creature is tapped', () => {
  function sworded(tapped: boolean) {
    const b = scenario().define(SWORD_CARD).seat(0);
    b.battlefield(BEARS, { tapped }).battlefield(SWORD, { attachedTo: BEARS }).battlefield(GOBLIN);
    b.library(...FILLER);
    b.seat(1)
      .battlefield('Llanowar Elves', { tapped: true })
      .library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  }
  const pt = (g: ScenarioGame, name: string, seat: 0 | 1 = 0) => {
    const d = derive(g.state, g.object({ name, seat }));
    return [d.power, d.toughness];
  };

  test('untapped: untapped creatures of the controller get +0/+2 and nobody else does', () => {
    const g = sworded(false);
    expect(pt(g, BEARS)).toEqual([2, 4]);
    expect(pt(g, GOBLIN)).toEqual([1, 3]);
    expect(pt(g, 'Llanowar Elves', 1)).toEqual([1, 1]);
  });

  test('tapped: tapped creatures of the controller get +2/+0 and the untapped bonus is gone at once', () => {
    const g = sworded(true);
    expect(pt(g, BEARS)).toEqual([4, 2]);
    expect(pt(g, GOBLIN)).toEqual([1, 1]);
    expect(pt(g, 'Llanowar Elves', 1)).toEqual([1, 1]);
  });
});
