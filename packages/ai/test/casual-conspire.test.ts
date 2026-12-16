// The CasualAgent and the optional cost of Conspire (CR 702.78a), on real engine states built with the scenario DSL: it pays with tokens and at the end of another player's turn, and keeps
// the creatures it values untapped otherwise. Cards named SYNTHETIC are not real.
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const BOLT = 'Lightning Bolt'; // red instant
const GOBLIN = 'Raging Goblin'; // red 1/1, a card
const FILLER = Array.from({ length: 5 }, () => 'Mountain');

const face = (
  name: string,
  types: readonly ('creature' | 'enchantment' | 'sorcery')[],
  rest: Partial<CardDefinition['faces'][number]>,
): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: ['R'],
      supertypes: [],
      types: [...types],
      subtypes: [],
      colors: ['R'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
      spell: null,
      ...rest,
    },
  ],
  colorIdentity: ['R'],
  support: 'supported',
});

// SYNTHETIC: two red creature cards (the only real one in the fixtures is the Raging Goblin).
const IMP = face('SYNTHETIC Red Imp', ['creature'], {
  power: 2,
  toughness: 2,
  manaCost: ['1', 'R'],
});
const OGRE = face('SYNTHETIC Red Ogre', ['creature'], {
  power: 3,
  toughness: 3,
  manaCost: ['2', 'R'],
});
// SYNTHETIC: "Each red instant spell you cast has conspire."
const GRANT = face('SYNTHETIC Conspiracy', ['enchantment'], {
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordToSpells',
        what: { types: ['instant'], colors: ['R'], controller: 'you' },
        keyword: { kind: 'conspire' },
      },
    },
  ],
});
// SYNTHETIC: "Create two 1/1 red Goblin creature tokens."
const MAKER = face('SYNTHETIC Goblin Maker', ['sorcery'], {
  spell: {
    effect: {
      kind: 'createToken',
      token: {
        kind: 'custom',
        definition: {
          name: 'Goblin',
          manaCost: null,
          supertypes: [],
          types: ['creature'],
          subtypes: ['Goblin'],
          colors: ['R'],
          power: 1,
          toughness: 1,
          loyalty: null,
          defense: null,
          oracleText: '',
          abilities: [],
        },
      },
      count: 2,
    },
  },
});

const asked = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'confirmOptional' || d.purpose !== 'conspire') {
    throw new Error(`expected the conspire question, got ${d?.kind}`);
  }
  return d;
};

describe('whether the casual agent pays the conspire cost', () => {
  const board = (step: 'precombatMain' | 'end', active: 0 | 1, creatures: readonly string[]) =>
    scenario({ seats: 3 })
      .define(GRANT)
      .define(MAKER)
      .define(IMP)
      .define(OGRE)
      .seat(0)
      .hand(BOLT, MAKER.name)
      .battlefield(...FILLER, GRANT.name, ...creatures)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at(step, { active })
      .build();

  test('two creature cards that could attack or block stay untapped', async () => {
    const g = board('precombatMain', 0, [GOBLIN, IMP.name, OGRE.name]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    asked(g);
    expect(await answer(g)).toEqual({ kind: 'declineOptional' });
  });

  test('two tokens are tapped for a copy', async () => {
    const g = board('precombatMain', 0, []);
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    asked(g);
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
  });

  test('a token and a card: the card is kept', async () => {
    const g = board('precombatMain', 0, [GOBLIN]);
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    // Three candidates: the two tokens are the two it would tap.
    expect(asked(g).tapCandidates).toHaveLength(3);
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
    g.act(0).accept();
    const pick = await answer(g);
    expect(pick.kind).toBe('choosePermanents');
    if (pick.kind !== 'choosePermanents') return;
    expect(pick.objects.map((id) => g.state.objects[id]?.token !== null)).toEqual([true, true]);
  });

  test('at the end of another player turn the creatures untap before they matter: it pays', async () => {
    const g = board('end', 1, [GOBLIN, IMP.name]);
    g.pass(1);
    g.pass(2);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    asked(g);
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
  });
});
