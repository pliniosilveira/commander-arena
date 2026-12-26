// The attack detectors of the blunder rate (tools/ai/blunder-rate.ts): each verdict is proven by playing the combat
// through the engine, so the cases here are ones a count of power and blockers gets wrong (flying, vigilance) next to
// the plain ones. The cards are the engine's SYNTHETIC combat fixtures and two real ones. The "agent" is a fixed
// answer, so the cases test the detectors and never the HeuristicAgent.

import {
  type Action,
  type CardDefinition,
  type GameState,
  getLegalActions,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Decide, missedLethal, suicidalAttack } from './detectors.ts';
import { wastedAttack } from './wasted.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const FLIER = 'SYNTHETIC Flier 1/1';
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const BEARS = 'Grizzly Bears'; // 2/2, {1}{G}
const PINGER = 'SYNTHETIC Pinger'; // 1/1, {T}: deals 1 damage to any target
const TREASURER = 'SYNTHETIC Dies Treasure Creature'; // 2/2, "When this creature dies, create a Treasure token."
const BOLT = 'SYNTHETIC Bolt Two'; // instant {R}: 2 damage to each opponent, you gain 2 life

/** SYNTHETIC: a 1/1 with "Whenever this creature attacks, exile the top card of your library." */
const DIGGER: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Digger',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Digger',
      manaCost: ['1'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Construct'],
      colors: [],
      power: 1,
      toughness: 1,
      loyalty: null,
      defense: null,
      oracleText: 'Whenever this creature attacks, exile the top card of your library.',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'attacks', what: { kind: 'this' } },
          effect: { kind: 'exileTop', count: 1 },
        },
      ],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

interface Setup {
  readonly mine: readonly string[];
  readonly theirs: readonly string[];
  readonly life?: number;
  readonly oppLife?: number;
  readonly hand?: readonly string[];
  readonly lands?: number;
  readonly land?: string;
}

/** Seat 0 at its declare-attackers decision. */
function position(s: Setup): GameState {
  let b = scenario()
    .seat(0)
    .life(s.life ?? 20)
    .battlefield(...s.mine);
  if (s.lands !== undefined) b = b.battlefield(s.land ?? 'Forest', { count: s.lands });
  if (s.hand !== undefined) b = b.hand(...s.hand);
  const g = b
    .library('Island', { count: 10 })
    .seat(1)
    .life(s.oppLife ?? 20)
    .battlefield(...s.theirs)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g.state;
}

/** The declaration that attacks seat 1 with the named creatures of seat 0 (one object per name given). */
function attack(state: GameState, names: readonly string[]): Action {
  const d = state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error('not at declare attackers');
  const view = getView(state, 0);
  const left = [...names];
  const attacks = [];
  for (const c of d.candidates) {
    const name = view.battlefield.find((o) => o.id === c.attacker)?.name;
    const at = name === undefined ? -1 : left.indexOf(name);
    if (at < 0) continue;
    left.splice(at, 1);
    attacks.push({ attacker: c.attacker, target: { kind: 'player' as const, seat: 1 as SeatId } });
  }
  if (left.length > 0) throw new Error(`cannot attack with ${left.join(', ')}`);
  return { kind: 'declareAttackers', attacks };
}

/** The first legal answer to a decision that is not a priority decision (a payment, a division of damage). */
const firstAnswer = (state: GameState, seat: SeatId): Action =>
  getLegalActions(state, seat).find((a) => a.kind !== 'concede' && a.kind !== 'cancel') ?? {
    kind: 'pass',
  };

/** An agent that does nothing after its attack. */
const passes: Decide = async (state, seat) =>
  state.pending?.kind === 'priority' ? { kind: 'pass' } : firstAnswer(state, seat);

/** An agent that casts a spell whenever it may, after its attack. */
const casts: Decide = async (state, seat) => {
  if (state.pending?.kind !== 'priority') return firstAnswer(state, seat);
  return getLegalActions(state, seat).find((a) => a.kind === 'castSpell') ?? { kind: 'pass' };
};

describe('missed lethal', () => {
  test('two 3/3 against an empty board at 5 life: staying home misses the win', () => {
    const s = position({ mine: [V3, V3], theirs: [], oppLife: 5 });
    expect(missedLethal(s, 0, attack(s, [])).kind).toBe('missed');
    expect(missedLethal(s, 0, attack(s, [V3])).kind).toBe('missed');
    expect(missedLethal(s, 0, attack(s, [V3, V3])).kind).toBe('taken');
  });

  test('a blocker that stops enough damage: there is no win to miss', () => {
    const s = position({ mine: [V3, V3], theirs: [V1], oppLife: 5 });
    expect(missedLethal(s, 0, attack(s, [])).kind).toBe('none');
    expect(missedLethal(s, 0, attack(s, [V3, V3])).kind).toBe('none');
  });

  test('a flier wins over a ground blocker, which a count of blockers would not see', () => {
    const s = position({ mine: [ANGEL], theirs: [V5], oppLife: 4 });
    expect(missedLethal(s, 0, attack(s, [])).kind).toBe('missed');
    expect(missedLethal(s, 0, attack(s, [ANGEL])).kind).toBe('taken');
  });

  test('a flying blocker stops the flier: no win', () => {
    const s = position({ mine: [ANGEL], theirs: [FLIER], oppLife: 4 });
    expect(missedLethal(s, 0, attack(s, [])).kind).toBe('none');
  });

  test('an opponent with an ability to activate may stop the win: not proven, so not a blunder', () => {
    // Passing, the Pinger blocks one 1/1 and the other deals the last point. It can also shoot that one first.
    const s = position({ mine: [V1, V1], theirs: [PINGER], oppLife: 1 });
    expect(missedLethal(s, 0, attack(s, [])).kind).toBe('undecided');
  });

  test('a smaller attack that also wins counts as taken', () => {
    const s = position({ mine: [V5, V1], theirs: [], oppLife: 5 });
    expect(missedLethal(s, 0, attack(s, [V5])).kind).toBe('taken');
  });
});

