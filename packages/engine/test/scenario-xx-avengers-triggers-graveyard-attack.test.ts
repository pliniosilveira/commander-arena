// "Whenever you attack with your commander, if this card is in your graveyard, you may return it to the battlefield tapped and attacking." (Jocasta, Automaton Avenger; the SYNTHETIC
// Returning Automaton of src/cards/fixtures/synthetic-avengers-triggers.ts is its twin). Pins: CR 113.6b (an ability that works from the graveyard), CR 603.4 (the "if" is read as the
// attack is declared and again on resolution), CR 508.4 (it enters attacking, never declared as an attacker), CR 903.3 (a commander is flagged), CR 400.7.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const AUTOMATON = 'SYNTHETIC Returning Automaton';
const ISAMARU = 'Isamaru, Hound of Konda';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(AUTOMATON))).toEqual([]);
});

const board = (where: 'graveyard' | 'hand' = 'graveyard') => {
  const b = scenario()
    .define(syntheticCard(AUTOMATON))
    .seat(0)
    .library(...LIBRARY);
  if (where === 'graveyard') b.graveyard(AUTOMATON);
  else b.hand(AUTOMATON);
  return b
    .battlefield(ISAMARU, { commander: true, label: 'commander' })
    .battlefield(BEARS, { label: 'bears' })
    .seat(1)
    .library(...LIBRARY)
    .at('beginningOfCombat', { active: 0 })
    .build();
};

describe('returning attacking', () => {
  test('the commander attacks: the card comes back tapped and attacking, and connects', () => {
    const g = board();
    g.passAll();
    g.expect.pending('declareAttackers', 0);
    g.act(0).attack('commander');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(AUTOMATON, 'battlefield', { seat: 0 });
    g.expect.tapped(AUTOMATON, true);
    g.expect.invariants();
  });

  test('declined: it stays in the graveyard', () => {
    const g = board();
    g.passAll();
    g.act(0).attack('commander');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(AUTOMATON, 'graveyard', { seat: 0 });
  });

  test('a creature that is not the commander attacks: it stays in the graveyard', () => {
    const g = board();
    g.passAll();
    g.act(0).attack('bears');
    g.passAll();
    g.expect.zone(AUTOMATON, 'graveyard', { seat: 0 });
  });

  test('the card is in the hand, not the graveyard: nothing happens (the ability works only from the graveyard)', () => {
    const g = board('hand');
    g.passAll();
    g.act(0).attack('commander');
    g.passAll();
    g.expect.zone(AUTOMATON, 'hand', { seat: 0 });
  });
});
