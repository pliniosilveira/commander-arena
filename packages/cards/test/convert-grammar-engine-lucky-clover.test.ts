// Kellan deck (issue 1148): Lucky Clover (REAL Oracle text, from the issue's Scryfall import) read through the grammar only and played through applyAction. CR 205.3k and
// 715.3b (a spell cast as an Adventure has only its Adventure characteristics, the subtype Adventure among them), CR 707.10 (a copy of a spell) and the rulings of 2019-10-04
// (the copy is not cast; it is never cast as the creature later). The adventurer card, the instant and the lands are SYNTHETIC scenario cards.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard, syntheticFace } from './convert-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');

const CLOVER = parsed(
  'Lucky Clover',
  'Artifact',
  'Whenever you cast an Adventure instant or sorcery spell, copy it. You may choose new targets for the copy.',
  { manaCost: '{2}' },
);

const adventurer = parseOnly(
  syntheticCard(
    {},
    {
      name: 'SYNTHETIC Picnicker // SYNTHETIC Snack',
      layout: 'adventure',
      faces: [
        syntheticFace({
          name: 'SYNTHETIC Picnicker',
          manaCost: '{1}{G}',
          typeLine: 'Creature — Elf',
          oracleText: '',
          power: '2',
          toughness: '2',
        }),
        syntheticFace({
          name: 'SYNTHETIC Snack',
          manaCost: '{G}',
          typeLine: 'Sorcery — Adventure',
          oracleText:
            'You gain 3 life. (Then exile this card. You may cast the creature later from exile.)',
        }),
      ],
      colorIdentity: ['G'],
    },
  ),
);
const PICNICKER = adventurer.definition as CardDefinition;

const SNACK = parsed('SYNTHETIC Plain Snack', 'Sorcery', 'You gain 3 life.', { manaCost: '{G}' });

const game = () =>
  scenario({ seats: 3 })
    .define(CLOVER)
    .define(PICNICKER)
    .define(SNACK)
    .seat(0)
    .battlefield(CLOVER.name)
    .hand(PICNICKER.name)
    .hand(SNACK.name)
    .battlefield('Forest', { count: 4 })
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Lucky Clover (CR 715.3b, 707.10)', () => {
  test('the adventurer card is read and valid', () => {
    expect(adventurer.support.status).toBe('supported');
    expect(validateCard(PICNICKER)).toEqual([]);
  });

  test('a spell cast as an Adventure is copied: both resolve, the card goes on an adventure and the copy is gone', () => {
    const g = game();
    g.expect.life(0, 40);
    g.act(0).cast(PICNICKER.name, { face: 1, pay: true });
    g.passAll();
    g.expect.life(0, 46);
    g.expect.zone(PICNICKER.name, 'exile', { seat: 0 });
    // The copy ceased to exist (CR 707.10a): the only object left is the card, on its adventure.
    expect(g.find({ name: 'SYNTHETIC Snack' }).map((o) => o.card)).toEqual([expect.any(String)]);
    // CR 715.3d: the card itself may be cast as the creature from exile.
    g.act(0).cast(PICNICKER.name, { face: 0, pay: true });
    g.passAll();
    g.expect.zone(PICNICKER.name, 'battlefield');
    g.expect.life(0, 46);
    g.expect.invariants();
  });

  test('the creature half cast as a creature and a sorcery with no Adventure are not copied', () => {
    const g = game();
    g.act(0).cast(SNACK.name, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
    g.act(0).cast(PICNICKER.name, { face: 0, pay: true });
    g.passAll();
    g.expect.zone(PICNICKER.name, 'battlefield');
    g.expect.life(0, 43);
    g.expect.invariants();
  });
});
