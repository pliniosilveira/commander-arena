// Mishra's Burnished Banner deck, group D: Farid, Enterprising Salvager.
// "Whenever a nontoken artifact you control is put into a graveyard from the battlefield, create a colorless artifact token named Scrap." (CR 111.4, 111.3, 700.4): a token with a name
// and no abilities. Its sacrifice cost and its modes go through the existing machinery.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const FARID = real('Farid, Enterprising Salvager');

describe('Farid, Enterprising Salvager', () => {
  const game = () =>
    scenario()
      .define(FARID)
      .seat(0)
      .battlefield(FARID.name, 'Sol Ring', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Forest')
      .build();

  test('a nontoken artifact put into a graveyard from the battlefield makes a Scrap token', () => {
    const g = game();
    g.act(0).activate(FARID.name, { ability: 1, sacrifice: 'Sol Ring' }).modes(0).pay();
    g.passAll();
    g.expect.zone('Scrap', 'battlefield', { seat: 0 });
    g.expect.derived('Scrap', { types: ['artifact'], subtypes: [], colors: [] });
    g.expect.invariants();
  });

  test('a token artifact put into a graveyard makes no Scrap token (nontoken only)', () => {
    const g = game();
    g.act(0).activate(FARID.name, { ability: 1, sacrifice: 'Sol Ring' }).modes(0).pay();
    g.passAll();
    g.act(0).activate(FARID.name, { ability: 1, sacrifice: 'Scrap' }).modes(0).pay();
    g.passAll();
    g.expect.noObject('Scrap', { zone: 'battlefield' });
    g.expect.invariants();
  });
});
