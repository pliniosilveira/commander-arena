// "You may search your library and/or graveyard for a card named <name>, reveal it, and put it into your hand. If you search your library this way, shuffle."
// (Liliana's Influence, Jace's Ruse, Gideon's Battle Cry and the War of the Spark cycle; CR 701.23a, 701.23b, 608.2d): the search is the controller's choice.
// SYNTHETIC spell carrying the real wording, with a card the fixtures know. Played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SPELL = parsed(
  'SYNTHETIC Influence',
  'Sorcery',
  'Destroy target creature. You may search your library and/or graveyard for a card named Lightning Bolt, reveal it, and put it into your hand. If you search your library this way, shuffle.',
  { manaCost: '{1}{B}' },
);
const FILLER = Array.from({ length: 8 }, () => 'Swamp');

const build = () =>
  scenario({ seats: 2 })
    .define(SPELL)
    .seat(0)
    .hand(SPELL.name)
    .battlefield('Swamp', 'Swamp')
    .graveyard('Lightning Bolt')
    .library(...FILLER)
    .seat(1)
    .battlefield('Grizzly Bears')
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('"You may search your library and/or graveyard for a card named ..."', () => {
  test('the search is optional', () => {
    const text = JSON.stringify(SPELL);
    expect(text).toContain('"optional":true');
    expect(text).toContain('"zones":["library","graveyard"]');
  });

  test('accepting finds the card in the graveyard and puts it into the hand', () => {
    const g = build();
    g.act(0).cast(SPELL.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: 'Lightning Bolt', zone: 'graveyard' });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('declining searches nothing: the card stays in the graveyard', () => {
    const g = build();
    g.act(0).cast(SPELL.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});
