/**
 * How often a campaign fights. The player chooses a frequency, the plan turns it into a number of battles, and before each scene
 * the DM is told how many have started, how long ago the last one was, and whether one is due now: without the count it cannot
 * keep to the plan, since old scenes reach it only as a summary.
 */
import {
  type CampaignLength,
  type CampaignState,
  type Frequency,
  LENGTH_PRESETS,
  SCENES_PER_BATTLE,
} from './schema';

/** The battles a campaign of this length starts from: the DM's plan and the player's words may change it. */
export function plannedBattles(length: CampaignLength, frequency: Frequency): number {
  return Math.round(LENGTH_PRESETS[length].scenes / SCENES_PER_BATTLE[frequency]);
}

/** Scene `seq` tells the aftermath of the battle the scene before it started. */
function isAftermath(state: CampaignState, seq: number): boolean {
  return state.battleScenes?.at(-1) === seq - 1;
}

/**
 * Should scene `seq` start a battle? The planned battles are spread evenly over the chapter, the last one a scene before its end
 * so that the last scene can tell its aftermath. A story behind the plan catches up, but never in an aftermath.
 */
export function battleDue(state: CampaignState, seq: number): boolean {
  const { plan, battleScenes } = state;
  if (plan === null || battleScenes === null || isAftermath(state, seq)) return false;
  const scene = seq - state.chapterStart;
  if (scene >= plan.scenes) return false;
  const expected = Math.floor((scene * plan.battles) / Math.max(1, plan.scenes - 1));
  return battleScenes.length < Math.min(plan.battles, expected);
}

/** What the DM is told about the battles before it writes scene `seq`; null when they were never counted. */
export function paceText(state: CampaignState, seq: number): string | null {
  const { plan, battleScenes } = state;
  if (plan === null || battleScenes === null) return null;
  const last = battleScenes.at(-1);
  const ago = last === undefined ? null : seq - last;
  const count = `Battles in this chapter: ${battleScenes.length} of the ${plan.battles} planned battles started${
    ago === null ? '' : `, the last one ${ago === 1 ? '1 scene' : `${ago} scenes`} ago`
  }.`;
  if (isAftermath(state, seq)) return `${count} No battle in this scene: it tells the aftermath.`;
  if (battleScenes.length >= plan.battles) {
    return `${count} All planned battles have started: another only if the story cannot do without it.`;
  }
  if (!battleDue(state, seq)) return count;
  return `${count} A battle is due: end this scene with one that grows out of what is happening.`;
}
