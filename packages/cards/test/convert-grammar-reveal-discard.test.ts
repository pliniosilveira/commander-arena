// "Target opponent reveals their hand. You choose a nonland card from it. That player discards that card." (Duress, Thoughtseize, Inquisition of Kozilek, ...; CR 701.20a, 402.3, 608.2d, 701.9):
// the hand is revealed to everyone, the caster (not the owner) chooses among the cards the filter allows, and the player DISCARDS the card (so madness and "whenever you discard" apply).
// The cards are SYNTHETIC: names invented, the Oracle lines are the real example lines of the family of reports/families.json (the owner's run). Played through applyAction on three seats.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll, spellEffect } from './parser-p5-helpers';

const ELVES = 'Llanowar Elves'; // {G} creature
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const SNATCH = parsed(
  'SYNTHETIC Mind Pick',
  'Sorcery',
  'Target opponent reveals their hand. You choose a nonland card from it. That player discards that card.',
  { manaCost: '{B}' },
);

describe('the lines read (CR 701.9, 701.20a, 608.2d)', () => {
  test('a nonland card is chosen and discarded', () => {
    expect(
      spellEffect(
        'Target opponent reveals their hand. You choose a nonland card from it. That player discards that card.',
        'sorcery',
      ),
    ).toMatchObject({
      kind: 'moveToZone',
      discard: true,
      to: 'graveyard',
      objects: {
        kind: 'choose',
        revealHand: true,
        filter: { zone: 'hand', notTypes: ['land'], card: true },
      },
    });
  });

  test.each([
    ['a noncreature, nonland card', { notTypes: ['creature', 'land'] }],
    [
      'a creature or planeswalker card',
      { anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }] },
    ],
    ['an artifact card', { types: ['artifact'] }],
    ['an instant or sorcery card', { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] }],
    ['a creature card', { types: ['creature'] }],
    ['a card', {}],
  ] as const)('the filter "%s"', (phrase, filter) => {
    const text = `Target player reveals their hand. You choose ${phrase} from it. That player discards that card.`;
    expect(spellEffect(text, 'sorcery')).toMatchObject({
      kind: 'moveToZone',
      discard: true,
      objects: { revealHand: true, filter },
    });
  });

  test('a trailing instruction is its own sentence ("You lose 2 life.")', () => {
    expect(
      spellEffect(
        'Target player reveals their hand. You choose a nonland card from it. That player discards that card. You lose 2 life.',
        'sorcery',
      ),
    ).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'moveToZone', discard: true },
        { kind: 'loseLife', amount: 2 },
      ],
    });
  });

  test('"When ~ enters," in front of it is a trigger', () => {
    expect(
      readAll(
        'When this creature enters, target opponent reveals their hand. You choose a nonland card from it. That player discards that card.',
        'creature',
      ).abilities,
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield' },
        effect: { kind: 'moveToZone', discard: true },
      },
    ]);
  });

  test('another wording is not read', () => {
    for (const text of [
      // "each opponent" is another selector.
      'Each opponent reveals their hand. You choose a nonland card from it. That player discards that card.',
      // the hand is not revealed to a choice that is not the controller's
      'Target opponent reveals their hand. They choose a nonland card from it. That player discards that card.',
      // a mana value limit is not read here
      'Target player reveals their hand. You choose a nonland card from it with mana value 3 or less. That player discards that card.',
      // another instruction after the discard in the same sentence
      'Target opponent reveals their hand. You choose a nonland card from it. That player discards that card and draws a card.',
    ]) {
      expect(dropped(text, 'sorcery'), text).toMatchObject({ reason: 'unrecognised' });
    }
  });
});

describe('the discard plays (CR 701.9, 702.35a)', () => {
  test('is valid', () => {
    expect(validateCard(SNATCH)).toEqual([]);
  });

  const table = (define: CardDefinition[] = []) => {
    let builder = scenario({ seats: 3 }).define(SNATCH);
    for (const card of define) builder = builder.define(card);
    return builder
      .seat(0)
      .library(...FILLER)
      .hand(SNATCH.name)
      .pool('B')
      .seat(1)
      .library(...FILLER)
      .hand(ELVES, 'Forest', 'Grizzly Bears')
      .seat(2)
      .library(...FILLER)
      .hand('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  const cast = (g: ScenarioGame) => {
    g.act(0)
      .cast(SNATCH.name)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
  };

  test('the caster chooses a nonland card, which is discarded; a land stays in the hand', () => {
    const g = table();
    cast(g);
    // Two nonland cards are candidates: the caster is asked, the owner is not.
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards({ name: ELVES, seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone('Forest', 'hand', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    // The hand was revealed to everyone (CR 701.20a) and the card was DISCARDED, not just moved (CR 701.9).
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 1, from: 'hand' },
      { kind: 'discarded', seat: 1 },
    ]);
  });

  test('a hand of lands only discards nothing', () => {
    const g = scenario({ seats: 3 })
      .define(SNATCH)
      .seat(0)
      .library(...FILLER)
      .hand(SNATCH.name)
      .pool('B')
      .seat(1)
      .library(...FILLER)
      .hand('Forest', 'Island')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    cast(g);
    g.expect.zone('Forest', 'hand', { seat: 1 });
    g.expect.zone('Island', 'hand', { seat: 1 });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a single legal card is discarded with no question', () => {
    const g = scenario({ seats: 3 })
      .define(SNATCH)
      .seat(0)
      .library(...FILLER)
      .hand(SNATCH.name)
      .pool('B')
      .seat(1)
      .library(...FILLER)
      .hand(ELVES, 'Forest')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    cast(g);
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone('Forest', 'hand', { seat: 1 });
  });
});
