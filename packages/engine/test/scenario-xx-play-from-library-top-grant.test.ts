// "Whenever this creature attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this
// way, pay life equal to its mana value rather than pay its mana cost." (Gwenom, Remorseless): the effect `grantPlayFromLibraryTop`. Pins: CR 401.5 (looking at the top card), 305.1 and
// 305.2a (a land from the top is one of the land plays), 601.3 (the timing of the spell's types), 118.9 and 118.9a (life rather than the mana cost, no other alternative cost), 107.3b
// (X is 0), 611.2a and 611.2c (until end of turn, the players fixed as it begins, whether or not the creature stays). Rulings (Scryfall, from the deck support issue): a land only with land
// plays remaining; normal timing; X must be 0. The creature and the X spell are SYNTHETIC (defined in this file); the other cards are real fixtures.
import { describe, expect, test } from 'vitest';
import { getLegalActions, getView, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const STALKER = 'SYNTHETIC Top Stalker';
const STALKER_CARD = singleFaceCard({
  name: STALKER,
  manaCost: ['3', 'B', 'B'],
  types: ['creature'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 4,
  toughness: 4,
  oracleText:
    'Whenever this creature attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'grantPlayFromLibraryTop',
        player: { kind: 'you' },
        look: true,
        lifeForMana: true,
        duration: 'untilEndOfTurn',
      },
    },
  ],
});
const GROWTH = 'SYNTHETIC X Growth';
const GROWTH_CARD = singleFaceCard({
  name: GROWTH,
  manaCost: ['X', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'You gain X life.',
  spell: { x: true, effect: { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'x' } } },
});

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const ANGEL = 'Serra Angel';
const MURDER = 'Murder';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const top = (name: string, seat = 0) => ({ name, zone: 'library', seat }) as const;

const board = (library: readonly string[], seats = 2, hand: readonly string[] = []) => {
  let b = scenario({ seats }).define(STALKER_CARD).define(GROWTH_CARD);
  b = b
    .seat(0)
    .life(20)
    .battlefield(STALKER)
    .hand(...hand)
    .library(...library);
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .life(20)
      .library(BOLT, ...FILLER);
  const g = b.build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
};

const attack = (g: ScenarioGame) => {
  g.act(0).attack([STALKER], { player: 1 });
  g.passAll();
};

const lifeCasts = (g: ScenarioGame, seat: number) =>
  getLegalActions(g.state, seat).filter(
    (a) =>
      a.kind === 'castSpell' &&
      a.alternative === 'lifeForMana' &&
      g.state.objects[a.object]?.zone === 'library',
  );

describe('validateCard', () => {
  test('the SYNTHETIC cards validate', () => {
    expect(validateCard(STALKER_CARD)).toEqual([]);
    expect(validateCard(GROWTH_CARD)).toEqual([]);
  });

  test('only the life-for-mana cast until end of turn is accepted', () => {
    const bad = singleFaceCard({
      name: 'SYNTHETIC Bad Stalker',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: 'SYNTHETIC fixture.',
      spell: {
        effect: {
          kind: 'grantPlayFromLibraryTop',
          player: { kind: 'you' },
          lifeForMana: true,
          // @ts-expect-error: only until end of turn is built
          duration: 'untilYourNextTurn',
        },
      },
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('until end of turn, look at and play the top card of the library (CR 401.5, 305.1, 601.3, 118.9)', () => {
  test('before the creature attacks, the top card is neither seen nor cast', () => {
    const g = board([BOLT, ...FILLER]);
    expect(getView(g.state, 0).seats[0]?.libraryTop).toBeUndefined();
    expect(lifeCasts(g, 0)).toHaveLength(0);
  });

  test('once it attacks, its controller sees the top card; the opponent does not (CR 401.5)', () => {
    const g = board([BOLT, ...FILLER]);
    attack(g);
    expect(getView(g.state, 0).seats[0]?.libraryTop?.name).toBe(BOLT);
    expect(getView(g.state, 1).seats[0]?.libraryTop).toBeUndefined();
  });

  test('an instant on top is cast during combat for life equal to its mana value, never for its mana cost', () => {
    const g = board([BOLT, ...FILLER]);
    attack(g);
    expect(g.act(0).try.cast(top(BOLT)).ok).toBe(false);
    g.act(0).cast(top(BOLT), { alternative: 'lifeForMana', targets: [{ player: 1 }] });
    g.expect.life(0, 19);
    g.passAll();
    g.expect.life(1, 17);
    g.expect.invariants();
  });

  test('a creature spell waits for a main phase (CR 601.3), then several spells are cast in the turn', () => {
    const g = board([BEARS, ANGEL, ...FILLER]);
    attack(g);
    expect(lifeCasts(g, 0)).toHaveLength(0);
    g.advanceTo('postcombatMain');
    g.act(0).cast(top(BEARS), { alternative: 'lifeForMana' });
    g.passAll();
    g.act(0).cast(top(ANGEL), { alternative: 'lifeForMana' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    // Mana values 2 and 5.
    g.expect.life(0, 13);
    expect(g.state.turnLog.oncePerTurnGrants ?? []).toEqual([]);
    g.expect.invariants();
  });

  test('X is 0 for a spell with {X} (CR 107.3b): life equal to the mana value with X 0', () => {
    const g = board([GROWTH, ...FILLER]);
    attack(g);
    g.advanceTo('postcombatMain');
    // X is not announced (only 0 is legal, CR 107.3b): an X of 3 asked for is not used.
    g.act(0).cast(top(GROWTH), { alternative: 'lifeForMana', x: 3 });
    g.expect.life(0, 19);
    g.passAll();
    g.expect.life(0, 19);
  });

  test('a land on top is played as a land play, and not once the land play is used (CR 305.2a)', () => {
    const g = board(['Forest', 'Island', ...FILLER], 2, ['Swamp']);
    attack(g);
    g.advanceTo('postcombatMain');
    g.act(0).playLand(top('Forest'));
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    expect(g.act(0).try.playLand(top('Island')).ok).toBe(false);
    expect(g.act(0).try.playLand('Swamp').ok).toBe(false);
  });

  test('it lasts the turn even once the creature has left the battlefield (CR 611.2c)', () => {
    const g = board([MURDER, BOLT, ...FILLER]);
    attack(g);
    // The instant on top destroys the creature that made the effect (mana value 3).
    g.act(0).cast(top(MURDER), { alternative: 'lifeForMana', targets: [STALKER] });
    g.passAll();
    g.expect.zone(STALKER, 'graveyard', { seat: 0 });
    g.expect.life(0, 17);
    expect(lifeCasts(g, 0)).toHaveLength(1);
    g.act(0).cast(top(BOLT), { alternative: 'lifeForMana', targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = board([BOLT, ...FILLER]);
    attack(g);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(lifeCasts(g, 0)).toHaveLength(0);
    expect(getView(g.state, 0).seats[0]?.libraryTop).toBeUndefined();
  });

  test('with three players, only the controller casts from the top of their own library', () => {
    const g = board([BOLT, ...FILLER], 3);
    attack(g);
    g.advanceTo('postcombatMain');
    expect(lifeCasts(g, 0)).toHaveLength(1);
    // Each opponent, with priority and an instant on top of their library, may not cast it.
    g.act(0).pass();
    expect(lifeCasts(g, 1)).toHaveLength(0);
    g.act(1).pass();
    expect(lifeCasts(g, 2)).toHaveLength(0);
    for (const seat of [1, 2]) {
      expect(getView(g.state, seat).seats[seat]?.libraryTop).toBeUndefined();
    }
  });
});
