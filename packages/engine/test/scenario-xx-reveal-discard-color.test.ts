// "Whenever ~ deals combat damage to a player, you may pay {2}{B}. If you do, choose a color, then that player reveals their hand and discards all cards of that color."
// (Crosis, the Purger): `discard` with `hand`, `cards: { chosenColor: true }` and `revealsHand`. Pins: CR 608.2d (the color is chosen as the ability resolves, before the hand
// is revealed), CR 701.20a (reveal), CR 701.9 (discard), CR 105.2 (a card of several colors is each of them). Three seats: only the damaged player is affected.
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const DRAGON = 'SYNTHETIC Color Purger';
const RED = 'Raging Goblin';
const GREEN = 'Grizzly Bears';
const dragon = singleFace({
  name: DRAGON,
  manaCost: ['3', 'U', 'B', 'R'],
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['U', 'B', 'R'],
  colorIdentity: ['U', 'B', 'R'],
  power: 6,
  toughness: 6,
  oracleText:
    'Whenever SYNTHETIC Color Purger deals combat damage to a player, you may pay {2}{B}. If you do, choose a color, then that player reveals their hand and discards all cards of that color.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana', symbols: ['2', 'B'] }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseColor' },
            {
              kind: 'discard',
              player: { kind: 'triggerPlayer' },
              count: 0,
              hand: true,
              revealsHand: true,
              cards: { chosenColor: true },
            },
          ],
        },
      },
    },
  ],
});

const build = (...theirHand: string[]) =>
  scenario({ seats: 3 })
    .define(dragon)
    .seat(0)
    .library('Swamp', 'Swamp')
    .battlefield(DRAGON, 'Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library('Plains', 'Plains')
    .hand(...theirHand)
    .seat(2)
    .library('Plains', 'Plains')
    .hand(RED)
    .at('beginningOfCombat', { active: 0 })
    .build();

function hit(g: ReturnType<typeof build>): void {
  g.passAll();
  g.act(0).attack(DRAGON, { player: 1 });
  g.advanceTo('combatDamage');
  g.passAll();
  g.expect.pending('confirmOptional', 0);
}

describe('choose a color, reveal the hand, discard all cards of that color', () => {
  test('the card is valid', () => {
    expect(validateCard(dragon)).toEqual([]);
  });

  test('every card of the chosen color of the damaged player goes, and only those', () => {
    const g = build(RED, 'Lightning Bolt', GREEN, 'Plains');
    hit(g);
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('R');
    g.expect.zone(RED, 'graveyard', { seat: 1 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone(GREEN, 'hand', { seat: 1 });
    g.expect.zone('Plains', 'hand', { seat: 1 });
    g.expect.zone(RED, 'hand', { seat: 2 });
    const revealed = g.events.filter((e) => e.kind === 'cardsRevealed');
    expect(
      revealed.map((e) => (e.kind === 'cardsRevealed' ? [e.seat, e.names.length] : [])),
    ).toEqual([[1, 4]]);
  });

  test('a hand with no card of the color is revealed and nothing is discarded', () => {
    const g = build(GREEN);
    hit(g);
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.act(0).chooseOption('W');
    g.expect.zone(GREEN, 'hand', { seat: 1 });
    expect(g.events.filter((e) => e.kind === 'cardsRevealed')).toHaveLength(1);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });

  test('declining the payment does nothing', () => {
    const g = build(RED);
    hit(g);
    g.act(0).decline();
    g.expect.zone(RED, 'hand', { seat: 1 });
  });
});
