// "Whenever an opponent discards a card, that player loses 2 life" / "~ deals 2 damage to that player" / "they lose 3 life" (Megrim, Waste Not-like discard punishers; CR 701.9a, 603.2):
// the player of a discard trigger is the player who discarded, the engine's `triggerPlayer`. SYNTHETIC cards; the Oracle wording is that of reports/families.json.
// Played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const parse = (name: string, typeLine: string, text: string, manaCost = '{2}{B}'): ImportedCard =>
  parseOnly(
    syntheticCard({
      name,
      typeLine,
      oracleText: text.replaceAll('~', name),
      manaCost,
      colors: ['B'],
    }),
  );

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const LOSES = supported(
  parse(
    'SYNTHETIC Megrimish',
    'Enchantment',
    'Whenever an opponent discards a card, that player loses 2 life.',
  ),
);
const DAMAGES = supported(
  parse(
    'SYNTHETIC Needler',
    'Enchantment',
    'Whenever an opponent discards a card, ~ deals 2 damage to that player.',
  ),
);
const THEY = supported(
  parse(
    'SYNTHETIC Theyish',
    'Enchantment',
    'Whenever an opponent discards a card, they lose 3 life.',
  ),
);
const DISCARD = supported(
  parse('SYNTHETIC Mind Rotter', 'Sorcery', 'Target player discards a card.', '{B}'),
);
const OWN = supported(parse('SYNTHETIC Own Rotter', 'Sorcery', 'Discard a card.', '{B}'));

describe('the grammar reads the text', () => {
  test('the loss and the damage are aimed at the trigger player', () => {
    expect(JSON.stringify(LOSES.faces[0])).toContain('triggerPlayer');
    expect(JSON.stringify(DAMAGES.faces[0])).toContain('triggerPlayer');
    expect(JSON.stringify(THEY.faces[0])).toContain('triggerPlayer');
  });
});

function play(punisher: CardDefinition, seat: 0 | 1) {
  const g = scenario()
    .define(punisher)
    .define(DISCARD)
    .define(OWN)
    .seat(0)
    .hand(DISCARD.name, OWN.name)
    .battlefield(punisher.name, 'Swamp', 'Swamp')
    .library('Island', { count: 4 })
    .seat(1)
    .hand('Island', 'Island')
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  if (seat === 1) {
    g.act(0).cast(DISCARD.name, { pay: true, targets: [{ player: 1 }] });
  } else {
    g.act(0).cast(OWN.name, { pay: true });
  }
  g.passAll();
  const pending = g.state.pending;
  if (pending?.kind === 'chooseCards') g.act(pending.seat).chooseCards(pending.legal[0] as never);
  g.passAll();
  return g;
}

describe('the trigger in play', () => {
  test.each([
    [LOSES, 38],
    [DAMAGES, 38],
    [THEY, 37],
  ])('an opponent discarding costs them life (%#)', (card, life) => {
    const g = play(card, 1);
    g.expect.life(1, life);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a discard of your own does not trigger it', () => {
    const g = play(LOSES, 0);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });
});
