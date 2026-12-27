/**
 * The shapes of the campaign mode (issue 1175), in zod: what the Dungeon Master (DM) sends back, and the campaign's state as it is
 * saved. Every reply from Claude is checked here before anything uses it; a reply that fails is not saved, and the player gets a
 * retry. The same schemas are sent to the API as the reply's format (structured outputs), so Claude writes in this shape; the
 * limits the API does not take (lengths, counts) are left out of what is sent and checked here.
 *
 * Replies name every field, with `null` or `[]` for "nothing": no optional fields, so the format the API gets and the check here
 * agree.
 */
import { z } from 'zod';

export const LENGTHS = ['short', 'medium', 'long'] as const;
export type CampaignLength = (typeof LENGTHS)[number];

export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const ATTITUDES = ['hostile', 'wary', 'neutral', 'friendly', 'ally'] as const;

/** Each length as a starting point: about this many scenes. The player's words may change it. */
export const LENGTH_PRESETS: Readonly<Record<CampaignLength, { scenes: number; label: string }>> = {
  short: { scenes: 30, label: 'Short' },
  medium: { scenes: 100, label: 'Medium' },
  long: { scenes: 250, label: 'Long' },
};

/** How often the story fights, chosen apart from its length (`pacing.ts`). */
export const FREQUENCIES = ['few', 'normal', 'many'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** One battle about every this many scenes. */
export const SCENES_PER_BATTLE: Readonly<Record<Frequency, number>> = {
  few: 10,
  normal: 5,
  many: 3,
};

/** Scenes in one campaign across all its chapters (`worker/campaigns/rules.ts` holds the same cap). */
export const SCENE_CAP = 500;

/** The most battles a plan may hold: the densest frequency over the longest campaign. */
const BATTLE_CAP = Math.ceil(SCENE_CAP / SCENES_PER_BATTLE.many);

const line = (max: number) => z.string().trim().min(1).max(max);

/** A card name as the DM writes it; code looks it up before the card enters the game. */
const cardName = line(150);

const character = z.object({
  name: line(80),
  /** The real legendary card this character is, when there is one: it can lead an enemy deck or join the player. */
  card: cardName.nullable(),
  attitude: z.enum(ATTITUDES),
  /** What the DM keeps in mind about them. Never shown to the player. */
  note: z.string().max(300),
});

/**
 * What the codex may show of a character or faction: the scene that last changed it, and the attitude it had before that scene
 * (null when it was new). Null for one saved before the codex existed: its attitude was written as the DM's private knowledge
 * and could give a twist away, so it stays hidden until a scene names it again.
 */
const seen = z.object({ scene: z.number().int().min(1), from: z.enum(ATTITUDES).nullable() });

const cardEvent = z.object({
  name: cardName,
  /** found: the player may add it to their deck. quest: it must go in the deck until its quest ends. */
  kind: z.enum(['found', 'quest']),
  /** Why: where it was found, or what the quest is ("escort her to the elven city"). */
  reason: line(300),
});

const faction = z.object({
  name: line(80),
  attitude: z.enum(ATTITUDES),
  note: z.string().max(300),
});

export const battleSpecSchema = z.object({
  /** The fight's name, such as "The ambush at the bridge". */
  title: line(80),
  /** A boss battle may be retried, may be played by Claude, and its deck may hold 1 Game Changer and 1 tutor. */
  boss: z.boolean(),
  /** The enemy deck in the DM's words: who plays it, its theme and style, for the deck builder. */
  enemy: line(600),
  /** The enemy's commander when the story fixes it: a character's legendary card. */
  commander: cardName.nullable(),
  /** Cards of the story (a character, an object, a spell) offered to the deck builder: used only if they fit and are supported. */
  storyCards: z.array(cardName).max(4),
});
export type BattleSpec = z.infer<typeof battleSpecSchema>;

/** A battle spec as saved: one saved before story cards existed has none. */
const savedBattleSpecSchema = battleSpecSchema.extend({
  storyCards: z.array(cardName).max(4).default([]),
});

/** A story text naming a real card ("the old dragon Atla Palani"), so the page can show that card's picture over it. */
const mention = z.object({
  /** The words exactly as they stand in the narration. */
  phrase: line(80),
  /** The card they refer to, by its exact English name. */
  card: cardName,
});

/** What a battle's game came to, as the page read it from the end of the game. */
export const battleResultSchema = z.object({
  outcome: z.enum(['win', 'lose', 'draw']),
  /** How it ended, in the game-over screen's words ("Your life total reached 0."); null when it says nothing. */
  reason: z.string().max(300).nullable(),
  /** The turn it ended on, and the life totals then; null when the game never finished (the page was closed during it). */
  turn: z.number().int().min(0).nullable(),
  playerLife: z.number().int().nullable(),
  enemyLife: z.number().int().nullable(),
  /** Claude played the enemy (a boss battle), not the built-in AI. */
  claude: z.boolean(),
  /** A few lines of the game's log (spells cast, attacks, creatures lost), for the DM to use in the story if they fit. */
  moments: z.array(z.string().max(200)).max(12).default([]),
});
export type BattleResult = z.infer<typeof battleResultSchema>;

/** The DM's proposal of a campaign plan, or of a new chapter's plan. */
export const planReplySchema = z.object({
  /** The DM's words to the player about this proposal: shown in the conversation. */
  message: line(2000),
  title: line(120),
  /** The public pitch: what the adventure is about, without its secrets. */
  pitch: line(1500),
  setting: line(300),
  tone: line(200),
  difficulty: z.enum(DIFFICULTIES),
  /** How many battles the DM plans. */
  battles: z.number().int().min(1).max(BATTLE_CAP),
  /** How many scenes the DM plans: the scene budget it is told about as the story goes. */
  scenes: z.number().int().min(5).max(SCENE_CAP),
  /** Twists, secrets, who the traitor is: never shown to the player. */
  secretNotes: z.string().max(4000),
});
export type PlanReply = z.infer<typeof planReplySchema>;

/** One scene from the DM. */
export const sceneReplySchema = z.object({
  /** The story of this scene, to the player. Plain paragraphs. */
  narration: line(6000),
  /** Up to 4 suggested actions; the player may always write their own. Empty when a battle starts or the campaign ends. */
  choices: z.array(line(160)).max(4),
  /** Characters met or changed in this scene, by name: each replaces the one of the same name. */
  characters: z.array(character).max(8),
  factions: z.array(faction).max(6),
  /** Story facts that matter later, such as "the bridge is burned". */
  flagsAdded: z.array(line(120)).max(6),
  flagsRemoved: z.array(line(120)).max(6),
  /** How the player's choices moved the enemy: -1 weaker, 0 as planned, 1 stronger. Never more than one step. */
  enemyShift: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  /** The DM's secret notes, rewritten when they change; null keeps them. Never shown to the player. */
  secretNotes: z.string().max(4000).nullable(),
  /** A battle that starts after this scene, or null. */
  battle: battleSpecSchema.nullable(),
  /** The campaign (or this chapter) ends with this scene. */
  end: z.boolean(),
  /** Cards the player gets in this scene: found (to the inventory) or quest (into the deck until released). Checked by code. */
  cards: z.array(cardEvent).max(3),
  /** Quest cards whose quest ends in this scene, by name. */
  questsReleased: z.array(cardName).max(4),
  /** Words of the narration that name a real card: the page highlights them and shows the card on hover. */
  mentions: z.array(mention).max(10),
});
export type SceneReply = z.infer<typeof sceneReplySchema>;

/** The story so far, folded into a summary by a cheaper model every few scenes. */
export const foldReplySchema = z.object({
  summary: line(6000),
});

const savedCharacter = character.extend({ seen: seen.nullable().default(null) });
const savedFaction = faction.extend({ seen: seen.nullable().default(null) });

/** The most cards the codex keeps; past it the oldest go. */
export const CODEX_CAP = 150;

/** A real card the story named: the words it used, and the first scene that did. */
const codexEntry = z.object({
  card: z.string().max(150),
  phrase: z.string().max(80),
  scene: z.number().int().min(1),
});
export type CodexEntry = z.infer<typeof codexEntry>;

export const planSchema = planReplySchema.omit({ message: true });
export type CampaignPlan = z.infer<typeof planSchema>;

/** One line of the conversation about the plan. */
const planTalk = z.object({
  from: z.enum(['player', 'dm']),
  text: z.string().max(4000),
});

/** The campaign's state, packed into the `campaigns` row (`codec.ts`). */
export const campaignStateSchema = z.object({
  v: z.literal(1),
  /** planning: agreeing on the plan. playing: scenes. finished: a read-only story that may get a new chapter. */
  phase: z.enum(['planning', 'playing', 'finished']),
  length: z.enum(LENGTHS),
  /** How often the story fights. A campaign saved before the choice existed is normal; its agreed plan stays as it is. */
  frequency: z.enum(FREQUENCIES).default('normal'),
  /** The player's description of the adventure they want. */
  request: z.string().max(4000),
  /** The proposal on the table while planning; the agreed plan after. */
  plan: planSchema.nullable(),
  /** The conversation about the plan of the current chapter. */
  talk: z.array(planTalk).max(40),
  /** The secret notes of the chapter before, for the DM planning the next one. */
  carriedNotes: z.string().max(4000),
  chapter: z.number().int().min(1),
  /** The scene the current chapter starts after: its scene budget counts from here. */
  chapterStart: z.number().int().min(0),
  /**
   * The scenes of the current chapter that started a battle, oldest first. Null in a campaign saved before they were counted, until
   * opening it counts them from the journal.
   */
  battleScenes: z.array(z.number().int().min(1)).max(SCENE_CAP).nullable().default(null),
  /** The story of the scenes up to `foldedThrough`, in a few paragraphs. */
  summary: z.string().max(8000),
  foldedThrough: z.number().int().min(0),
  characters: z.array(savedCharacter).max(40),
  factions: z.array(savedFaction).max(16),
  /**
   * The cards the story has named, in the order it did. Null in a campaign saved before they were kept, until opening it collects
   * them from the journal.
   */
  codex: z.array(codexEntry).max(CODEX_CAP).nullable().default(null),
  flags: z.array(z.string().max(120)).max(40),
  enemyShift: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  /** Cards found in the story and not in the deck, by name; the player swaps them in between battles. */
  inventory: z.array(cardName).max(100),
  /** Quest cards: each goes in the deck (in place of `replaced`) and stays there until the DM releases it. */
  quests: z
    .array(z.object({ card: cardName, reason: line(300), replaced: cardName.nullable() }))
    .max(4),
  /** Released quest cards still in the deck: the player is offered to put the card they replaced back. */
  offers: z.array(z.object({ card: cardName, replaced: cardName })).max(8),
  /** Cards the DM gave that failed the check, with why: told to the DM with the next scene. */
  cardNotes: z.array(z.string().max(400)).max(8),
  /** A battle the story has reached and whose aftermath is not yet told. */
  pending: z
    .object({
      spec: savedBattleSpecSchema,
      /** The scene that started it. */
      scene: z.number().int().min(1),
      /** The enemy's deck once it is built: kept, so a boss fought again meets the same deck and nothing is paid twice. */
      deck: z.object({ name: line(120), text: z.string().min(1).max(32768) }).nullable(),
      /** The last game's result: a boss defeat waits for the player's choice, any other result for its aftermath. */
      result: battleResultSchema.nullable(),
      /** How many times the player lost this boss battle. */
      losses: z.number().int().min(0),
      /** Saved as the game starts and cleared by its result: still set later, the game was left without one (a reload). */
      fighting: z.object({ claude: z.boolean() }).nullable(),
    })
    .nullable(),
});
export type PendingBattle = NonNullable<CampaignState['pending']>;
export type CampaignState = z.infer<typeof campaignStateSchema>;

/** One scene of the journal, packed into a `campaign_scenes` row. */
export const sceneRecordSchema = z.object({
  /** What the player did, in their words or a chosen suggestion; null for the opening scene of a chapter. */
  input: z.string().max(2000).nullable(),
  narration: z.string().max(6000),
  choices: z.array(z.string().max(160)).max(4),
  /** The battle this scene ended with, by title. */
  battle: z.string().max(80).nullable(),
  /** The cards this scene gave, and the ones that could not be given (with why). */
  cards: z
    .array(
      z.object({
        name: z.string().max(150),
        kind: z.enum(['found', 'quest']),
        refused: z.string().max(400).nullable(),
      }),
    )
    .max(3)
    .optional(),
  /** Words of the narration that name a real card, as the DM gave them; the page shows only cards it can find. */
  mentions: z
    .array(z.object({ phrase: z.string().max(80), card: z.string().max(150) }))
    .max(10)
    .optional(),
});
export type SceneRecord = z.infer<typeof sceneRecordSchema>;

/** A new campaign's state: planning, with the player's request. */
export function newCampaignState(
  length: CampaignLength,
  request: string,
  frequency: Frequency = 'normal',
): CampaignState {
  return {
    v: 1,
    phase: 'planning',
    length,
    frequency,
    request,
    plan: null,
    talk: [],
    carriedNotes: '',
    chapter: 1,
    chapterStart: 0,
    battleScenes: [],
    summary: '',
    foldedThrough: 0,
    characters: [],
    factions: [],
    codex: [],
    flags: [],
    enemyShift: 0,
    inventory: [],
    quests: [],
    offers: [],
    cardNotes: [],
    pending: null,
  };
}
