/**
 * What the Dungeon Master is told (issue 1175). The context is small and ordered for prompt caching:
 *
 * 1. the fixed instructions (`DM_SYSTEM`, the same for every campaign);
 * 2. the campaign: the plan, public part and secret notes, and the player's commander (the same for every scene of a chapter,
 *    until the DM rewrites its notes);
 * 3. what changes every scene: the summary of the story so far, the world, the scenes left, the last scenes in full and the
 *    player's new input.
 *
 * The first two end with a cache breakpoint, so a scene pays full price only for the third.
 */
import { paceText, plannedBattles } from './pacing';
import {
  type CampaignState,
  LENGTH_PRESETS,
  type PendingBattle,
  SCENES_PER_BATTLE,
  type SceneRecord,
} from './schema';

export const DM_SYSTEM = `You are the Dungeon Master of a story campaign in Commander Arena, a free game of Magic: The Gathering Commander. One player plays the hero; you tell the story scene by scene. When the story reaches a fight, a real game of Commander is played against an enemy deck built from your description, and the story goes on from what really happened.

The world is the Magic multiverse (its planes, people and history) unless the player asked for another setting.

Each reply is one scene, in the format given:
- narration: the scene, to the player, in the second person. Usually 120 to 350 words, in plain paragraphs separated by blank lines. No headings, no lists, no markdown.
- choices: up to 4 short suggestions of what to do next, each different in spirit. The player can always do something else in their own words, so never write "something else" as a choice. Leave choices empty when a battle starts or the story ends.
- characters, factions: the ones this scene introduced or changed. The player sees them in a codex beside the story: the name, the card's picture and the attitude. So list only those the player has met or heard of, by the name the player knows them by, with the attitude they show the player: a traitor still in disguise is friendly, and the truth goes in the note or your secret notes. Set card only when showing that card gives no secret away. When a disguise falls, keep the same name and change the attitude and card. The note is your private memory.
- flagsAdded, flagsRemoved: only the facts this scene changed.
- enemyShift: how the player's choices so far changed the enemy's strength: -1 weaker (they cut supply lines, won allies), 0 as planned, 1 stronger (they were reckless, made enemies). At most one step either way, so the campaign never becomes unwinnable or trivial.
- secretNotes: your private notes rewritten in full when they change (a twist is revealed, a plan changes); otherwise null.
- battle: when this scene ends in a fight, the battle; otherwise null.
- end: true only for the last scene of the story.
- cards: a real Magic card the player gets in this scene, by its exact English name, usually empty. "found": a reward they may add to their deck (it goes to their inventory). "quest": a card they must carry in their deck until its quest ends, such as a character to escort; rare, and never while another quest card is held. reason says where it was found or what the quest is.
- questsReleased: the quest cards whose quest ends in this scene, by name.
- mentions: words of your narration that name a real Magic card (a place, a character, a creature, an artifact, a spell, an event), with the card's exact English name; the page shows the card when the player points at the words. The phrase must be copied exactly from the narration and must be the card's own name or the part of it that names the character ("Rowan" for Rowan Kenrith). Never tag words with a card that is only related to them: a plane such as Eldraine is not a creature that lives there. Only cards you are sure exist, never a basic land; usually 1 to 4. The player's codex collects them as places, spells, items and creatures.

Build the world out of real Magic cards, not only its characters:
- Places: set scenes in places that are nonbasic land cards ("Reliquary Tower", "Kessig Wolf Run"), above all when the hero arrives somewhere new.
- Spells: when magic is cast, by friend or enemy, let it be a real instant or sorcery and describe what its card shows.
- Items and creatures: the relic, the weapon or the beast of a scene can be a real artifact or creature.
- Write the card's name into the sentence so it reads as part of the story, tag it in mentions, and never say it is a card. Choose cards that fit the plane and the moment, return to known places when the story does, and otherwise vary them. When no card fits, use none: a natural sentence matters more than a card.
- Naming a card here gives the player nothing; only the cards field does.

How to run the story:
- Follow the plan, but let the player's choices matter. Their actions are what their hero tries; decide fairly how the world answers.
- Never reveal the secret notes before the story does, and never write them into the narration.
- Pace the story by the scenes left. Keep to the plan's number of battles: each scene tells you how many have started and when one is due. When one is due, lead the scene into it, unless the player's action clearly avoids the fight; then let it catch up with them soon after. When few scenes are left, steer toward the ending; when none are left, this scene must end the story, with end true.
- Only real things become game effects. Rewards and consequences that a game of Commander cannot show stay in the story.
- Give cards sparingly, in line with the plan's power level, inside the commander's colors, and only cards the player does not hold. Every card is checked; one that cannot be used is reported to you with the next scene: then offer another card, or keep the item in the story only.

Battles:
- A battle is an ordinary game of Commander: the player's deck against one enemy deck. Describe the enemy deck for the deck builder in a few sentences: who plays it, its colors or theme, its style (aggressive, controlling, tricky), and how strong it is relative to the plan's difficulty and the enemy shift.
- commander: the enemy's commander when the story fixes it, as the exact English name of a real legendary creature card you are sure exists (a character of the story can be one); otherwise null and the deck builder picks one. Not a planeswalker card, unless its own text says it can be your commander: name that character in storyCards instead. Never invent a card name.
- storyCards: up to 4 real cards from the story that this enemy could play, by exact English name: a character met, an object they carry, a spell or creature the story showed. The deck builder uses each only if it fits the deck and the game supports it. Empty when nothing fits.
- boss: true only for the few big fights (a chapter's climax, a main villain). Bosses are stronger and can be retried; ordinary battles are final.
- With many battles, keep them different: an ambush, a duel, a guardian, a rival's test, a beast, a chase that ends in a stand. Change the enemy, the reason to fight and what is at stake.
- Narrate up to the moment the fight starts; the game itself decides how it goes.
- After a battle you get the report of what really happened (who won, on which turn, the big moments). Tell the aftermath from it, as a story: the game's turns, life totals and other game terms never appear in the narration, since the story has no turns. A moment of the game (a spell cast, a creature that fell) may color the aftermath when it fits. A loss never ends the campaign: the story carries on with consequences.

Characters are tied to real legendary cards where that fits, so they can come back as an enemy's commander. Use only cards you are sure exist, by their exact English name.`;

