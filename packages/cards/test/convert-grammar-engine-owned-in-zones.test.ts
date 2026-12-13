// Crackling Drake (Prismari Performance deck): the REAL Oracle text from the golden corpus goes through the grammar with no override, is defined in an engine scenario and is played through
// applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 604.3 and 613.4a (a characteristic-defining ability, layer 7a, which works in every zone),
// CR 108.3 (the owner of a card), CR 208.2a (a `*` power), CR 603.6a (an enters trigger). Games of three and four seats: only the cards YOU own count, whoever holds them.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const drake = real('Crackling Drake');
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

test('Crackling Drake reads as supported and is a valid card', () => {
  expect(validateCard(drake)).toEqual([]);
});

describe('Crackling Drake (real text)', () => {
  test('its power counts the instants and sorceries you own in exile and in your graveyard; its toughness is 4', () => {
    const g = scenario()
      .define(drake)
      .seat(0)
      .library(...LIB)
      .battlefield(drake.name)
      .graveyard('Lightning Bolt', 'Divination', 'Grizzly Bears')
      .exile('Lightning Bolt')
      .hand('Lightning Bolt')
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();
    // Two in the graveyard (the creature card is no instant or sorcery), one in exile; the one in hand is in neither zone.
    g.expect.pt(drake.name, 3, 4);
  });

  test('it is 0/4 with none, and follows a card that moves between the zones', () => {
    const none = scenario()
      .define(drake)
      .seat(0)
      .library(...LIB)
      .battlefield(drake.name)
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();
    none.expect.pt(drake.name, 0, 4);

    const g = scenario()
      .define(drake)
      .seat(0)
      .library(...LIB)
      .battlefield(drake.name)
      .battlefield('Island', { count: 3 })
      .hand('Divination')
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    // Divination resolved and went to the graveyard.
    g.expect.pt(drake.name, 1, 4);
  });

  test('with 3 seats only the cards its controller owns count, wherever they are', () => {
    const g = scenario({ seats: 3 })
      .define(drake)
      .seat(0)
      .library(...LIB)
      .battlefield(drake.name)
      .graveyard('Divination')
      .seat(1)
      .library(...LIB)
      .graveyard('Lightning Bolt', 'Divination')
      .exile('Lightning Bolt')
      .seat(2)
      .library(...LIB)
      .exile('Divination')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(drake.name, 1, 4);
  });

  test("with 4 seats a Drake of seat 2 counts seat 2's cards, not the active player's", () => {
    const g = scenario({ seats: 4 })
      .define(drake)
      .seat(0)
      .library(...LIB)
      .graveyard('Lightning Bolt', 'Lightning Bolt')
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield(drake.name)
      .graveyard('Divination')
      .exile('Lightning Bolt', 'Divination')
      .seat(3)
      .library(...LIB)
      .exile('Lightning Bolt')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(drake.name, 3, 4);
  });

  test('cast, it has flying and draws a card as it enters', () => {
    const g = scenario()
      .define(drake)
      .seat(0)
      .library(...LIB)
      .hand(drake.name)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .graveyard('Lightning Bolt')
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).cast(drake.name, { pay: true });
    g.passAll();
    g.expect.zone(drake.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.pt(drake.name, 1, 4);
    g.expect.derived(drake.name, { keywords: ['flying'] });
    g.expect.invariants();
  });
});