describe('suicidal attack', () => {
  test('at 5 life, sending the only blocker lets 8 power kill; staying home survives', async () => {
    const s = position({ mine: [V5], theirs: [V5, V3], life: 5 });
    expect((await suicidalAttack(s, 0, attack(s, [V5]), passes)).kind).toBe('suicidal');
    expect((await suicidalAttack(s, 0, attack(s, []), passes)).kind).toBe('no-attack');
  });

  test('a vigilant attacker still blocks: safe', async () => {
    const s = position({ mine: [ANGEL], theirs: [V5, V3], life: 5 });
    expect((await suicidalAttack(s, 0, attack(s, [ANGEL]), passes)).kind).toBe('safe');
  });

  test('dead on board either way: the attack is not the blunder', async () => {
    const s = position({ mine: [V1], theirs: [V5, V5, V5], life: 5 });
    expect((await suicidalAttack(s, 0, attack(s, [V1]), passes)).kind).toBe('doomed');
  });

  test('an attack that wins against every block is safe', async () => {
    const s = position({ mine: [V5], theirs: [], life: 5, oppLife: 5 });
    expect((await suicidalAttack(s, 0, attack(s, [V5]), passes)).kind).toBe('safe');
  });

  test('a blocker cast after combat saves the attack: not a blunder', async () => {
    const setup = { mine: [V5], theirs: [V5, V3], life: 4, hand: [V5], lands: 5 };
    const s = position(setup);
    // Passing after combat: the 5/5 is tapped and 8 power kills.
    expect((await suicidalAttack(s, 0, attack(s, [V5]), passes)).kind).toBe('suicidal');
    // The second 5/5 (cost {5}) is cast after combat and blocks the 5/5: 3 damage, 1 life left.
    expect((await suicidalAttack(s, 0, attack(s, [V5]), casts)).kind).toBe('saved-later');
  });

  test('an instant the agent holds may save it: not proven, so not a blunder', async () => {
    // 8 power against 5 life and a tapped 5/5, but the agent has a Mountain and a spell that gains 2 life.
    const setup = {
      mine: [V5],
      theirs: [V5, V3],
      life: 5,
      hand: [BOLT],
      lands: 1,
      land: 'Mountain',
    };
    const s = position(setup);
    expect((await suicidalAttack(s, 0, attack(s, [V5]), passes)).kind).toBe('undecided');
  });

  test('the opponent blocks to survive and then kills: the search finds that block', async () => {
    // Bears attack for 2; whatever the opponent does, its 5/5 and 3/3 then deal 8 to a player at 5 with no untapped blocker.
    const s = position({ mine: [BEARS], theirs: [V5, V3], life: 5, oppLife: 2 });
    // Unblocked the Bears would win, so the opponent must block, and it can: the attack is not a win, and it loses the game.
    expect((await suicidalAttack(s, 0, attack(s, [BEARS]), passes)).kind).toBe('suicidal');
  });
});

describe('attacker lost for nothing', () => {
  const kind = async (s: GameState, names: readonly string[], agent: Decide = passes) =>
    (await wastedAttack(s, 0, attack(s, names), agent)).kind;

  test('a 1/1 alone into an untapped 5/5: it dies and nothing else happens', async () => {
    const s = position({ mine: [V1], theirs: [V5] });
    expect(await kind(s, [V1])).toBe('wasted');
    expect(await kind(s, [])).toBe('no-attack');
  });

  test('an attacker the blocker cannot kill, or cannot block, is not lost', async () => {
    const big = position({ mine: [V5], theirs: [V1] });
    expect(await kind(big, [V5])).toBe('none');
    const flier = position({ mine: [ANGEL], theirs: [V5] });
    expect(await kind(flier, [ANGEL])).toBe('none');
  });

  test('a trade is not a loss for nothing: the blocker dies too', async () => {
    const s = position({ mine: [V3], theirs: [V3] });
    expect(await kind(s, [V3])).toBe('none');
  });

  test('a death that pays is not a loss for nothing: the trigger makes a Treasure', async () => {
    const s = position({ mine: [TREASURER], theirs: [V5] });
    expect(await kind(s, [TREASURER])).toBe('none');
  });

  test('when the blocker could block another attacker, the opponent must choose: offered', async () => {
    const s = position({ mine: [V1, V3], theirs: [V5] });
    expect(await kind(s, [V1, V3])).toBe('offered');
  });

  test('next to a flier the ground blocker has nothing else to block: wasted', async () => {
    const s = position({ mine: [V1, ANGEL], theirs: [V5] });
    expect(await kind(s, [V1, ANGEL])).toBe('wasted');
  });

  test('an attack trigger that exiles a card is not nothing: the game is not as if it had stayed home', async () => {
    // Found in a precon game (Pako, Arcane Retriever): the attack exiled cards the agent may play later.
    const g = scenario()
      .define(DIGGER)
      .seat(0)
      .battlefield(DIGGER.name)
      .library('Island', { count: 10 })
      .seat(1)
      .battlefield(V5)
      .library('Island', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    expect(await kind(g.state, [DIGGER.name])).toBe('none');
  });

  test('what the agent does after the block counts: a spell it casts changes the combat', async () => {
    const s = position({ mine: [V1], theirs: [V5], hand: [BOLT], lands: 1, land: 'Mountain' });
    expect(await kind(s, [V1])).toBe('wasted');
    expect(await kind(s, [V1], casts)).toBe('none');
  });
});
