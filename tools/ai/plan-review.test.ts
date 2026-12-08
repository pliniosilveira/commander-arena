// The blind plan review (issue 846): plans written as moves with card names, identical plans grouped, every pair of different plans
// offered once, and a page whose data cannot break out of its script element. The summaries here are SYNTHETIC: only the fields
// the review reads.
import type { PlanSummary } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { type EvalFile, movesOf, parseEvalFile, reviewData } from './plan-review-data.ts';
import { reviewPage } from './plan-review-page.ts';

const object = (id: string, name: string, controller = 1) => ({
  id,
  name,
  controller,
  types: 'Creature',
  cost: null,
  pt: null,
  tapped: false,
  sick: false,
  commander: false,
  token: false,
});

const summary = {
  you: 1,
  turn: 5,
  activeSeat: 1,
  step: 'precombatMain',
  seats: [],
  battlefield: [object('o1', 'Grizzly Bears'), object('o2', 'Serra Angel', 0)],
  yourHand: [object('o5', 'Forest'), object('o6', 'Shock'), object('o7', 'Counterspell')],
  commandZone: [],
  graveyards: [{ seat: 0, cards: [{ id: 'o9', name: 'Lightning Bolt' }] }],
  exile: [],
  stack: [],
  combat: [],
  commanderDamage: {},
  manaNow: [],
  legalNow: [],
  decklists: [],
} as unknown as PlanSummary;

const step = (s: Record<string, unknown>) => ({
  object: null,
  ability: null,
  targets: [],
  modes: [],
  x: null,
  attacks: [],
  ...s,
});

const plan = (steps: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  rationale: 'Because.',
  steps: steps.map(step),
  responses: [],
  blocks: [],
  ...extra,
});

describe('a plan as moves', () => {
  test('names the cards, the targets and the attacks, and says so for an unknown id', () => {
    const moves = movesOf(
      plan(
        [
          { action: 'playLand', object: 'o5' },
          { action: 'cast', object: 'o6', targets: [{ object: 'o2', player: null }] },
          { action: 'activate', object: 'o1', ability: 0, x: 2 },
          { action: 'attack', attacks: [{ attacker: 'o1', player: 0, permanent: null }] },
          { action: 'cast', object: 'o99' },
        ],
        {
          responses: [
            {
              when: 'opponentCastsSpell',
              about: null,
              textContains: 'destroy all',
              action: 'cast',
              object: 'o7',
              ability: null,
              targets: [{ object: 'trigger', player: null }],
            },
          ],
          blocks: [{ blocker: 'o1', attacker: 'biggest' }],
        },
      ),
      summary,
    );
    expect(moves).toEqual([
      'Play land: Forest',
      'Cast Shock targeting Serra Angel',
      'Activate Grizzly Bears (ability 0) with X = 2',
      'Attack: Grizzly Bears at seat 0',
      'Cast an unknown object (o99)',
      'If an opponent casts a spell, with "destroy all" in it: cast Counterspell targeting the spell it answers',
      'Block: Grizzly Bears blocks the biggest attacker it can block',
    ]);
  });

  test('an empty plan passes; "attack" with no attackers does not attack; a player target of one\'s own seat is yourself', () => {
    expect(movesOf(plan([]), summary)).toEqual(['Nothing: pass the turn']);
    expect(
      movesOf(
        plan([
          { action: 'attack' },
          { action: 'cast', object: 'o6', targets: [{ object: null, player: 1 }] },
          { action: 'holdMana' },
        ]),
        summary,
      ),
    ).toEqual(['Do not attack', 'Cast Shock targeting yourself', 'Hold mana up']);
  });
});

const answer = (p: unknown, failure: string | null = null) => ({ answer: { plan: p, failure } });
const land = (id: string) => plan([{ action: 'playLand', object: id }]);
const shock = plan([
  { action: 'playLand', object: 'o5' },
  { action: 'cast', object: 'o6', targets: [{ object: 'o2', player: null }] },
]);

