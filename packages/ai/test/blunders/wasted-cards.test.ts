// Blunder suite (issue 624), cards spent for nothing, from player reports: a land that is sacrificed as it enters
// (issue 1230), every land given up for cards (issue 1095) and removal with only the agent's own permanent to hit
// (issue 1104, right since before the report was reviewed).
//
// Convention of the blunder suite: see `abilities.test.ts`. The cards defined here are SYNTHETIC.
import type { Ability, CardDefinition, SpellText } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic } from '../heuristic-helpers';
import { nameOf, playUntilPass } from './drive';

const LIBRARY = { count: 10 } as const;
const BASIN = 'SYNTHETIC Dust Basin';

function card(
  name: string,
  types: CardDefinition['faces'][number]['types'],
  oracleText: string,
  rest: { cost?: string[]; abilities?: Ability[]; spell?: SpellText } = {},
): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: rest.cost ?? null,
        supertypes: [],
        types,
        subtypes: [],
        colors: [],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        oracleText,
        abilities: rest.abilities ?? [],
        spell: rest.spell ?? null,
      },
    ],
    colorIdentity: [],
    support: 'supported',
  };
}

/** SYNTHETIC: a tapped land for {C}{W} that is sacrificed unless an untapped Plains goes back to the hand. */
const BOUNCE_LAND = card(
  BASIN,
  ['land'],
  "This land enters tapped.\nWhen this land enters, sacrifice it unless you return an untapped Plains you control to its owner's hand.\n{T}: Add {C}{W}.",
  {
    abilities: [
      { kind: 'replacement', replacement: { kind: 'entersTapped' } },
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'may',
              effect: {
                kind: 'moveToZone',
                objects: {
                  kind: 'choose',
                  filter: { subtypes: ['Plains'], controller: 'you', tapped: false },
                },
                to: 'hand',
              },
            },
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'didPrevious' } },
              effect: { kind: 'sacrifice', objects: { kind: 'this' } },
            },
          ],
        },
      },
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C', 'W'] } },
    ],
  },
);

/** SYNTHETIC: "{1}{W} instant. Destroy target artifact or enchantment." */
const SMASH = card(
  'SYNTHETIC Clean Break',
  ['instant'],
  'Destroy target artifact or enchantment.',
  {
    cost: ['1', 'W'],
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }],
            },
          },
        },
      ],
      effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
    },
  },
);

/** SYNTHETIC: "{1}{G} instant. Each opponent sacrifices an artifact or enchantment of their choice." (the shape of Tribute to the Wild) */
const TRIBUTE = card(
  'SYNTHETIC Wild Toll',
  ['instant'],
  'Each opponent sacrifices an artifact or enchantment of their choice.',
  {
    cost: ['1', 'G'],
    spell: {
      effect: {
        kind: 'sacrifice',
        objects: {
          kind: 'choose',
          filter: { anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }] },
        },
        player: { kind: 'eachOpponent' },
      },
    },
  },
);

/** Seat 0 in its precombat main phase with `mine` and `hand`; seat 1 with `theirs`. */
function ownMain(
  mine: readonly string[],
  hand: readonly string[],
  theirs: readonly string[] = [],
  options: { landsPlayed?: number } = {},
) {
  let b = scenario();
  for (const d of [BOUNCE_LAND, SMASH, TRIBUTE]) b = b.define(d);
  b = b
    .seat(0)
    .battlefield(...mine)
    .hand(...hand)
    .landsPlayed(options.landsPlayed ?? 0)
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(...theirs)
    .library('Island', LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

async function landPlayed(g: ReturnType<typeof ownMain>): Promise<string> {
  const names = new Map((g.view(0).seats[0]?.hand ?? []).map((o) => [o.id, o.name]));
  const { actions } = await playUntilPass(g, 0);
  const land = actions.find((a) => a.kind === 'playLand');
  return land === undefined ? 'none' : (names.get(land.object) ?? '?');
}

describe('a land that is sacrificed unless another land goes back to the hand (issue 1230)', () => {
  test('with no Plains on the battlefield another land is played', async () => {
    // Wrong to play the basin here: nothing can be returned, so it is sacrificed and the land drop is gone too.
    const g = ownMain([], [BASIN, 'Plains', 'Plains']);
    expect(await landPlayed(g)).toBe('Plains');
  });

  test('as the only land in hand it is kept', async () => {
    const g = ownMain(['Island'], [BASIN]);
    expect(await landPlayed(g)).toBe('none');
  });

  test('a tapped Plains does not save it', async () => {
    const g = ownMain(['Plains'], [BASIN]);
    g.act(0).tapForMana('Plains');
    expect(await landPlayed(g)).toBe('none');
  });

  test('with an untapped Plains it is played: two mana for one land, and the Plains is played again', async () => {
    const g = ownMain(['Plains'], [BASIN]);
    expect(await landPlayed(g)).toBe(BASIN);
  });
});

describe('any number of permanents for as many cards (issue 1095)', () => {
  /** The names of what the agent gives up as the god enters, with `lands` Swamps. */
  async function given(lands: number): Promise<string[]> {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Greedy God')
      .pool('BBBBB')
      .battlefield('Grizzly Bears')
      .battlefield('Swamp', { count: lands })
      .library('Swamp', LIBRARY)
      .seat(1)
      .library('Swamp', LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('SYNTHETIC Greedy God', { pay: true });
    g.passAll();
    const a = await askHeuristic(g);
    if (a.kind !== 'choosePermanents') throw new Error(`choosePermanents expected: ${a.kind}`);
    return a.objects.map((id) => nameOf(g, id));
  }

  test('with five lands only the fifth goes: four are needed to cast what is drawn', async () => {
    expect(await given(5)).toEqual(['Swamp']);
  });

  test('with eight lands the four beyond the need go', async () => {
    expect(await given(8)).toEqual(['Swamp', 'Swamp', 'Swamp', 'Swamp']);
  });

  test('with four lands nothing goes', async () => {
    expect(await given(4)).toEqual([]);
  });
});

describe('removal with only a permanent of its own to hit (issue 1104)', () => {
  test('it is kept while the opponent has no artifact or enchantment', async () => {
    const g = ownMain(['Plains', 'Plains', 'Sol Ring'], ['SYNTHETIC Clean Break'], ['Plains'], {
      landsPlayed: 1,
    });
    expect((await playUntilPass(g, 0)).cast).toEqual([]);
  });
});

describe('"each opponent sacrifices an artifact or enchantment" with none to sacrifice', () => {
  /** Seat 0 holds priority in seat 1's end step with two Forests and the instant in hand. */
  function endStep(theirs: readonly string[]) {
    const g = scenario()
      .define(TRIBUTE)
      .seat(0)
      .battlefield('Forest', 'Forest')
      .hand(TRIBUTE.name)
      .library('Island', LIBRARY)
      .seat(1)
      .battlefield(...theirs)
      .library('Island', LIBRARY)
      .at('end', { active: 1 })
      .build();
    g.act(1).pass();
    return g;
  }

  // Found by the blunder rate in a precon game (Tribute to the Wild), in the opponent's end step: the opponent had
  // only lands and creatures, so the spell did nothing and the card was gone.
  test('it is kept while no opponent has an artifact or enchantment', async () => {
    const { cast } = await playUntilPass(endStep(['Plains', 'Grizzly Bears']), 0);
    expect(cast).toEqual([]);
  });

  test('it is cast when the opponent has one', async () => {
    const { cast } = await playUntilPass(endStep(['Plains', 'Sol Ring']), 0);
    expect(cast).toEqual([TRIBUTE.name]);
  });
});
