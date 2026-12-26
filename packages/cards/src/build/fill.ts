/**
 * The deterministic half of the deck builder (issue 1174): from a commander, a pool of candidate cards, the cards the
 * player insists on and the cards Claude picked, it fills a 100-card deck the engine can play.
 *
 * Order of filling:
 * 1. the player's must-have cards, then Claude's picks, in the order given (a card that cannot go in is reported, with
 *    why);
 * 2. the jobs every deck needs (ramp, draw, removal, wipes), up to their targets, with the most popular eligible cards;
 * 3. the rest of the spells, most popular first;
 * 4. nonbasic lands, most popular first, up to a share of the land target that grows with the number of colors;
 * 5. basic lands for the rest, split by the colored mana symbols of the deck's spells.
 *
 * Only supported, Commander-legal cards inside the commander's color identity go in (CR 903.4, 903.5c; SPEC 7.1), one of
 * each except basic lands (CR 903.5b). Claude decides the deck's character through its picks; this code only makes it a
 * complete, legal deck. Pure and synchronous: the same input always gives the same deck.
 */
import type { ColorLetter, StoredCard } from '../types';
import { isBasicLand } from '../validate/card-facts';
import { manaSymbolsOf } from '../validate/companion';
import type { DeckMainEntry } from '../validate/deck';
import { COMMANDER_DECK_SIZE } from '../validate/deck';
import {
  byPopularity,
  type CandidateCard,
  DEFAULT_TARGETS,
  type DeckTargets,
  type Ineligibility,
  identityOf,
  ineligibility,
} from './candidates';
import { cardRoles, type DeckRole } from './roles';

export interface FillInput {
  readonly commanders: readonly StoredCard[];
  /** Every card the builder may choose from, basic lands included. */
  readonly pool: readonly CandidateCard[];
  /** The player's must-have cards, by name: added first. */
  readonly mustInclude?: readonly string[];
  /** Claude's picks, by name, best first: added after the must-haves. */
  readonly picks?: readonly string[];
  /** Cards the request rules out, by name. */
  readonly exclude?: readonly string[];
  readonly targets?: Partial<DeckTargets>;
}

export interface SkippedCard {
  readonly name: string;
  readonly reason: Ineligibility | 'not found' | 'deck full';
}

export interface FillResult {
  /** The deck without its commanders, as `validateDeck` takes it. */
  readonly main: DeckMainEntry[];
  /** Must-haves and picks that did not go in, with why. */
  readonly skipped: SkippedCard[];
  /** Plain sentences on what the pool could not supply ("only 6 ramp cards of 10"). */
  readonly shortfalls: string[];
}

/** The jobs filled before the rest of the spells, in this order. */
const ROLE_ORDER = ['ramp', 'draw', 'removal', 'wipe'] as const;

const BASIC_TYPE: Readonly<Record<ColorLetter, string>> = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
};

/** The most nonbasic lands for an identity of this many colors: more colors need more fixing. */
export function nonbasicLandCap(colors: number, lands: number): number {
  const share = colors === 0 ? 0.25 : colors === 1 ? 0.2 : colors === 2 ? 0.4 : 0.55;
  return Math.round(lands * share);
}

function isLand(card: StoredCard): boolean {
  return cardRoles(card).includes('land');
}

const ALL_BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] as const;

/**
 * Whether a land can find or make mana the deck uses. A fetch land has no color identity of its own (it has no mana
 * symbol, CR 903.4), so Flooded Strand is legal in a black-green deck, where it finds nothing: a land that names basic
 * land types must name one of the deck's.
 */
export function landFitsIdentity(card: StoredCard, identity: readonly ColorLetter[]): boolean {
  const text = card.faces.map((face) => face.oracleText).join('\n');
  const named = ALL_BASIC_TYPES.filter((type) => new RegExp(`\\b${type}\\b`).test(text));
  if (named.length === 0) return true;
  return identity.some((color) =>
    named.includes(BASIC_TYPE[color] as (typeof ALL_BASIC_TYPES)[number]),
  );
}

const COLOR_WORDS: Readonly<Record<string, ColorLetter>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/** The words right before "spell(s)" that say which spells: "red or green instant or sorcery", "blue". */
const SPELL_KIND =
  /\b((?:(?:white|blue|black|red|green|colorless|multicolored|artifact|creature|enchantment|planeswalker|instant|sorcery|and\/or|and|or),?\s+)+)spells?\b/g;

/**
 * Whether a card that helps the spells its controller casts helps any this deck has. Ruby Medallion ("Red spells you cast
 * cost {1} less") has no color identity (a color word is not a mana symbol, CR 903.4), so it is legal in a green-blue deck,
 * where it does nothing: when every such line asks for a color, one must be the deck's. Only the cards the game chooses are
 * held to this; the player's and Claude's picks are not.
 */
