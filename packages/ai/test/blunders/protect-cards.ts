// SYNTHETIC cards of the blunder suite's protection cases: invented shapes, not real Magic cards. Each one is
// written out by hand (text and AST): board wipes, a mass protection instant, a modal instant with a protect
// mode, a phase-out instant and a creature that protects the others by sacrificing itself.
import type { Ability, CardDefinition, Effect, ObjectFilter } from '@commander-arena/engine';

const END = 'untilEndOfTurn' as const;
const CREATURES: ObjectFilter = { zone: 'battlefield', types: ['creature'] };

function card(
  name: string,
  types: readonly ('instant' | 'sorcery' | 'creature')[],
  manaCost: readonly string[],
  oracleText: string,
  parts: { spell?: CardDefinition['faces'][number]['spell']; abilities?: readonly Ability[] },
  pt: { power: number; toughness: number } | null = null,
): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost,
        supertypes: [],
        types,
        subtypes: types.includes('creature') ? ['Spirit'] : [],
        colors: ['W'],
        power: pt?.power ?? null,
        toughness: pt?.toughness ?? null,
        loyalty: null,
        defense: null,
        oracleText,
        abilities: parts.abilities ?? [],
        spell: parts.spell ?? null,
      },
    ],
    colorIdentity: ['W'],
    support: 'supported',
  };
}

/** SYNTHETIC: a sorcery, "Destroy all creatures." (Wrath of God-like). */
export const WRATH = card(
  'SYNTHETIC Wrath',
  ['sorcery'],
  ['2', 'W', 'W'],
  'Destroy all creatures.',
  {
    spell: { effect: { kind: 'destroy', objects: { kind: 'each', filter: CREATURES } } as Effect },
  },
);

/** SYNTHETIC: a sorcery, "Destroy each creature with power 4 or greater." A wipe of the big creatures only. */
export const BIG_WRATH = card(
  'SYNTHETIC Culling of Giants',
  ['sorcery'],
  ['2', 'W', 'W'],
  'Destroy each creature with power 4 or greater.',
  {
    spell: {
      effect: {
        kind: 'destroy',
        objects: {
          kind: 'each',
          filter: { ...CREATURES, power: { cmp: 'atLeast', value: 4 } },
        },
      } as Effect,
    },
  },
);

const YOURS: ObjectFilter = { zone: 'battlefield', controller: 'you' };

/** SYNTHETIC: an instant, "Permanents you control gain hexproof and indestructible until end of turn." (Heroic Intervention-like). */
export const MASS_SHIELD = card(
  'SYNTHETIC Mass Shield',
  ['instant'],
  ['1', 'W'],
  'Permanents you control gain hexproof and indestructible until end of turn.',
  {
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'grantKeyword',
            objects: { kind: 'each', filter: YOURS },
            keyword: { kind: 'hexproof' },
            duration: END,
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'each', filter: YOURS },
            keyword: { kind: 'indestructible' },
            duration: END,
          },
        ],
      } as Effect,
    },
  },
);

/**
 * SYNTHETIC: a modal instant (Valorous Stance-like), "Choose one — • Target creature you control gains indestructible
 * until end of turn. • Destroy target creature with power 4 or greater."
 */
export const STANCE = card(
  'SYNTHETIC Stalwart Stance',
  ['instant'],
  ['1', 'W'],
  'Choose one —\n• Target creature you control gains indestructible until end of turn.\n• Destroy target creature with power 4 or greater.',
  {
    spell: {
      modes: [
        {
          text: 'Target creature you control gains indestructible until end of turn.',
          targets: [
            { id: 't1', what: { kind: 'object', filter: { ...CREATURES, controller: 'you' } } },
          ],
          effect: {
            kind: 'grantKeyword',
            objects: { kind: 'target', id: 't1' },
            keyword: { kind: 'indestructible' },
            duration: END,
          } as Effect,
        },
        {
          text: 'Destroy target creature with power 4 or greater.',
          targets: [
            {
              id: 't2',
              what: {
                kind: 'object',
                filter: { ...CREATURES, power: { cmp: 'atLeast', value: 4 } },
              },
            },
          ],
          effect: { kind: 'destroy', objects: { kind: 'target', id: 't2' } } as Effect,
        },
      ],
      chooseModes: { min: 1, max: 1 },
    } as CardDefinition['faces'][number]['spell'],
  },
);

/** SYNTHETIC: an instant, "Any number of target nonland permanents you control phase out." (Clever Concealment-like, without convoke). */
export const VANISH = card(
  'SYNTHETIC Vanishing Veil',
  ['instant'],
  ['2', 'W'],
  "Any number of target nonland permanents you control phase out. (Treat them and anything attached to them as though they don't exist until your next turn.)",
  {
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', notTypes: ['land'], controller: 'you' },
          },
          anyNumber: true,
        },
      ],
      effect: { kind: 'phaseOut', objects: { kind: 'target', id: 't1' } } as Effect,
    } as CardDefinition['faces'][number]['spell'],
  },
);

/** SYNTHETIC: a 1/1 creature, "Sacrifice this creature: Creatures you control gain indestructible until end of turn." (Selfless Spirit-like). */
export const SELFLESS = card(
  'SYNTHETIC Selfless Warden',
  ['creature'],
  ['1', 'W'],
  'Sacrifice this creature: Creatures you control gain indestructible until end of turn.',
  {
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'sacrifice', what: { kind: 'this' } }],
        effect: {
          kind: 'grantKeyword',
          objects: { kind: 'each', filter: { ...CREATURES, controller: 'you' } },
          keyword: { kind: 'indestructible' },
          duration: END,
        },
      } as Ability,
    ],
  },
  { power: 1, toughness: 1 },
);
