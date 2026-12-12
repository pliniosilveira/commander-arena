// Arcade Gannon (Science! (Fallout) deck, deck-support issue 124): the Oracle text of the card as the issue carries it goes through the grammar as a card with no override, must
// read as supported, lowers its permission to the nodes of the SYNTHETIC Quest Recaller of the engine fixtures, and the real card is played through applyAction in a 3-seat game.
// Rules text was not checked against the Comprehensive Rules (the file is not in the repository).
import {
  type CardDefinition,
  getLegalActions,
  syntheticCard,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

// The card data of the deck-support issue (Scryfall's text), as one corpus line.
const LINE =
  '{"oracleId":"e001d7e6-71c9-42fa-9d5c-9455da66e4ec","name":"Arcade Gannon","layout":"normal","colorIdentity":["U","W"],"edhrecRank":null,"faces":[{"name":"Arcade Gannon","manaCost":"{2}{W}{U}","typeLine":"Legendary Creature — Human Doctor","oracleText":"{T}: Draw a card, then discard a card. Put a quest counter on Arcade Gannon.\\nFor Auld Lang Syne — Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on Arcade Gannon.","power":"2","toughness":"3","loyalty":null,"defense":null,"colors":["U","W"]}],"source":"deck-support workflow (Scryfall API), issue #124","acceptance":true}';

const [GOLDEN] = parseGolden(LINE);
if (GOLDEN === undefined) throw new Error('the card line did not parse');
const imported = importCard(fromGoldenCard(GOLDEN), undefined, NO_OVERRIDES);
const GANNON: CardDefinition = imported.definition;

const TRINKET = 'SYNTHETIC Quest Trinket'; // {1} artifact
const GADGET = 'SYNTHETIC Quest Gadget'; // {2} artifact
const SQUIRE = 'SYNTHETIC Quest Squire'; // {1}{W} Human
const HOUND = 'SYNTHETIC Quest Hound'; // {1}{W} Dog
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const castable = (g: ScenarioGame, seat: 0 | 1 | 2 = 0): string[] =>
  getLegalActions(g.state, seat).flatMap((a) => {
    const obj = a.kind === 'castSpell' ? g.state.objects[a.object] : undefined;
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return obj?.zone === 'graveyard' && card !== undefined
      ? [g.state.definitions[card.definition]?.name ?? '?']
      : [];
  });

describe('Arcade Gannon is supported', () => {
  test('it reads completely and is valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(GANNON)).toEqual([]);
  });

  test('its permission is the one of the SYNTHETIC Quest Recaller', () => {
    const statics = (card: CardDefinition) =>
      (card.faces[0]?.abilities ?? []).filter((a) => a.kind === 'static');
    expect(statics(GANNON)).toEqual(statics(syntheticCard('SYNTHETIC Quest Recaller')));
    expect(statics(GANNON)).toHaveLength(1);
  });
});

describe('Arcade Gannon is played in a 3-seat game', () => {
  const game = (quest: number, yard: readonly string[], active: 0 | 1 | 2 = 0) =>
    scenario({ seats: 3 })
      .define(GANNON)
      .seat(0)
      .battlefield(GANNON.name, { counters: quest > 0 ? { quest } : {} })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .graveyard(...yard)
      .library(...LIBRARY)
      .seat(1)
      .graveyard(GADGET)
      .library(...LIBRARY)
      .seat(2)
      .graveyard(SQUIRE)
      .library(...LIBRARY)
      .at('precombatMain', { active, turn: 4 + active })
      .build();

  test("the artifact and the Human of the controller's own graveyard within the counters, and no other", () => {
    expect(castable(game(1, [TRINKET, GADGET, SQUIRE, HOUND])).sort()).toEqual([TRINKET]);
    expect(castable(game(2, [TRINKET, GADGET, SQUIRE, HOUND])).sort()).toEqual(
      [GADGET, SQUIRE, TRINKET].sort(),
    );
  });

  test('a card cast this way pays its mana cost and enters the battlefield, once each turn', () => {
    const g = game(2, [SQUIRE, TRINKET]);
    g.act(0).cast(SQUIRE, { pay: true });
    g.passAll();
    g.expect.zone(SQUIRE, 'battlefield', { seat: 0 });
    expect(castable(g)).toEqual([]);
    g.expect.zone(TRINKET, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("another player does not get it, and it is not used in another player's turn", () => {
    expect(castable(game(3, [TRINKET], 1), 1)).toEqual([]);
    expect(castable(game(3, [TRINKET], 1), 0)).toEqual([]);
    expect(castable(game(3, [TRINKET], 2), 2)).toEqual([]);
  });
});