export function spellFitsIdentity(card: StoredCard, identity: readonly ColorLetter[]): boolean {
  let colored = false;
  const text = card.faces.map((face) => face.oracleText).join('\n');
  for (const sentence of text.toLowerCase().split(/[.\n]/)) {
    if (!/\byou cast\b/.test(sentence)) continue;
    for (const [, kind = ''] of sentence.matchAll(SPELL_KIND)) {
      const words = kind.split(/[\s,]+/);
      // "Artifact and red spells": the artifacts count in any deck.
      if (words.some((w) => w === 'artifact' || w === 'colorless' || w === 'multicolored')) {
        return true;
      }
      const colors = words.flatMap((w) => COLOR_WORDS[w] ?? []);
      if (colors.some((color) => identity.includes(color))) return true;
      if (colors.length > 0) colored = true;
    }
  }
  return !colored;
}

/** A spell job counts as full past its target plus this share of it, so the rest of the spells is not all ramp. */
const ROLE_OVERFLOW = 0.3;

/** A role the deck counts toward a target: counterspells count as removal. */
function fills(role: (typeof ROLE_ORDER)[number], roles: readonly DeckRole[]): boolean {
  return roles.includes(role) || (role === 'removal' && roles.includes('counter'));
}

/** How many times each color appears in the mana costs of these cards (a hybrid symbol counts for both colors). */
export function colorWeights(cards: readonly StoredCard[]): Record<ColorLetter, number> {
  const weights: Record<ColorLetter, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  for (const card of cards) {
    for (const symbol of manaSymbolsOf(card)) {
      for (const color of ['W', 'U', 'B', 'R', 'G'] as const) {
        if (symbol.toUpperCase().includes(color)) weights[color] += 1;
      }
    }
  }
  return weights;
}

/** `total` split over `colors` in proportion to `weights` (largest remainder; even split when no weight). */
export function splitByWeight(
  total: number,
  colors: readonly ColorLetter[],
  weights: Readonly<Record<ColorLetter, number>>,
): Map<ColorLetter, number> {
  const sum = colors.reduce((acc, color) => acc + weights[color], 0);
  const share = (color: ColorLetter) =>
    sum === 0 ? total / colors.length : (total * weights[color]) / sum;
  const result = new Map<ColorLetter, number>();
  let given = 0;
  for (const color of colors) {
    const whole = Math.floor(share(color));
    result.set(color, whole);
    given += whole;
  }
  const byRemainder = [...colors].sort((a, b) => {
    const diff = share(b) - Math.floor(share(b)) - (share(a) - Math.floor(share(a)));
    return diff !== 0 ? diff : colors.indexOf(a) - colors.indexOf(b);
  });
  for (let i = 0; given < total && byRemainder.length > 0; i += 1) {
    const color = byRemainder[i % byRemainder.length] as ColorLetter;
    result.set(color, (result.get(color) ?? 0) + 1);
    given += 1;
  }
  return result;
}

