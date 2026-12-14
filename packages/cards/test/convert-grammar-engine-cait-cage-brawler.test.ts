// Cait, Cage Brawler: "During your turn, ~ has indestructible." and "Whenever ~ attacks, you and defending player each draw a card, then discard a card. Put two +1/+1 counters on ~ if you
// discarded the card with the greatest mana value among those cards or tied for greatest." (CR 202.3 mana value, 608.2c, 701.9 discard, 702.12 indestructible). The wording is the real
// one under a SYNTHETIC name. Rulings (Scryfall, 2024-03-08): an {X} in the mana cost of a discarded card counts 0; if you cannot discard, you put no counters on it.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const CAIT = parsed(
  'SYNTHETIC Cait',
  'Legendary Creature — Human Warrior',
  'During your turn, ~ has indestructible.\nWhenever ~ attacks, you and defending player each draw a card, then discard a card. Put two +1/+1 counters on ~ if you discarded the card with the greatest mana value among those cards or tied for greatest.',
  { manaCost: '{R}{G}', power: '1', toughness: '1', colors: ['R', 'G'] },
);

/** Cait attacks; each player holds `mine` / `theirs` and draws an Island from the top before discarding `mineDiscard` / `theirsDiscard`. */
function play(
  mine: readonly string[],
  theirs: readonly string[],
  mineDiscard: string,
  theirsDiscard: string,
) {
  const g = scenario()
    .define(CAIT)
    .seat(0)
    .life(20)
    .library('Island', 'Island', 'Island')
    .hand(...mine)
    .battlefield(CAIT.name)
    .seat(1)
    .life(20)
    .library('Island', 'Island', 'Island')
    .hand(...theirs)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: CAIT.name, target: { player: 1 } }]);
  g.passAll();
  g.act(0).chooseCards(mineDiscard);
  g.act(1).chooseCards(theirsDiscard);
  return g;
}

describe('the parsed card', () => {
  test('is valid', () => {
    expect(validateCard(CAIT)).toEqual([]);
  });
});

describe('the validator', () => {
  test('refuses the condition with no discard before it in the sequence', () => {
    const face = CAIT.faces[0];
    if (face === undefined) throw new Error('no face');
    const json = JSON.stringify(face.abilities).replace('"kind":"discard"', '"kind":"gainLife"');
    const issues = validateCard({
      ...CAIT,
      faces: [{ ...face, abilities: JSON.parse(json) }],
    }).map((i) => i.message);
    expect(issues.some((m) => m.includes('youDiscardedGreatestThisWay'))).toBe(true);
  });
});

describe('Cait, Cage Brawler (CR 202.3, 608.2c, 701.9)', () => {
  test('you discard the card with the greatest mana value: two +1/+1 counters', () => {
    const g = play(['Grizzly Bears'], ['Forest'], 'Grizzly Bears', 'Forest');
    g.expect.pt(CAIT.name, 3, 3);
    g.expect.counters(CAIT.name, { '+1/+1': 2 });
  });

  test('the defending player discards the greater mana value: no counters', () => {
    const g = play(['Forest'], ['Grizzly Bears'], 'Forest', 'Grizzly Bears');
    g.expect.pt(CAIT.name, 1, 1);
  });

  test('tied for greatest: two +1/+1 counters', () => {
    const g = play(['Grizzly Bears'], ['Grizzly Bears'], 'Grizzly Bears', 'Grizzly Bears');
    g.expect.pt(CAIT.name, 3, 3);
  });

  test('both players drew a card and discarded one', () => {
    const g = play(['Grizzly Bears'], ['Forest'], 'Island', 'Island');
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
  });
});
