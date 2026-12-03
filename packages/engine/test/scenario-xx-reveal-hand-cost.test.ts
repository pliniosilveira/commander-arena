// "As an additional cost to cast this spell, reveal a Dinosaur card from your hand or pay {1}." (the handOnly Behold cost).
// Pins: CR 118.8 (additional costs), CR 601.2b (announced), CR 701.20a (reveal: a card of the hand is shown, a permanent cannot be revealed).
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const SPELL = singleFace({
  name: 'SYNTHETIC Reveal or Pay',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'As an additional cost to cast this spell, reveal a Dinosaur card from your hand or pay {1}. Draw a card.',
  additionalCostChoice: [
    [{ kind: 'behold', filter: { subtypes: ['Dinosaur'] }, handOnly: true }],
    [{ kind: 'mana', symbols: ['1'] }],
  ],
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});
const DINO = singleFace({
  name: 'SYNTHETIC Dino',
  manaCost: ['2', 'G'],
  types: ['creature'],
  subtypes: ['Dinosaur'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 3,
  oracleText: '',
});

describe('reveal a card of a kind from your hand, or pay {1} (CR 118.8, 701.20a)', () => {
  test('a Dinosaur card of the hand can be revealed instead of paying {1}', () => {
    const g = scenario()
      .define(SPELL)
      .define(DINO)
      .seat(0)
      .hand(SPELL.name, DINO.name)
      .battlefield('Island')
      .library('Island', 'Island')
      .seat(1)
      .build();
    g.act(0).cast(SPELL.name);
    g.act(0).payAuto();
    expect(chooseCardsDecision(g)).toMatchObject({
      purpose: 'behold',
      forCost: true,
      reveal: true,
    });
    expect(chooseCardsDecision(g).legal).toEqual([g.id(DINO.name)]);
    g.act(0).chooseCards(DINO.name);
    g.expect.zone(DINO.name, 'hand', { seat: 0 });
    g.expect.eventLog([{ kind: 'cardsRevealed', from: 'hand' }, { kind: 'spellCast' }]);
  });

  test('a Dinosaur on the battlefield is not a card of the hand: with one land the spell is not castable', () => {
    const g = scenario()
      .define(SPELL)
      .define(DINO)
      .seat(0)
      .hand(SPELL.name)
      .battlefield('Island')
      .battlefield(DINO.name)
      .seat(1)
      .build();
    g.expect.illegal(0, { cast: SPELL.name });
  });

  test('with {1} to spare the other way is paid; no Dinosaur is needed', () => {
    const g = scenario()
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .battlefield('Island', { count: 2 })
      .library('Island', 'Island')
      .seat(1)
      .build();
    g.expect.legal(0, { cast: SPELL.name });
  });
});