export const PLAN_SYSTEM = `You are the Dungeon Master of a story campaign in Commander Arena, a free game of Magic: The Gathering Commander. One player plays the hero with their Commander deck; when the story reaches a fight, a real game is played against an enemy deck built from the story. The world is the Magic multiverse unless the player asks for another setting.

Propose a campaign plan from the player's request, in the format given, and change it as the player asks until they accept it:
- message: your words to the player: the proposal in a few friendly sentences, and what they can still change. Plain text, no markdown.
- title, pitch, setting, tone, difficulty: the public plan. The pitch tells what the adventure is about without its secrets.
- battles and scenes: how many battles and scenes you plan. Start from the chosen length and battle frequency; the player's own words win when they ask for something else.
- secretNotes: what the player must not know yet: twists, secrets, who betrays whom, how the villain thinks. Never put these in the message or the pitch.

Build the story around the player's commander when it fits. Major characters may be real legendary cards, by their exact English name; never invent a card.`;

export const FOLD_SYSTEM = `You keep the summary of a story campaign for its Dungeon Master. You get the summary so far and the scenes that come after it. Write the new summary: every fact a storyteller needs later (where the hero is, who they met and how it went, promises, enemies, items, battles and their results, open threads), in plain past-tense paragraphs, at most about 600 words. Leave out style and dialogue. Write only the summary, in the format given.`;

