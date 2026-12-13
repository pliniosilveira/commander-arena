// "Destroy all creatures. They can't be regenerated. If there are seven or more cards in your graveyard, instead destroy all creatures, then create two 1/1 white Spirit creature tokens with
// flying. Creatures destroyed this way can't be regenerated." (deck support issue 178; CR 701.8, 701.19c, 614.1a, 608.2c): the last sentence belongs to both ways of the spell. The card name
// is SYNTHETIC; the Oracle text is the real wording.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const wrath = parsed(
  'SYNTHETIC Parsed Wrath',
  'Sorcery',
  "Destroy all creatures. They can't be regenerated. If there are seven or more cards in your graveyard, instead destroy all creatures, then create two 1/1 white Spirit creature tokens with flying. Creatures destroyed this way can't be regenerated.",
  { manaCost: '{2}{W}{W}', colors: ['W'] },
);

describe('the lowering', () => {
  test('both ways destroy all creatures without regeneration, and only the second makes the tokens', () => {
    expect(wrath.faces[0]?.spell?.effect).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'cardsInGraveyard' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'destroy', cantBeRegenerated: true },
          { kind: 'createToken', count: 2 },
        ],
      },
      else: { kind: 'destroy', cantBeRegenerated: true },
    });
  });
});

const build = (graveyard: number) => {
  const b = scenario({ seats: 3 })
    .define(wrath)
    .seat(0)
    .hand(wrath.name)
    .battlefield('Plains', { count: 4 })
    .battlefield('Grizzly Bears');
  if (graveyard > 0) b.graveyard(...Array.from({ length: graveyard }, () => 'Island'));
  return b
    .seat(1)
    .battlefield('Grizzly Bears')
    .seat(2)
    .battlefield('Grizzly Bears')
    .at('precombatMain', { active: 0 })
    .build();
};

describe('playing it with 3 seats', () => {
  test('with fewer than seven cards in your graveyard it only destroys the creatures', () => {
    const g = build(6);
    g.act(0).cast(wrath.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { count: 3 });
    g.expect.zone('Spirit', 'battlefield', { count: 0 });
  });

  test('with seven or more it destroys them and then makes two Spirits, which survive', () => {
    const g = build(7);
    g.act(0).cast(wrath.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { count: 3 });
    g.expect.zone('Spirit', 'battlefield', { seat: 0, count: 2 });
  });
});