export function fillDeck(input: FillInput): FillResult {
  const targets: DeckTargets = { ...DEFAULT_TARGETS, ...input.targets };
  const spellSlots = COMMANDER_DECK_SIZE - input.commanders.length - targets.lands;
  const byName = new Map<string, CandidateCard>();
  for (const candidate of input.pool) {
    const key = candidate.stored.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, candidate);
  }
  const ranked = [...byName.values()].sort(byPopularity);
  const identity = identityOf(
    input.commanders,
    [...(input.mustInclude ?? []), ...(input.picks ?? [])].flatMap(
      (name) => byName.get(name.toLowerCase())?.stored ?? [],
    ),
    ranked.filter((c) => c.supported).map((c) => c.stored),
  );

  const main: StoredCard[] = [];
  const inDeck = new Set(input.commanders.map((card) => card.name.toLowerCase()));
  const excluded = new Set((input.exclude ?? []).map((name) => name.toLowerCase()));
  let gameChangers = input.commanders.filter((card) => card.gameChanger === true).length;
  let tutors = 0;
  const skipped: SkippedCard[] = [];
  const shortfalls: string[] = [];

  const reasonFor = (candidate: CandidateCard) =>
    ineligibility(candidate, {
      identity,
      inDeck,
      excluded,
      gameChangers,
      maxGameChangers: targets.maxGameChangers,
      tutors,
      maxTutors: targets.maxTutors,
    });
  const add = (candidate: CandidateCard) => {
    main.push(candidate.stored);
    inDeck.add(candidate.stored.name.toLowerCase());
    if (candidate.stored.gameChanger === true) gameChangers += 1;
    if (cardRoles(candidate.stored).includes('tutor')) tutors += 1;
  };
  const spells = () => main.filter((card) => !isLand(card)).length;
  const lands = () => main.filter((card) => isLand(card)).length;
  const room = () => COMMANDER_DECK_SIZE - input.commanders.length - main.length;

  // 1. Must-haves, then Claude's picks. A must-have may take a land or spell slot beyond its target; a pick may not.
  const named = (names: readonly string[], mustHave: boolean) => {
    for (const name of names) {
      const candidate = byName.get(name.toLowerCase());
      if (candidate === undefined) {
        skipped.push({ name, reason: 'not found' });
        continue;
      }
      const reason = reasonFor(candidate);
      if (reason !== null) {
        skipped.push({ name: candidate.stored.name, reason });
        continue;
      }
      const land = isLand(candidate.stored);
      const full = mustHave
        ? room() <= 0
        : land
          ? lands() >= targets.lands
          : spells() >= spellSlots;
      if (full) {
        skipped.push({ name: candidate.stored.name, reason: 'deck full' });
        continue;
      }
      add(candidate);
    }
  };
  named(input.mustInclude ?? [], true);
  named(input.picks ?? [], false);

  const eligibleSpells = () =>
    ranked.filter(
      (c) => !isLand(c.stored) && spellFitsIdentity(c.stored, identity) && reasonFor(c) === null,
    );

  // 2. The jobs every deck needs.
  for (const role of ROLE_ORDER) {
    const target = targets[role];
    let have = main.filter((card) => fills(role, cardRoles(card))).length;
    for (const candidate of eligibleSpells()) {
      if (have >= target || spells() >= spellSlots) break;
      if (!fills(role, cardRoles(candidate.stored)) || reasonFor(candidate) !== null) continue;
      add(candidate);
      have += 1;
    }
    if (have < target) {
      shortfalls.push(`only ${have} ${role === 'wipe' ? 'board wipe' : role} cards of ${target}`);
    }
  }

  // 3. The rest of the spells, skipping a card whose every job is already well past its target.
  const overflowing = (roles: readonly DeckRole[]) =>
    roles.length > 0 &&
    roles.every((role) => {
      const job = ROLE_ORDER.find((r) => fills(r, [role]));
      if (job === undefined) return false;
      const have = main.filter((card) => fills(job, cardRoles(card))).length;
      return have >= targets[job] + Math.ceil(targets[job] * ROLE_OVERFLOW);
    });
  for (const candidate of eligibleSpells()) {
    if (spells() >= spellSlots) break;
    if (reasonFor(candidate) !== null || overflowing(cardRoles(candidate.stored))) continue;
    add(candidate);
  }
  if (spells() < spellSlots) {
    shortfalls.push(`only ${spells()} spells of ${spellSlots}: the rest are basic lands`);
  }

  // 4. Nonbasic lands.
  const nonbasicCap = nonbasicLandCap(identity.length, targets.lands);
  let nonbasics = main.filter((card) => isLand(card) && !isBasicLand(card)).length;
  for (const candidate of ranked) {
    if (nonbasics >= nonbasicCap || room() <= 0 || lands() >= targets.lands) break;
    const { stored } = candidate;
    if (!isLand(stored) || isBasicLand(stored) || reasonFor(candidate) !== null) continue;
    if (!landFitsIdentity(stored, identity)) continue;
    add(candidate);
    nonbasics += 1;
  }

  // 5. Basic lands for every slot left.
  const basicsNeeded = room();
  if (basicsNeeded > 0) {
    const basic = (color: ColorLetter | null): CandidateCard | undefined =>
      ranked.find((c) => {
        if (!isBasicLand(c.stored) || !c.supported) return false;
        const type = c.stored.faces[0]?.typeLine ?? '';
        return color === null
          ? c.stored.colorIdentity.length === 0
          : type.includes(BASIC_TYPE[color]) && !type.includes('Snow');
      });
    const colors = identity.length === 0 ? [] : identity;
    const split =
      colors.length === 0
        ? new Map<ColorLetter | null, number>([[null, basicsNeeded]])
        : splitByWeight(basicsNeeded, colors, colorWeights([...input.commanders, ...main]));
    for (const [color, count] of split) {
      const land = basic(color);
      if (land === undefined) {
        shortfalls.push(
          `no ${color === null ? 'colorless basic land' : BASIC_TYPE[color]} in the pool for ${count} slots`,
        );
        continue;
      }
      for (let i = 0; i < count; i += 1) main.push(land.stored);
    }
  }

  const counts = new Map<string, { card: StoredCard; count: number }>();
  for (const card of main) {
    const known = counts.get(card.name);
    if (known) known.count += 1;
    else counts.set(card.name, { card, count: 1 });
  }
  return { main: [...counts.values()], skipped, shortfalls };
}