function evalFile(): EvalFile {
  return {
    arms: ['sonnet', 'opus', 'haiku', 'down', 'offline'],
    positions: [
      {
        label: 'game 1, turn 5, seat 1',
        summary,
        // sonnet and haiku wrote the same plan in other words; the failed call and the offline arm are not reviewed.
        arms: [
          answer(land('o5')),
          answer(shock),
          answer({ ...land('o5'), rationale: 'Other words.' }),
          answer(null, 'timeout'),
          answer(null),
        ],
      },
      {
        label: 'game 1, turn 7, seat 1',
        summary,
        arms: [
          answer(shock),
          answer(plan([])),
          answer(land('o9')),
          answer(null, 'timeout'),
          answer(null),
        ],
      },
    ],
  };
}

describe('the review', () => {
  test('groups identical plans, leaves out the arms with no plan, and offers every pair of different plans once', () => {
    const data = reviewData(evalFile(), 'id1');
    const [first, second] = data.positions;
    expect(first?.groups.map((g) => g.arms)).toEqual([[0, 2], [1]]);
    expect(first?.groups[0]?.rationale).toBe('Because.');
    expect(second?.groups.map((g) => g.arms)).toEqual([[0], [1], [2]]);
    expect(first?.board).toContain('Turn 5');
    // One pair at the first position, three at the second, each once, in either order.
    const pairs = data.pairs.map(
      (p) => `${p.position}:${Math.min(p.a, p.b)}-${Math.max(p.a, p.b)}`,
    );
    expect([...pairs].sort()).toEqual(['0:0-1', '1:0-1', '1:0-2', '1:1-2']);
    // The same file gives the same review.
    expect(reviewData(evalFile(), 'id1')).toEqual(data);
  });

  test('two plans that differ only in the land they play come after every other pair', () => {
    const file = evalFile();
    const only: EvalFile = {
      ...file,
      positions: [
        {
          label: 'land only',
          summary,
          arms: [answer(land('o5')), answer(land('o9')), answer(null), answer(null), answer(null)],
        },
        ...file.positions,
      ],
    };
    const data = reviewData(only, 'id2');
    expect(data.pairs.at(-1)?.position).toBe(0);
    expect(data.pairs.slice(0, -1).every((p) => p.position !== 0)).toBe(true);
  });

  test('an older file needs the summaries given; a file that is not a plan-compare output is refused', () => {
    const file = evalFile();
    const old: EvalFile = {
      ...file,
      positions: file.positions.map(({ label, arms }) => ({ label, arms })),
    };
    expect(() => reviewData(old, 'x')).toThrow(
      /position 1 \(game 1, turn 5, seat 1\) has no summary/,
    );
    expect(reviewData(old, 'x', [summary, summary]).positions).toHaveLength(2);
    expect(() => parseEvalFile({ arms: ['a'] })).toThrow(/no positions/);
    expect(() =>
      parseEvalFile({ arms: ['a', 'b'], positions: [{ label: 'p', arms: [] }] }),
    ).toThrow(/not one answer for each arm/);
    expect(parseEvalFile(JSON.parse(JSON.stringify(file))).arms).toEqual(file.arms);
  });
});

describe('the page', () => {
  test('holds its data inert: text from a plan cannot end the script element', () => {
    const file = evalFile();
    const sneaky: EvalFile = {
      ...file,
      positions: [
        {
          ...(file.positions[0] as EvalFile['positions'][number]),
          arms: [
            answer({ ...shock, rationale: '</script><script>alert(1)</script>' }),
            answer(land('o5')),
            answer(null),
            answer(null),
            answer(null),
          ],
        },
      ],
    };
    const page = reviewPage(reviewData(sneaky, 'id3'));
    expect(page).not.toContain('alert(1)</script>');
    expect(page).toContain('\\u003c/script>\\u003cscript>alert(1)');
    // Exactly the page's own two script elements.
    expect(page.match(/<\/script>/g)).toHaveLength(2);
    // Nothing is loaded from anywhere.
    expect(page).not.toMatch(/src=|href="http/);
  });
});
