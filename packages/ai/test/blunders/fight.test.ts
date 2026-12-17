// Blunder suite (issue 1068), spells in which a creature of the agent's fights one of an opponent's. The fight is worth what
// dies on their side less what dies on the agent's: into an indestructible creature with deathtouch the agent only loses its
// own, so the card waits; among several creatures the one it beats is fought, not the strongest one.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import type { CardDefinition, CardFace } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { blunderAgent, nameOf, playUntilPass } from './drive';

const DUEL = 'SYNTHETIC Duel'; // {1}{G}: "Target creature you control fights target creature you don't control."
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const BEARS = 'Grizzly Bears'; // 2/2
const BIG = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 10 } as const;

function card(face: Partial<CardFace> & Pick<CardFace, 'name' | 'types' | 'oracleText'>) {
  const whole: CardFace = {
    manaCost: ['2'],
    supertypes: [],
    subtypes: [],
    colors: ['G'],
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    abilities: [],
    spell: null,
    ...face,
  };
  const def: CardDefinition = {
    oracleId: null,
    name: face.name,
    layout: 'normal',
    faces: [whole],
    colorIdentity: ['G'],
    support: 'supported',
  };
  return def;
}

/** SYNTHETIC: a sorcery like Primal Might. */
const MIGHT = card({
  name: 'SYNTHETIC Rising Might',
  manaCost: ['X', 'G'],
  types: ['sorcery'],
  oracleText:
    "Target creature you control gets +X/+X until end of turn. Then it fights up to one target creature you don't control.",
  spell: {
    x: true,
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
      {
        id: 't2',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
        },
        min: 0,
        max: 1,
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'modifyPt',
          objects: { kind: 'target', id: 't1' },
          power: { kind: 'x' },
          toughness: { kind: 'x' },
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'fight',
          fighters: { kind: 'target', id: 't1' },
          against: { kind: 'target', id: 't2' },
        },
      ],
    },
  },
});

/** SYNTHETIC: a 4/4 creature with deathtouch and indestructible. */
const WARDEN = card({
  name: 'SYNTHETIC Deathless Warden',
  types: ['creature'],
  oracleText: 'Deathtouch, indestructible',
  power: 4,
  toughness: 4,
  abilities: [
    { kind: 'keyword', keyword: { kind: 'deathtouch' } },
    { kind: 'keyword', keyword: { kind: 'indestructible' } },
  ],
});

/** Seat 0 has a fight spell, five Forests and a full hand of spare lands in its second main phase. */
function board(spell: string, mine: string[], theirs: string[]): ScenarioGame {
  return scenario()
    .define(MIGHT)
    .define(WARDEN)
    .seat(0)
    .hand(spell, ...Array<string>(7).fill('Plains'))
    .battlefield(...Array<string>(5).fill('Forest'), ...mine)
    .landsPlayed(1)
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(...theirs)
    .library('Island', LIBRARY)
    .at('postcombatMain', { active: 0 })
    .build();
}

/** The names of the targets the agent chooses for `spell`, once it is being cast. */
async function targets(g: ScenarioGame, spell: string, x?: number): Promise<string[]> {
  g.act(0).cast(spell);
  if (x !== undefined) g.choose({ kind: 'chooseX', value: x });
  const { actions } = await playUntilPass(g, 0, blunderAgent(), 1);
  const [first] = actions;
  if (first?.kind !== 'chooseTargets') throw new Error(`expected targets, got ${first?.kind}`);
  return first.targets.map((t) => (t.kind === 'object' ? nameOf(g, t.id) : `seat ${t.seat}`));
}

describe('a spell that makes a creature fight', () => {
  test('is kept when the only opposing creature is indestructible and has deathtouch', async () => {
    // It once lost its Dragon to such a creature for nothing (issue 1068): the card is worth more when the creature can die.
    const g = board(MIGHT.name, [ANGEL], [WARDEN.name]);
    const { cast } = await playUntilPass(g, 0, blunderAgent());
    expect(cast).toEqual([]);
  });

  test('already being cast, it leaves the "up to one" target out when the fight only loses', async () => {
    expect(await targets(board(MIGHT.name, [ANGEL], [WARDEN.name]), MIGHT.name, 4)).toEqual([
      ANGEL,
    ]);
  });

  test('fights the creature it beats, not the strongest one, which would kill it', async () => {
    expect(await targets(board(DUEL, [ANGEL], [BIG, BEARS]), DUEL)).toEqual([ANGEL, BEARS]);
  });

  test('is cast when the pump lets the creature win the fight', async () => {
    // The exception: the strongest creature is the right target when it dies and the agent's creature lives.
    const g = board(MIGHT.name, [BEARS], [ANGEL]);
    await playUntilPass(g, 0, blunderAgent());
    expect(g.find({ name: ANGEL, zone: 'graveyard' })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });

  test('is fought by the creature that kills and lives', async () => {
    // The exception: with deathtouch on its own side, their strongest creature is the right target.
    expect(await targets(board(DUEL, [BEARS, WARDEN.name], [BIG, BEARS]), DUEL)).toEqual([
      WARDEN.name,
      BIG,
    ]);
  });
});
