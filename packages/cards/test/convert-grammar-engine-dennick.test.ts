// From Cute to Brute, group E1 (Dennick, Pious Apprentice // Dennick, Pious Apparition): the real card goes through the grammar with no override, is validated and is played through
// applyAction on a table of three seats. Pins disturb (cast the back face from the graveyard, exiled instead of a graveyard), the targeting lock on graveyard cards, the batch trigger and
// the self-exile replacement of the back face. CR numbers are as the code cites them (rules text unchecked).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const DENNICK = real('Dennick, Pious Apprentice');
const BACK = 'Dennick, Pious Apparition';
const RAISE = parsed(
  'SYNTHETIC Raise Dead',
  'Sorcery',
  'Return target creature card from your graveyard to your hand.',
  { manaCost: '{B}' },
);
const ZAP = parsed('SYNTHETIC Zap', 'Instant', '~ deals 3 damage to target creature.', {
  manaCost: '{R}',
});
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Dennick, Pious Apprentice // Dennick, Pious Apparition', () => {
  test('is supported and validates', () => {
    expect(validateCard(DENNICK)).toEqual([]);
    expect(DENNICK.faces[0]?.alternativeCosts?.some((a) => a.kind === 'disturb')).toBe(true);
  });

  test('cards in graveyards cannot be targeted while Dennick is on the battlefield', () => {
    const g = scenario({ seats: 3 })
      .define(DENNICK)
      .define(RAISE)
      .seat(0)
      .hand(RAISE.name)
      .library(...LIBRARY)
      .graveyard(BEARS)
      .battlefield(DENNICK.name)
      .battlefield('Swamp')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.illegal(0, { cast: RAISE.name, targets: [BEARS] });
  });

  test('without Dennick the same spell can target the card', () => {
    const g = scenario({ seats: 3 })
      .define(RAISE)
      .seat(0)
      .hand(RAISE.name)
      .library(...LIBRARY)
      .graveyard(BEARS)
      .battlefield('Swamp')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(RAISE.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('disturb: cast from the graveyard as the back face, which then enters as the back face', () => {
    const g = scenario({ seats: 3 })
      .define(DENNICK)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(DENNICK.name)
      .battlefield('Plains')
      .battlefield('Plains')
      .battlefield('Island')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(DENNICK.name, { alternative: 'disturb', face: 1, pay: true });
    g.passAll();
    g.expect.zone(DENNICK.name, 'battlefield', { seat: 0 });
    g.expect.derived(BACK, { types: ['creature'] });
  });

  const withBack = () =>
    scenario({ seats: 3 })
      .define(DENNICK)
      .define(ZAP)
      .seat(0)
      .hand('Lightning Bolt', ZAP.name)
      .library(...LIBRARY)
      .battlefield(DENNICK.name, { face: 1 })
      .battlefield('Mountain')
      .battlefield('Mountain')
      .battlefield(BEARS)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the back face investigates once each turn when creature cards go to graveyards', () => {
    const g = withBack();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: BEARS, seat: 0, nth: 0 }], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).cast(ZAP.name, { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.passAll();
    g.passAll();
    const clues = Object.values(g.state.objects).filter(
      (o) => o.token !== null && o.zone === 'battlefield',
    );
    expect(clues).toHaveLength(1);
  });

  test('the back face is exiled instead of going to a graveyard', () => {
    const g = withBack();
    g.act(0).cast('Lightning Bolt', { targets: [BACK], pay: true });
    g.passAll();
    g.expect.zone(DENNICK.name, 'exile', { seat: 0 });
  });

  test('disturb is not offered for a card in the hand', () => {
    const g = scenario({ seats: 3 })
      .define(DENNICK)
      .seat(0)
      .hand(DENNICK.name)
      .library(...LIBRARY)
      .battlefield('Plains')
      .battlefield('Plains')
      .battlefield('Island')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(
      g.legalActions(0).some((a) => a.kind === 'castSpell' && a.alternative === 'disturb'),
    ).toBe(false);
  });
});