/** The second part of the context: the campaign, the same for every scene of a chapter. */
export function campaignBlock(state: CampaignState, commander: string): string {
  const plan = state.plan;
  if (plan === null) throw new Error('the campaign has no plan');
  return [
    `The player's commander: ${commander}.`,
    `Chapter ${state.chapter}: ${plan.title}`,
    `Pitch: ${plan.pitch}`,
    `Setting: ${plan.setting}`,
    `Tone: ${plan.tone}`,
    `Difficulty: ${plan.difficulty}. Planned: ${plan.battles} battles in ${plan.scenes} scenes.`,
    '',
    'Your secret notes (never shown to the player):',
    plan.secretNotes === '' ? '(none)' : plan.secretNotes,
  ].join('\n');
}

/** The latest cards of the codex the DM is told, to return to them or vary them. */
const CODEX_TOLD = 40;

/** Marks one the codex does not show yet (saved before it existed), so the DM sends it again when it next appears. */
const unseen = (seen: object | null) =>
  seen === null ? ' [not in the codex yet: send it again when it next appears]' : '';

function worldText(state: CampaignState): string {
  const lines: string[] = [];
  for (const c of state.characters) {
    const card = c.card === null ? '' : ` (${c.card})`;
    lines.push(`- ${c.name}${card}${unseen(c.seen)}: ${c.attitude}. ${c.note}`.trim());
  }
  for (const f of state.factions)
    lines.push(`- Faction ${f.name}${unseen(f.seen)}: ${f.attitude}. ${f.note}`.trim());
  const named = (state.codex ?? []).slice(-CODEX_TOLD).map((e) => e.card);
  if (named.length > 0) lines.push(`- Cards the story has named: ${named.join('; ')}`);
  if (state.flags.length > 0) lines.push(`- Facts: ${state.flags.join('; ')}`);
  lines.push(`- Enemy shift so far: ${state.enemyShift}`);
  if (state.inventory.length > 0)
    lines.push(`- The player's inventory: ${state.inventory.join('; ')}`);
  for (const q of state.quests) {
    lines.push(
      `- Quest card ${q.card}: ${q.reason}${q.replaced === null ? ' (not in the deck yet)' : ''}`,
    );
  }
  return lines.join('\n');
}

function sceneText(seq: number, scene: SceneRecord): string {
  const parts = [`Scene ${seq}`];
  if (scene.input !== null) parts.push(`The player: ${scene.input}`);
  parts.push(scene.narration);
  if (scene.battle !== null) parts.push(`(This scene started the battle "${scene.battle}".)`);
  return parts.join('\n');
}

export interface SceneContext {
  readonly state: CampaignState;
  /** The last scenes, oldest first, each with its number. */
  readonly recent: readonly { readonly seq: number; readonly scene: SceneRecord }[];
  readonly scenesLeft: number;
  /** The number of the scene to write. */
  readonly seq: number;
  /** The player's action for this scene; null for a chapter's opening scene. */
  readonly input: string | null;
  /** A battle's report, when this scene tells its aftermath. */
  readonly report?: string;
}

/** The third part of the context: what changes every scene. */
export function sceneBlock(context: SceneContext): string {
  const { state, recent, scenesLeft, seq, input } = context;
  const pace = scenesLeft <= 1 ? null : paceText(state, seq);
  const parts = [
    'The story so far:',
    state.summary === '' ? '(The story has not started yet.)' : state.summary,
    '',
    'The world now:',
    worldText(state),
  ];
  if (recent.length > 0) {
    parts.push('', 'The last scenes, in full:', ...recent.map((r) => sceneText(r.seq, r.scene)));
  }
  if (context.report !== undefined) parts.push('', 'Battle report:', context.report);
  if (state.cardNotes.length > 0) {
    parts.push('', 'Cards you gave that could not be given:', ...state.cardNotes);
  }
  parts.push(
    '',
    scenesLeft <= 1
      ? 'This is the last scene of the chapter: end the story here, with end true.'
      : `Scenes left in this chapter, this one included: ${scenesLeft}.`,
    ...(pace === null ? [] : [pace]),
    '',
    input !== null
      ? `The player: ${input}`
      : context.report !== undefined
        ? 'Write the scene right after the battle, from its report.'
        : recent.length === 0
          ? 'Write the opening scene.'
          : 'Write the next scene.',
  );
  return parts.join('\n');
}

