// Commander ninjutsu (Subjective Reality deck, issue 209; `keyword` `ninjutsu` with `commander`, expanded in `rules/derive-keywords.ts`): Ninjutsu that also functions while the card is in
// the command zone, "[Cost], Reveal this card from your hand or from the command zone, Return an unblocked attacking creature you control to its owner's hand: Put this card onto the
// battlefield tapped and attacking."
// Pins: CR 702.49d (Commander ninjutsu), CR 702.49a and 702.49c (Ninjutsu; the same defender as the returned creature), CR 509.1h (unblocked), CR 113.6b (the zones the ability works from),
// CR 903.8 (commander tax counts casts only: the Scryfall ruling of Yuriko, the Tiger's Shadow says the activation is no cast and changes no tax).
// The Ninja is SYNTHETIC; the other cards are real fixtures or SYNTHETIC ones of the engine.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const NINJA = 'SYNTHETIC Commander Ninja';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 20 }, () => 'Island');

/** A SYNTHETIC legendary 1/3 Ninja with the one ninjutsu keyword given. */
const ninja = (name: string, oracleText: string, keyword: unknown) =>
  singleFace({
    name,
    manaCost: ['1', 'U', 'B'],
    types: ['creature'],
    supertypes: ['legendary'],
    subtypes: ['Human', 'Ninja'],
    colors: ['U', 'B'],
    colorIdentity: ['U', 'B'],
    power: 1,
    toughness: 3,
    oracleText,
    // biome-ignore lint/suspicious/noExplicitAny: the tests below also build malformed keywords
    abilities: [{ kind: 'keyword', keyword: keyword as any }],
  });

const UB = [{ kind: 'mana', symbols: ['U', 'B'] }];
const NINJA_CARD = ninja(NINJA, 'Commander ninjutsu {U}{B}', {
  kind: 'ninjutsu',
  cost: UB,
  commander: true,
});
/** The Ninja where it is now: the command zone until it moved. */
const FROM_COMMAND = { name: NINJA, zone: 'command' as const };

const activates = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'activate');

/** Seat 0 active with the attackers, an Island and a Swamp, and the Ninja as its commander in the command zone (or in hand); `seats` players. */
function game(seats: 2 | 3, attackers: readonly string[], where: 'command' | 'hand' = 'command') {
  const b = scenario({ seats }).define(NINJA_CARD).seat(0);
  for (const a of attackers) b.battlefield(a);
  b.battlefield('Island', 'Swamp').library(...FILLER);
  if (where === 'command') b.commander(NINJA);
  else b.hand(NINJA);
  b.seat(1).library(...FILLER);
  if (seats === 3) b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the keyword', () => {
  test('the card is valid and its expansion also works from the command zone', () => {
    expect(validateCard(NINJA_CARD)).toEqual([]);
    const g = game(2, [BEARS]);
    const abilities = derive(g.state, g.object({ name: NINJA, seat: 0 })).abilities;
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'activated',
        functionsIn: 'hand',
        alsoFunctionsInCommandZone: true,
      }),
    );
  });

  test('commander must be true when present', () => {
    const card = ninja('SYNTHETIC Odd Commander Ninja', 'test', {
      kind: 'ninjutsu',
      cost: UB,
      commander: false,
    });
    expect(validateCard(card).map((i) => i.message)).toContain(
      'commander must be true when present',
    );
  });

  test('a card cannot write the engine-only alsoFunctionsInCommandZone or ninjutsu flags', () => {
    const card = singleFace({
      name: 'SYNTHETIC Forged Commander Ninjutsu',
      manaCost: ['U'],
      types: ['creature'],
      colors: ['U'],
      colorIdentity: ['U'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'activated',
          cost: [{ kind: 'mana', symbols: ['U'] }],
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          functionsIn: 'hand',
          alsoFunctionsInCommandZone: true,
          ninjutsu: true,
        },
      ],
    });
    const messages = validateCard(card).map((i) => i.message);
    expect(messages).toContain(
      'alsoFunctionsInCommandZone is written by the engine for commander ninjutsu',
    );
    expect(messages).toContain('ninjutsu is written by the engine for the Ninjutsu keyword');
  });
});

describe('from the command zone (CR 702.49d)', () => {
  test('not offered before blockers are declared', () => {
    const g = game(2, [BEARS]);
    expect(activates(g)).toHaveLength(0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    expect(activates(g)).toHaveLength(0);
  });

  test('offered once an attacker is unblocked, and the commander enters tapped and attacking that player', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(activates(g)).toEqual([{ kind: 'activate', object: g.id(NINJA), abilityIndex: 1 }]);
    g.act(0).activate(FROM_COMMAND, { pay: true });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.passAll();
    g.expect.zone(NINJA, 'battlefield', { seat: 0 });
    g.expect.tapped(NINJA, true);
    g.expect.combat({ targets: [{ attacker: NINJA, target: { player: 1 } }] });
    g.advanceTo('endOfCombat');
    g.expect.life(1, 39);
    g.expect.invariants();
  });

  test('the activation is no cast: the commander tax is unchanged (CR 903.8)', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.act(0).activate(FROM_COMMAND, { pay: true });
    g.passAll();
    expect(Object.values(g.state.commanderCasts)).toEqual([]);
  });

  test('with three seats, it attacks the player the returned creature attacked (CR 702.49c)', () => {
    const g = game(3, [BEARS, GOBLIN]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GOBLIN, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(0).activate(FROM_COMMAND, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.combat({
      targets: [
        { attacker: GOBLIN, target: { player: 1 } },
        { attacker: NINJA, target: { player: 2 } },
      ],
    });
  });

  test('another player cannot activate it', () => {
    const g = game(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(activates(g, 1)).toHaveLength(0);
  });
});

describe('from the hand (CR 702.49d)', () => {
  test('it works as Ninjutsu does', () => {
    const g = game(2, [BEARS], 'hand');
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    g.act(0).activate(NINJA, { pay: true });
    g.passAll();
    g.expect.zone(NINJA, 'battlefield', { seat: 0 });
    g.expect.combat({ targets: [{ attacker: NINJA, target: { player: 1 } }] });
  });
});

describe('plain Ninjutsu stays a hand ability', () => {
  test('a card with plain Ninjutsu in the command zone offers nothing', () => {
    const plain = ninja('SYNTHETIC Plain Commander Ninja', 'Ninjutsu {U}{B}', {
      kind: 'ninjutsu',
      cost: UB,
    });
    const g = scenario()
      .define(plain)
      .seat(0)
      .battlefield(BEARS, 'Island', 'Swamp')
      .commander(plain.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
    expect(activates(g)).toHaveLength(0);
  });
});
