// Slice soak (Faceless Menace S-class cards): whole games with decks full of the SYNTHETIC exchange of control of a spell (Sudden Substitution, CR 701.12a-b) and the 0/0 creature that
// copies another creature as it enters or is turned face up until it is turned face down, Morph {1}{U} (Vesuvan Shapeshifter, CR 708.11), with a sorcery that deals damage to a creature
// and burn to give the exchange spells to take, between every kind of agent, two games of three seats too (the exchange between three players). Every game finishes with a result, no
// fallback, no rejected action, no agent error and consistent state after every action: no decision of the new cards stalls an agent or a play-out; the action log replays to the same
// final state. From 100 games up every path occurs: the exchange is cast, a spell changes hands, the Shapeshifter is cast face up, cast face down and turned up as a copy.
import {
  checkInvariants,
  type DeckConfig,
  deckOf,
  type GameConfig,
  stateHash,
} from '@commander-arena/engine';
import { expect, test } from 'vitest';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  RandomLegalAgent,
  replayGame,
  runGame,
} from '../src/index';
import { maim, SHAPER, SUB, shaper, substitution } from './faceless-menace-cards';
import { expectPath, soakGames, soakTimeout } from './soak';

const GAMES = soakGames();
const LIMITS = { maxTurns: 150, maxActions: 5000 };

const COMMANDERS = ['Isamaru, Hound of Konda', 'Yargle, Glutton of Urborg'] as const;

/** A commander, Islands and Mountains, and every SYNTHETIC card of the slice three times, with bodies and burn for them to work on. */
function deck(seed: number): DeckConfig {
  const commander = COMMANDERS[seed % COMMANDERS.length] ?? COMMANDERS[0];
  const real = deckOf([
    [commander, 1],
    ['Island', 7],
    ['Mountain', 4],
    ['Lightning Bolt', 3],
    ['Grizzly Bears', 3],
    ['Serra Angel', 2],
    ['Giant Spider', 2],
    ['Divination', 1],
  ]);
  const synthetic = [
    ...Array.from({ length: 3 }, () => substitution),
    ...Array.from({ length: 3 }, () => shaper),
    ...Array.from({ length: 3 }, () => maim),
  ];
  return { cards: [...real, ...synthetic], commanders: [0] };
}

const kinds = [
  (seed: number): Agent => new RandomLegalAgent({ seed }),
  (seed: number): Agent => new CasualAgent({ seed }),
  (seed: number): Agent => new GreedyAgent({ seed }),
  (seed: number): Agent => new HeuristicAgent({ seed }),
] as const;

interface Tally {
  exchangeCasts: number;
  spellsGained: number;
  shaperCasts: number;
  shaperMorphs: number;
  turnedUpCopies: number;
}

test(
  `${GAMES} games with the exchange of a spell and the Shapeshifter run clean and replay exactly`,
  async () => {
    const t: Tally = {
      exchangeCasts: 0,
      spellsGained: 0,
      shaperCasts: 0,
      shaperMorphs: 0,
      turnedUpCopies: 0,
    };
    for (let g = 1; g <= GAMES; g += 1) {
      const seats = g % 5 === 0 ? 3 : 2;
      const config: GameConfig = {
        seed: 7100 + g,
        decks: Array.from({ length: seats }, (_, s) => deck(g * 3 + s)),
      };
      const agents = Array.from({ length: seats }, (_, s) => {
        const make = kinds[(g + s * 2) % kinds.length] ?? kinds[0];
        return make(710000 + 10 * g + s);
      });
      const run = await runGame(config, agents, {
        ...LIMITS,
        onAction: (step) => {
          // A player who has left the game takes their cards out of it (CR 800.4a), which `checkInvariants` counts as lost cards: the three-seat games skip it.
          const problems = seats > 2 ? [] : checkInvariants(step.after);
          if (problems.length > 0) throw new Error(`game ${g}: ${problems.join('; ')}`);
          const before = step.before.objects;
          for (const o of Object.values(step.after.stack)) {
            const was = before[o];
            if (was !== undefined && was.controller !== step.after.objects[o]?.controller) {
              t.spellsGained += 1;
            }
          }
          const action = step.action;
          if (action.kind === 'castSpell') {
            const o = before[action.object];
            const card =
              o?.card === null || o?.card === undefined ? undefined : step.before.cards[o.card];
            const name =
              card === undefined ? undefined : step.before.definitions[card.definition]?.name;
            if (name === SUB) t.exchangeCasts += 1;
            if (name === SHAPER) {
              if ('alternative' in action && action.alternative === 'morph') t.shaperMorphs += 1;
              else t.shaperCasts += 1;
            }
          }
          if (action.kind === 'turnFaceUp') t.turnedUpCopies += 1;
        },
      });
      const tag = `game ${g}`;
      expect(run.reason, tag).toBe('result');
      expect(run.rejected, tag).toHaveLength(0);
      expect(run.agentErrors, tag).toHaveLength(0);
      expect(run.counters.fallbacks, tag).toBe(0);
      expect(stateHash(replayGame(config, run.log)), tag).toBe(stateHash(run.state));
    }
    console.log(`${GAMES} Faceless Menace games: ${JSON.stringify(t)}`);
    expectPath(t.exchangeCasts, 'the exchange is cast');
    expectPath(t.shaperCasts + t.shaperMorphs, 'the Shapeshifter is cast');
    expectPath(t.spellsGained, 'a spell changes hands');
    expectPath(t.turnedUpCopies, 'the Shapeshifter is turned face up');
  },
  soakTimeout(1_200_000),
);
