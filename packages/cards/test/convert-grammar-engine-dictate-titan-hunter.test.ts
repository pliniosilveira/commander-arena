// Dictate of the Twin Gods and Titan Hunter (issue 156, the deck support request), read through the grammar only, from their real card data (the lines below are the
// golden corpus lines of those cards, kept here so the test stands on its own). Dictate: "If a source would deal damage to a permanent or player, it deals double that damage
// to that permanent or player instead." (CR 614.1a, 120.3, 614.5, 616.1: any source, whoever controls it, any recipient; two of them quadruple). Titan Hunter: "At the beginning
// of each player's end step, if no creatures died this turn, this creature deals 4 damage to that player." (CR 603.4 intervening "if", 700.4 dies). Both are played at 3 seats. The
// CR text was not available here: the rules are cited as the code and docs already cite them.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const LINES = [
  '{"oracleId":"3d960d33-623a-4415-ae00-f8cffbc15f5a","name":"Dictate of the Twin Gods","layout":"normal","colorIdentity":["R"],"edhrecRank":2409,"faces":[{"name":"Dictate of the Twin Gods","manaCost":"{3}{R}{R}","typeLine":"Enchantment","oracleText":"Flash\\nIf a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.","power":null,"toughness":null,"loyalty":null,"defense":null,"colors":["R"]}],"source":"deck-support workflow (Scryfall API), issue #156","acceptance":true}',
  '{"oracleId":"abd9ed47-e3ef-40f3-9c18-769228e68792","name":"Titan Hunter","layout":"normal","colorIdentity":["B"],"edhrecRank":15506,"faces":[{"name":"Titan Hunter","manaCost":"{4}{B}","typeLine":"Creature — Human Warrior","oracleText":"At the beginning of each player\'s end step, if no creatures died this turn, this creature deals 4 damage to that player.\\n{1}{B}, Sacrifice a creature: You gain 4 life.","power":"4","toughness":"5","loyalty":null,"defense":null,"colors":["B"]}],"source":"deck-support workflow (Scryfall API), issue #156","acceptance":true}',
];
const GOLDEN = parseGolden(LINES.join('\n'));

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the lines above`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const dictate = real('Dictate of the Twin Gods');
const hunter = real('Titan Hunter');
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

test('the cards are valid and say what the engine runs', () => {
  expect(validateCard(dictate)).toEqual([]);
  expect(validateCard(hunter)).toEqual([]);
  expect(dictate.faces[0]?.abilities).toContainEqual({
    kind: 'replacement',
    replacement: { kind: 'damageDouble', sources: {} },
  });
  expect(hunter.faces[0]?.abilities[0]).toMatchObject({
    kind: 'triggered',
    trigger: { kind: 'endStep', whose: 'each' },
    interveningIf: { kind: 'amountIs', compare: { cmp: 'atMost', value: 0 } },
  });
});

/** Seat 0 has `n` Dictates, a Grizzly Bears (2/2) and three Bolts; seat 1 controls a Serra Angel; seat 2 a Grizzly Bears. */
const dictateGame = (n: number) => {
  const b = scenario({ seats: 3 }).define(dictate).at('precombatMain', { active: 0, turn: 2 });
  b.seat(0)
    .hand(BOLT, BOLT, BOLT)
    .battlefield('Grizzly Bears', { label: 'mine' })
    .battlefield(
      'Mountain',
      'Mountain',
      'Mountain',
      ...Array.from({ length: n }, () => dictate.name),
    )
    .library(...FILLER);
  b.seat(1)
    .battlefield('Serra Angel')
    .library(...FILLER);
  b.seat(2)
    .battlefield('Grizzly Bears')
    .library(...FILLER);
  return b.build();
};

test('damage to any player is doubled, whoever controls the source and the Dictate (3 seats)', () => {
  const g = dictateGame(1);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  g.expect.life(1, 34);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 0 }], pay: true });
  g.passAll();
  g.expect.life(0, 34);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
  g.passAll();
  g.expect.life(2, 34);
});

test('damage to a permanent is doubled (a Bolt kills a 4/4)', () => {
  const g = dictateGame(1);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ name: 'Serra Angel' }], pay: true });
  g.passAll();
  g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
});

test('two Dictates quadruple the damage (each effect applies once)', () => {
  const g = dictateGame(2);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
  g.passAll();
  g.expect.life(2, 28);
});

test('combat damage is doubled too (a 2/2 deals 4)', () => {
  const g = dictateGame(1);
  g.advanceTo('declareAttackers');
  g.act(0).attack(['mine'], { player: 2 });
  g.advanceTo('endOfCombat');
  g.expect.life(2, 36);
});

/** Seat 0 controls Titan Hunter at its own turn; `bolt` kills a Grizzly Bears of seat 2 first. */
const hunterGame = (bolt: boolean) => {
  const b = scenario({ seats: 3 }).define(hunter).at('precombatMain', { active: 0, turn: 2 });
  b.seat(0)
    .hand(BOLT)
    .battlefield(hunter.name, 'Mountain')
    .library(...FILLER);
  b.seat(1).library(...FILLER);
  b.seat(2)
    .battlefield('Grizzly Bears')
    .library(...FILLER);
  const g = b.build();
  if (bolt) {
    g.act(0).cast(BOLT, { targets: [{ name: 'Grizzly Bears' }], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
  }
  return g;
};

test('at the end step of a turn in which no creature died, its player takes 4 (the controller too)', () => {
  const g = hunterGame(false);
  g.advanceTo('end');
  g.passAll();
  g.expect.life(0, 36);
  g.expect.life(1, 40);
  g.expect.life(2, 40);
});

test("at the end step of each other player, that player takes 4 (the walk passes the controller's own end step first)", () => {
  const g = hunterGame(false);
  g.advanceTo('end', { turn: 'next' });
  g.passAll();
  g.expect.life(1, 36);
  g.expect.life(0, 36);
  g.expect.life(2, 40);
});

test('nothing happens when a creature died this turn, whoever controlled it', () => {
  const g = hunterGame(true);
  g.advanceTo('end');
  g.passAll();
  g.expect.life(0, 40);
  g.expect.life(1, 40);
  g.expect.life(2, 40);
});
