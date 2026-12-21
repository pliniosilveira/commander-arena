/**
 * The enemy deck of a campaign battle (issue 1175): the deck builder with no screen (`builder/headless.ts`) asked for a deck from
 * the DM's battle spec, under the caps of an ordinary battle or of a boss, with what the calls cost. A fresh builder session per
 * deck, so one battle's cards never leak into the next.
 */
import type { BuilderApi, BuilderEvent } from '../builder/agent';
import { buildDeckFromSpec } from '../builder/headless';
import { type BuilderDeps, BuilderSession } from '../builder/session';
import { callCostUsd } from '../game/claude/prices';
import type { BattleSpec } from './schema';
import type { EnemyDecks } from './session';

export interface EnemyDeckDeps {
  readonly api: BuilderApi;
  /** The card search, the Scryfall client and the support check of the import screen. */
  readonly builder: BuilderDeps;
}

export function createEnemyDecks(deps: EnemyDeckDeps): EnemyDecks {
  return async (spec: BattleSpec, onProgress) => {
    let costUsd = 0;
    try {
      const result = await buildDeckFromSpec({
        api: deps.api,
        session: new BuilderSession(deps.builder),
        spec: {
          description: spec.enemy,
          boss: spec.boss,
          ...(spec.commander === null ? {} : { commander: spec.commander }),
          ...(spec.storyCards.length === 0 ? {} : { storyCards: spec.storyCards }),
        },
        onUsage: (usage) => {
          costUsd += callCostUsd(usage.model, usage);
        },
        // The builder's steps in plain words ("Searching cards: …"), for the waiting screen.
        onEvent: (event: BuilderEvent) => {
          if (event.kind === 'step') onProgress?.(event.text);
        },
      });
      if (!result.ok) return { ok: false, problem: result.problem, costUsd };
      return { ok: true, name: result.name, text: result.text, costUsd };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, problem: `The enemy deck could not be built: ${message}`, costUsd };
    }
  };
}
