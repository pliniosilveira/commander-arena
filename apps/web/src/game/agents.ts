/**
 * The opponent of the web game (D-164): which agent a `NewGameOptions.ai` names. `HeuristicAgent` is
 * what the player gets (it has one level, D-168); `CasualAgent` stays for the tests and `?ai=casual`.
 * `claude` is the Claude opponent (issue 624): a `PlannedAgent` that follows the plans of the advisor the page
 * supplies and hands every other decision to a `HeuristicAgent`, with a second `HeuristicAgent` (the same seed, its own PRNG state)
 * for the shadow decisions. Framework-free and clock-free: the agent reads time only through the `DecideContext`
 * the host passes.
 */
import {
  type Agent,
  CasualAgent,
  HeuristicAgent,
  type KnownDecklist,
  type MulliganRules,
  type PlanAdvisor,
  PlannedAgent,
} from '@commander-arena/ai';
import type { AiKind } from './protocol';

/** What a Claude opponent needs beside its seed: the advisor (absent: it plays offline) and the decklists it may know (A31). */
export interface AgentExtras {
  readonly advisor?: PlanAdvisor;
  readonly decklists?: readonly KnownDecklist[];
  readonly mulliganRules?: MulliganRules;
}

/** The agent for `kind`, seeded with `seed` (its own PRNG; the game's is never shared). */
export function createAgent(seed: number, kind: AiKind, extras: AgentExtras = {}): Agent {
  if (kind === 'casual') return new CasualAgent({ seed });
  if (kind === 'claude') {
    return new PlannedAgent({
      name: `claude#${seed}`,
      executor: new HeuristicAgent({ seed }),
      shadow: new HeuristicAgent({ seed, name: `shadow#${seed}` }),
      ...(extras.advisor === undefined ? {} : { advisor: extras.advisor }),
      ...(extras.decklists === undefined ? {} : { decklists: extras.decklists }),
      ...(extras.mulliganRules === undefined ? {} : { mulliganRules: extras.mulliganRules }),
    });
  }
  return new HeuristicAgent({ seed });
}
