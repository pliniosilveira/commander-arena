// "As an additional cost to cast this spell, you may waterbend {6}." (Avatar), with the Oracle text of Spirit Water Revival as the task gave it. The card is built here as a SYNTHETIC
// card (its mana cost and the library are made up; the Oracle text is the real one), goes through the grammar with no override, is defined in an engine scenario and is played through
// applyAction. The CR text of waterbend was not available: the behavior follows the Scryfall rulings (unverified). Pins: CR 118.8 and 601.2b (an optional additional cost), CR 608.2c.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const NAME = 'Spirit Water Revival';
const TEXT =
  "As an additional cost to cast this spell, you may waterbend {6}. (While paying a waterbend cost, you can tap your artifacts and creatures to help. Each one pays for {1}.)\nDraw two cards. If this spell's additional cost was paid, instead shuffle your graveyard into your library, draw seven cards, and you have no maximum hand size for the rest of the game.\nExile ~.";
const card = parsed(NAME, 'Sorcery', TEXT, { manaCost: '{2}{U}' });
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe(NAME, () => {
  test('the AST is the engine shape', () => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.additionalCosts).toEqual([
      { kind: 'waterbend', amount: 6, optional: true },
    ]);
  });

  const start = (creatures: readonly string[]) =>
    scenario()
      .define(card)
      .seat(0)
      .hand(NAME)
      .library(...LIBRARY)
      .graveyard('Lightning Bolt')
      .battlefield('Island', 'Island', 'Island', ...creatures)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const hand = (g: ReturnType<typeof start>) => g.state.seats[0]?.hand.length ?? 0;
  const six = [
    'Grizzly Bears',
    'Giant Spider',
    'Llanowar Elves',
    'Wall of Stone',
    'Sol Ring',
    'Grizzly Bears',
  ];

  test('paid by tapping six permanents: shuffle the graveyard in, draw seven, no maximum hand size, exiled', () => {
    const g = start(six);
    g.act(0).cast(NAME);
    g.act(0).accept();
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePayOptions');
    g.act(0).choose({
      kind: 'choosePayOptions',
      objects: six.map((_, i) =>
        g.id({
          name: six[i] ?? '',
          zone: 'battlefield',
          seat: 0,
          nth: six.slice(0, i).filter((n) => n === six[i]).length,
        }),
      ),
    });
    g.act(0).payAuto();
    g.passAll();
    expect(hand(g)).toBe(7);
    expect(g.state.seats[0]?.noMaximumHandSize).toBe(true);
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('declined: draw two and exile it', () => {
    const g = start(six);
    g.act(0).cast(NAME);
    g.act(0).decline();
    g.act(0).payAuto();
    g.passAll();
    expect(hand(g)).toBe(2);
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
  });
});

describe('what is not read', () => {
  test('a mandatory waterbend additional cost is left unsupported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Bend',
        typeLine: 'Sorcery',
        manaCost: '{U}',
        oracleText: 'As an additional cost to cast SYNTHETIC Bend, waterbend {2}.\nDraw a card.',
      }),
    );
    expect(imported.support.status).not.toBe('supported');
  });
});
