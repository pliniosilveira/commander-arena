// "Choose a nonland permanent you don't control, then each other player chooses a nonland permanent they don't control that hasn't been chosen this way. Destroy all other
// nonland permanents." (Fortunate Few): `chooseObjects` with `perPlayer`, `startingWithYou`, `byChoosingPlayer` and `unchosen`, then `destroy` of each nonland permanent but the
// chosen ones. Pins: CR 608.2d (choices as it resolves, in order), CR 101.4 (turn order from the active player for the others), CR 701.8 (destroy), CR 702.12b
// (an indestructible permanent is chosen or not and survives). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Lucky Few';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const OGRE = 'SYNTHETIC Vanilla 5/5';
const spell = singleFace({
  name: SPELL,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'kept',
          filter: { notTypes: ['land'], controller: 'opponent' },
          count: 1,
          exactly: true,
          perPlayer: true,
          startingWithYou: true,
          byChoosingPlayer: true,
          unchosen: true,
        },
        {
          kind: 'destroy',
          objects: {
            kind: 'each',
            filter: { notTypes: ['land'] },
            except: { kind: 'chosen', id: 'kept' },
          },
        },
      ],
    },
  },
});

const build = (mine: string[], one: string[], two: string[]) =>
  scenario({ seats: 3 })
    .define(spell)
    .seat(0)
    .library('Plains', 'Plains')
    .hand(SPELL)
    .battlefield('Plains', ...mine)
    .seat(1)
    .library('Plains', 'Plains')
    .battlefield(...one)
    .seat(2)
    .library('Plains', 'Plains')
    .battlefield(...two)
    .at('precombatMain', { active: 0 })
    .build();

const legalOf = (g: ReturnType<typeof build>): number => {
  const d = g.state.pending;
  return d?.kind === 'choosePermanent' ? d.legal.length : -1;
};

describe('each player spares one nonland permanent they do not control', () => {
  test('the card is valid', () => {
    expect(validateCard(spell)).toEqual([]);
  });

  test('the caster chooses first, then the others, never one already chosen; the rest is destroyed', () => {
    const g = build([BEARS], [GOBLIN, 'Plains'], [OGRE]);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    expect(legalOf(g)).toBe(2);
    g.act(0).choosePermanents({ name: GOBLIN, seat: 1 });
    g.expect.pending('choosePermanent', 1);
    // Seat 1: the Bears of seat 0 and the 5/5 of seat 2 (the Goblin is its own).
    expect(legalOf(g)).toBe(2);
    g.act(1).choosePermanents({ name: OGRE, seat: 2 });
    g.expect.pending('choosePermanent', 2);
    // Seat 2: only the Bears is left (the Goblin was chosen, the 5/5 is its own).
    expect(legalOf(g)).toBe(1);
    g.act(2).choosePermanents({ name: BEARS, seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
    g.expect.zone(OGRE, 'battlefield', { seat: 2 });
    g.expect.zone('Plains', 'battlefield', { seat: 1 });
  });

  test('a player with nothing left to choose chooses nothing; every other nonland permanent dies', () => {
    const g = build([BEARS, OGRE], [GOBLIN], []);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: GOBLIN, seat: 1 });
    g.act(1).choosePermanents({ name: OGRE, seat: 0 });
    g.act(2).choosePermanents({ name: BEARS, seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(OGRE, 'battlefield', { seat: 0 });
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
  });

  test('a permanent nobody chose is destroyed, lands stay', () => {
    const g = build([BEARS], [GOBLIN, OGRE, 'SYNTHETIC Vanilla 2/2'], []);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: OGRE, seat: 1 });
    g.act(1).choosePermanents({ name: BEARS, seat: 0 });
    g.act(2).choosePermanents({ name: 'SYNTHETIC Vanilla 2/2', seat: 1 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1 });
    g.expect.zone(OGRE, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
  });
});
