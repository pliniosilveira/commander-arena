// Blunder suite, a wipe on its own board (issue 1298): the agent cast "Choose one: exile each creature with power greater than
// the number of cards in your hand, or each with less", took the first mode, and exiled only its own 6/6. Two causes: the text
// of neither mode was read, so the first printed one won; and the cast was a step of a plan made after blockers, whose lines
// differ only in that combat, so nothing had ever compared the cast with holding the card. The cards are SYNTHETIC.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic } from '../heuristic-helpers';
import { CURSED_IDOL } from './cards';
import { blunderAgent, nameOf, playTurn, playUntilPass } from './drive';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const SPLIT = 'SYNTHETIC Split Verdict';
const WIPE = 'SYNTHETIC Even Verdict';
const LIBRARY = { count: 10 } as const;
const SWAMPS = ['Swamp', 'Swamp', 'Swamp', 'Swamp'] as const;

const sorcery = (name: string, oracleText: string, spell: object): CardDefinition =>
  ({
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: ['2', 'B', 'B'],
        supertypes: [],
        types: ['sorcery'],
        subtypes: [],
        colors: ['B'],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        oracleText,
        abilities: [],
        spell,
      },
    ],
    colorIdentity: ['B'],
    support: 'supported',
  }) as CardDefinition;

const exileEach = (powerComparedToHandSize: 'greater' | 'less') => ({
  kind: 'exile',
  objects: {
    kind: 'each',
    filter: { zone: 'battlefield', types: ['creature'], powerComparedToHandSize },
  },
});
const BIG = 'Exile each creature whose power is above your hand size.';
const SMALL = 'Exile each creature whose power is below your hand size.';

/** SYNTHETIC: exiles the creatures above, or those below, the number of cards in its controller's hand. */
const SPLIT_VERDICT = sorcery(SPLIT, `Choose one —\n• ${BIG}\n• ${SMALL}`, {
  modes: [
    { text: BIG, effect: exileEach('greater') },
    { text: SMALL, effect: exileEach('less') },
  ],
  chooseModes: { min: 1, max: 1 },
});

/** SYNTHETIC: a wipe in words the casting rules do not read as one (`SWEEPER` of `casual-priority.ts`). */
const EVEN_VERDICT = sorcery(WIPE, 'Destroy each creature.', {
  effect: {
    kind: 'destroy',
    objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
  },
});

/** Seat 0 with four Swamps, `spell` and two cards it cannot cast in hand: the hand is two when the spell resolves. */
function position(
  spell: string,
  mine: readonly string[],
  theirs: readonly string[],
  step: 'beginningOfCombat' | 'postcombatMain' = 'postcombatMain',
) {
  return scenario()
    .define(SPLIT_VERDICT)
    .define(EVEN_VERDICT)
    .define(CURSED_IDOL)
    .seat(0)
    .hand(spell, 'Counterspell', 'Counterspell')
    .battlefield(...SWAMPS, ...mine)
    .landsPlayed(1)
    .library('Swamp', LIBRARY)
    .seat(1)
    .battlefield(...theirs)
    .library('Swamp', LIBRARY)
    .at(step, { active: 0 })
    .build();
}

/** The mode the agent takes once the spell is being cast. */
async function modeTaken(mine: readonly string[], theirs: readonly string[]): Promise<unknown> {
  const g = position(SPLIT, mine, theirs);
  const card = g.view(0).seats[0]?.hand?.find((o) => o.name === SPLIT);
  if (card === undefined) throw new Error('the spell is not in hand');
  g.choose({ kind: 'castSpell', object: card.id });
  const answer = await askHeuristic(g, blunderAgent());
  return answer.kind === 'chooseModes' ? answer.modes : answer.kind;
}

describe('the mode of a wipe is the one that costs the opponent', () => {
  test('the small creatures go when they are the opponent’s and the big one is its own', async () => {
    expect(await modeTaken([V5], [V1, V1, V1])).toEqual([1]);
  });

  test('the big creatures go when they are the opponent’s', async () => {
    expect(await modeTaken([V1, V1], [V5, V3])).toEqual([0]);
  });

  test('the spell is cast for its second mode', async () => {
    const g = position(SPLIT, [V5], [V1, V1, V1]);
    expect((await playUntilPass(g, 0)).cast).toEqual([SPLIT]);
    expect(g.view(0).battlefield.filter((o) => o.types.includes('creature'))).toHaveLength(1);
  });

  test('it is kept when each mode takes only its own creatures', async () => {
    const g = position(SPLIT, [V5, V1], []);
    expect((await playUntilPass(g, 0)).cast).toEqual([]);
  });
});

describe('a plan made after blockers does not cast the spells of the next main phase', () => {
  /** What the agent casts from the declaration of blockers to the end of its turn. */
  async function castAfterBlocks(
    spell: string,
    mine: readonly string[],
    theirs: readonly string[],
    seed: number,
  ): Promise<string[]> {
    const g = position(spell, [...mine, 'SYNTHETIC Cursed Idol'], theirs, 'beginningOfCombat');
    const names = new Map((g.view(0).seats[0]?.hand ?? []).map((o) => [o.id, o.name]));
    const taken = await playTurn(g, blunderAgent(seed));
    return taken.flatMap(({ action }) =>
      action.kind === 'castSpell' ? [names.get(action.object) ?? nameOf(g, action.object)] : [],
    );
  }

  test.each([1, 2, 3])(
    'the wipe that takes its own bigger board stays in hand after the attack (seed %i)',
    async (seed) => {
      expect(await castAfterBlocks(WIPE, [V5, V3], [V1], seed)).toEqual([]);
    },
  );

  test('the reported play: the modal wipe does not exile its own 5/5 after the attack', async () => {
    const g = position(SPLIT, [V5, V1, 'SYNTHETIC Cursed Idol'], [V1], 'beginningOfCombat');
    await playTurn(g, blunderAgent());
    expect(g.view(0).battlefield.map((o) => o.name)).toContain(V5);
  });

  test('exception: the wipe that takes the opponent’s bigger board is cast', async () => {
    expect(await castAfterBlocks(WIPE, [V1], [V5, V5, V5], 1)).toEqual([WIPE]);
  });
});
