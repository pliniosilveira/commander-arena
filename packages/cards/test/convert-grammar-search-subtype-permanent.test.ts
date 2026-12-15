// "{4}, {T}: Search your library for a Rebel permanent card with mana value 3 or less, put it onto the battlefield, then shuffle." (Lin Sivvi, Defiant Falcon, Amrou Scout, Ramosian
// Sergeant and the other Rebels; CR 701.23a, 205.3, 110.1, 202.3): "Rebel permanent card" is a card with the subtype Rebel, and the search finds only one within the mana value bound.
// SYNTHETIC cards; the Oracle lines are the real example lines of the family of reports/families.json (the owner's run). Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const SEARCH =
  'Search your library for a Rebel permanent card with mana value 3 or less, put it onto the battlefield, then shuffle.';
const recruiter = parsed(
  'SYNTHETIC Rebel Recruiter',
  'Creature — Human Rebel',
  `{4}, {T}: ${SEARCH}`,
  {
    manaCost: '{W}',
    power: '1',
    toughness: '1',
  },
);
const cheap = parsed('SYNTHETIC Rebel Cheap', 'Creature — Human Rebel', '', {
  manaCost: '{1}{W}',
  power: '1',
  toughness: '1',
});
const dear = parsed('SYNTHETIC Rebel Dear', 'Creature — Human Rebel', '', {
  manaCost: '{3}{W}{W}',
  power: '3',
  toughness: '3',
});

describe('a Rebel permanent card with a mana value bound (CR 701.23a, 205.3, 202.3)', () => {
  test('the cards are valid', () => {
    expect(validateCard(recruiter), recruiter.name).toEqual([]);
  });

  const table = () =>
    scenario()
      .define(recruiter)
      .define(cheap)
      .define(dear)
      .seat(0)
      .battlefield(recruiter.name, 'Plains', 'Plains', 'Plains', 'Plains')
      .library(dear.name, 'Grizzly Bears', cheap.name, 'Forest')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('only a Rebel within the bound is found and put onto the battlefield', () => {
    const g = table();
    g.act(0).activate(recruiter.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(cheap.name);
    g.expect.zone(cheap.name, 'battlefield', { seat: 0 });
    g.expect.zone(dear.name, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('a Rebel above the bound, and a card that is not a Rebel, cannot be chosen', () => {
    const g = table();
    g.act(0).activate(recruiter.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards(dear.name)).toThrow();
    expect(() => g.act(0).chooseCards('Grizzly Bears')).toThrow();
  });

  test('another kind of word after the subtype is not read', () => {
    for (const text of [
      'Search your library for a Rebel permanents card with mana value 3 or less, put it onto the battlefield, then shuffle.',
      'Search your library for a Rebel permanent with mana value 3 or less, put it onto the battlefield, then shuffle.',
    ]) {
      expect(dropped(`{1}, {T}: ${text}`, 'creature'), text).toBeTruthy();
    }
  });
});