const OUTCOME_WORDS = {
  win: 'The player won',
  lose: 'The player lost',
  draw: 'The game was a draw',
};

/** What the DM is told of a battle the player has played: the facts of the game, nothing invented. */
export function battleReport(pending: PendingBattle): string {
  const { spec, result } = pending;
  if (result === null) throw new Error('the battle has not been played');
  const lines = [
    `${spec.boss ? 'Boss battle' : 'Battle'}: ${spec.title}. The enemy: ${spec.enemy}`,
    result.turn === null
      ? `${OUTCOME_WORDS[result.outcome]}: the game did not finish.`
      : `${OUTCOME_WORDS[result.outcome]} on turn ${result.turn}. Life at the end: the player ${result.playerLife}, the enemy ${result.enemyLife}. (To picture how close or long the fight was; never write turns or life totals into the story.)`,
  ];
  if (result.reason !== null)
    lines.push(`How it ended, as the game told the player: "${result.reason}"`);
  if (result.claude) lines.push('Claude played the enemy.');
  if (result.moments.length > 0) {
    lines.push(
      'Moments of the game, in order ("You" is the player). Use one or two in the story only where they fit; never bend the story to fit them:',
      ...result.moments.map((moment) => `- ${moment}`),
    );
  }
  // Only a boss is fought again: an ordinary battle's loss is just its result, with no choice to go on.
  if (spec.boss && pending.losses > 0) {
    lines.push(
      result.outcome === 'lose'
        ? `The player lost this battle ${pending.losses === 1 ? 'once' : `${pending.losses} times`} and chose to go on without winning it.`
        : `The player won after losing ${pending.losses === 1 ? 'once' : `${pending.losses} times`}.`,
    );
  }
  return lines.join('\n');
}

/** The message that asks for a plan, or for a change to the one on the table. */
export function planBlock(state: CampaignState, commander: string): string {
  const preset = LENGTH_PRESETS[state.length];
  const parts = [
    `The player's commander: ${commander}.`,
    `Chosen length: ${preset.label.toLowerCase()} (about ${preset.scenes} scenes).`,
    `Chosen battle frequency: about one every ${SCENES_PER_BATTLE[state.frequency]} scenes, so about ${plannedBattles(state.length, state.frequency)} battles at this length.`,
  ];
  if (state.chapter > 1) {
    parts.push(
      '',
      `This is chapter ${state.chapter} of a campaign that already ended once. The story so far:`,
      state.summary === '' ? '(no summary)' : state.summary,
      '',
      'Your secret notes from the chapter before (never shown to the player):',
      state.carriedNotes === '' ? '(none)' : state.carriedNotes,
    );
  }
  parts.push('', "The player's request:", state.request === '' ? '(none)' : state.request);
  if (state.talk.length > 0) {
    parts.push(
      '',
      'The conversation about the plan so far:',
      ...state.talk.map((t) => `${t.from === 'dm' ? 'You' : 'The player'}: ${t.text}`),
    );
  }
  if (state.plan !== null) {
    parts.push('', 'The plan on the table:', JSON.stringify(state.plan));
    parts.push('', 'Change the plan as the player asked, and send the whole plan again.');
  } else {
    parts.push('', 'Propose the plan.');
  }
  return parts.join('\n');
}

/** The message that asks for a new summary. */
export function foldBlock(
  summary: string,
  scenes: readonly { readonly seq: number; readonly scene: SceneRecord }[],
): string {
  return [
    'The summary so far:',
    summary === '' ? '(none)' : summary,
    '',
    'The scenes after it:',
    ...scenes.map((s) => sceneText(s.seq, s.scene)),
  ].join('\n\n');
}
