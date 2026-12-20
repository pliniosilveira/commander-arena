/** The deck roles of a card (issue 1174). All cards are SYNTHETIC; see validate-helpers.ts. */
import { describe, expect, test } from 'vitest';
import { cardRoles } from '../src/build/index';
import { card } from './validate-helpers';

const roles = (typeLine: string, text: string, name = 'Synthetic Card') =>
  cardRoles(card(name, { typeLine, text }));

describe('cardRoles', () => {
  test('a land is only a land, whatever mana it makes', () => {
    expect(roles('Land', '{T}: Add {G}. When this enters, draw a card.')).toEqual(['land']);
  });

  test('a mana ability on a permanent is ramp, a one-shot ritual is not', () => {
    expect(roles('Artifact', '{T}: Add {C}{C}.')).toEqual(['ramp']);
    expect(roles('Creature — Elf', '{T}: Add {G}.')).toEqual(['ramp']);
    expect(roles('Instant', 'Add {B}{B}{B}.')).toEqual([]);
  });

  test('a land search is ramp, but not a tutor', () => {
    expect(
      roles(
        'Sorcery',
        'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
      ),
    ).toEqual(['ramp']);
  });

  test('a search for any other card is a tutor', () => {
    expect(
      roles(
        'Sorcery',
        'Search your library for a card, put that card into your hand, then shuffle.',
      ),
    ).toEqual(['tutor']);
  });

  test('draw, removal, wipes and counterspells', () => {
    expect(roles('Sorcery', 'Draw two cards.')).toEqual(['draw']);
    expect(roles('Instant', 'Destroy target creature.')).toEqual(['removal']);
    expect(roles('Instant', 'Exile target nonland permanent.')).toEqual(['removal']);
    expect(roles('Sorcery', 'Destroy all creatures. They can’t be regenerated.')).toEqual(['wipe']);
    expect(roles('Instant', 'Counter target spell.')).toEqual(['counter']);
  });

  test('exiling a card from a graveyard is not removal', () => {
    expect(roles('Instant', 'Exile target card from a graveyard.')).toEqual([]);
  });

  test('protection for your own permanents, from an Equipment too', () => {
    expect(roles('Artifact — Equipment', 'Equipped creature has haste and shroud.')).toEqual([
      'protection',
    ]);
    expect(
      roles('Instant', 'Creatures you control gain indestructible until end of turn.'),
    ).toEqual(['protection']);
  });

  test("the card's own name is never read as rules text", () => {
    expect(
      roles(
        'Creature — Synthetic',
        'When Destroy Target Golem enters, you gain 2 life.',
        'Destroy Target Golem',
      ),
    ).toEqual([]);
  });

  test('a card can have several jobs', () => {
    expect(
      roles('Artifact', '{T}: Add {C}. {2}, {T}, Sacrifice this artifact: Draw a card.'),
    ).toEqual(['ramp', 'draw']);
  });
});
