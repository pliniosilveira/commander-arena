/**
 * The compact board the Claude opponent reads (`boardText`): every id kept, identical permanents on one line, and
 * each card's rules text once per game in the seat's card book (`learnCards`), not on the board. The objects, names
 * and texts are SYNTHETIC.
 */
import type { PlanSummary } from '@commander-arena/ai';
import { expect, test } from 'vitest';
import { boardText, type CardBook, learnCards } from '../src/game/claude/board-text';
import { planMessage } from '../src/game/claude/prompt';

type SummaryObject = PlanSummary['battlefield'][number];

const land = (id: string, controller: number, tapped: boolean): SummaryObject => ({
  id,
  name: 'SYNTHETIC Grove',
  controller,
  types: 'basic land - Forest',
  cost: null,
  pt: null,
  ...(tapped ? { tapped: true as const } : {}),
  text: '({T}: Add {G}.)',
});

const beast = (id: string, extra: Partial<SummaryObject> = {}): SummaryObject => ({
  id,
  name: 'SYNTHETIC Beast',
  controller: 0,
  types: 'creature - Beast',
  cost: '2G',
  pt: '3/3',
  text: 'Trample\nWhen this creature enters, draw a card.',
  ...extra,
});

const summary: PlanSummary = {
  you: 1,
  turn: 9,
  activeSeat: 1,
  step: 'precombatMain',
  seats: [
    {
      seat: 0,
      you: false,
      life: 33,
      poison: 0,
      handCount: 4,
      libraryCount: 80,
      lost: false,
      manaInPool: 0,
      landsPlayedThisTurn: 0,
      landPlaysAllowed: 1,
    },
    {
      seat: 1,
      you: true,
      life: 40,
      poison: 0,
      handCount: 2,
      libraryCount: 81,
      lost: false,
      manaInPool: 0,
      landsPlayedThisTurn: 0,
      landPlaysAllowed: 1,
    },
  ],
  battlefield: [
    land('o1', 0, true),
    land('o2', 0, true),
    land('o3', 0, false),
    beast('o4', { counters: { '+1/+1': 2 }, pt: '5/5' }),
    beast('o5', { text: 'Flying' }),
    land('o6', 1, false),
  ],
  yourHand: [
    {
      id: 'o7',
      name: 'SYNTHETIC Spark',
      controller: 1,
      types: 'instant',
      cost: 'R',
      pt: null,
      text: 'SYNTHETIC Spark deals 2 damage to any target.',
    },
    { ...land('o8', 1, false) },
  ],
  commandZone: [
    {
      id: 'o9',
      name: 'SYNTHETIC Captain',
      controller: 1,
      types: 'legendary creature - Human',
      cost: '1G',
      castNow: '3G',
      pt: '2/2',
      commander: true,
      unsupported: true,
      text: 'Whatever it says.',
    },
  ],
  graveyards: [
    { seat: 0, cards: [{ id: 'o10', name: 'SYNTHETIC Wisp' }] },
    { seat: 1, cards: [] },
  ],
  exile: [],
  stack: [],
  combat: [],
  commanderDamage: {},
  manaNow: ['G', 'G/W', 'any'],
  legalNow: ['playLand o8 (SYNTHETIC Grove)', 'cast o7 (SYNTHETIC Spark)'],
  decklists: [{ seat: 0, cards: ['1 SYNTHETIC Beast'] }],
};

/** The summary's board with every card it shows already in the book. */
function known(): { book: CardBook; block: string | null; text: string } {
  const book: CardBook = new Map();
  const block = learnCards(book, summary);
  return { book, block, text: boardText(summary, book) };
}

test('identical permanents share one line with all their ids; a different state gets its own', () => {
  const { text } = known();
  expect(text).toContain('- o1, o2 SYNTHETIC Grove (2): tapped');
  expect(text).toContain('- o3 SYNTHETIC Grove\n');
  expect(text).toContain('- o4 SYNTHETIC Beast: 5/5, 2 +1/+1 counters');
});

test("a card's text is in its block, once per name, and not on the board", () => {
  const { block, text } = known();
  expect(block?.split('When this creature enters, draw a card.')).toHaveLength(2);
  expect(block).toContain(
    '- SYNTHETIC Beast (creature - Beast; cost 2G): Trample / When this creature enters, draw a card.',
  );
  expect(block).toContain('- SYNTHETIC Grove (basic land - Forest): ({T}: Add {G}.)');
  expect(block).toContain('UNSUPPORTED: its text does nothing');
  expect(text).not.toContain('draw a card');
  expect(text).not.toContain('Add {G}');
});

test('an object whose text differs from its card entry carries its own', () => {
  expect(known().text).toContain('- o5 SYNTHETIC Beast: 3/3, text: Flying');
});

test('a later summary adds only the names not listed yet, and nothing when there is none', () => {
  const { book } = known();
  expect(learnCards(book, summary)).toBeNull();
  const wisp = {
    id: 'o11',
    name: 'SYNTHETIC Wisp',
    controller: 0,
    types: 'creature - Spirit',
    cost: 'U',
    pt: '1/1',
    text: 'Flying',
  };
  const later = { ...summary, battlefield: [...summary.battlefield, wisp] };
  expect(learnCards(book, later)).toBe('- SYNTHETIC Wisp (creature - Spirit; cost U): Flying');
  expect(boardText(later, book)).toContain('- o11 SYNTHETIC Wisp: 1/1\n');
});

test('without a book every line carries its card: nothing is lost', () => {
  const text = boardText(summary);
  expect(text).toContain(
    '- o7 SYNTHETIC Spark: types instant, cost R, text: SYNTHETIC Spark deals 2 damage to any target.',
  );
  expect(text).toContain('- o1, o2 SYNTHETIC Grove (2): tapped, types basic land - Forest');
});

test('every id of the summary is in the text, and nothing of it is JSON', () => {
  const { text } = known();
  for (const id of ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10'])
    expect(text).toMatch(new RegExp(`\\b${id}\\b`));
  expect(text).not.toContain('{"');
});

test('cast cost now, commander, players, the mana to spend and legal plays are all said', () => {
  const { text } = known();
  expect(text).toContain('- o9 SYNTHETIC Captain: 2/2, commander, castNow 3G (seat 1)');
  expect(text).toContain(
    '- seat 1 (you): life 40, poison 0, hand 2, library 81, mana in pool 0, lands played 0 of 1',
  );
  expect(text).toContain('Mana you can make now: 3 (1 G, 1 G/W, 1 any).');
  expect(text).toContain('legalNow:\n- playLand o8 (SYNTHETIC Grove)\n- cast o7 (SYNTHETIC Spark)');
  expect(text).toContain('Stack, bottom first: none.');
  expect(boardText({ ...summary, manaNow: [] })).toContain('Mana you can make now: 0.');
});

test('the plan message sends the compact board, without the decklists (they are a cached block)', () => {
  const message = planMessage(
    {
      role: 'planner',
      seat: 1,
      reason: 'main',
      trigger: null,
      escalation: null,
      summary,
      previous: null,
    },
    known().book,
  );
  expect(message).toContain('Seat 0 battlefield:');
  expect(message).not.toContain('"battlefield"');
  expect(message).not.toContain('1 SYNTHETIC Beast');
  expect(message).not.toContain('draw a card');
});
