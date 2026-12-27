/**
 * CasualAgent priority decisions. The engine lists `playLand` and `castSpell` only when they are
 * legal and affordable, so the agent never has to check costs. The casting flow pays with
 * `payAuto`, so manual mana abilities (`activateAbility`) are never needed and never sent, and the
 * agent never concedes. It activates only the abilities `casual-activations.ts` describes, and the mana ability that taps X tokens (`casual-tap-mana.ts`). After the
 * hand spells it casts a card from the graveyard with flashback when one is worth casting (step 2b);
 * the kicker question is answered in `casual-permanents.ts` (it pays whenever it is asked).
 *
 * The cost of a spell is what the view shows (`castCost`, with reductions and commander tax), and the
 * additional costs it asks (a sacrifice, a discard, life) must be worth paying (`casual-costs.ts`). A
 * card the engine lets it cast without paying its mana cost ("If you control a commander, you may cast
 * this spell without paying its mana cost") is cast that way: it costs the same additional costs and
 * saves the mana. Among equally valuable spells the cheaper one goes first, and a permanent that
 * makes the others cheaper goes before them.
 *
 * A face-down permanent of its own that would be better face up is turned up with the mana left after the spells (`casual-face-down.ts`).
 *
 * A card with several faces (split, Adventure, double-faced) has one option per face; each option is
 * judged as that face (`asFace`) and the agent plays one face per card (`pickFace`): an Adventure
 * card casts the Adventure first when its text names a target (and a hostile one exists), else the
 * creature, and the creature later from exile; a split or modal card casts the first face it can
 * afford and finds worthwhile. A modal card's land face is played only while the agent has fewer
 * than four lands and has no other land to play.
 */
import type {
  Action,
  GameView,
  NamedAlternativeKind,
  ObjectView,
  PriorityDecision,
} from '@commander-arena/engine';
import { chooseActivation, chooseRegenerateActivation } from './casual-activations';
import { alternativeSpend, chooseNamedAlternative, wantsBlitz } from './casual-alt-costs';
import {
  auraHasHost,
  commanderAuraWorthCasting,
  flashesForCommander,
  isAura,
  isEnchanted,
} from './casual-attachments';
import { championWorthCasting } from './casual-champion';
import { chooseBringCompanion } from './casual-companion';
import { copiesTargetSpell, copyWorthCasting, hasStorm } from './casual-copies';
import {
  additionalCostsWorthPaying,
  discountsHand,
  flashbackWorthPaying,
  ownGraveyardCreatures,
} from './casual-costs';
import { exchangesSpell, exchangeWorthCasting } from './casual-exchange';
import { isLastTurnSpell, lastTurnWorthCasting } from './casual-extra-turn';
import { chooseTurnFaceUp } from './casual-face-down';
import { fightWorthCasting } from './casual-fight';
import { creaturesToHelp, isHelpfulSpell } from './casual-helpful';
import { chooseSpecialAction } from './casual-later';
import { nameSearchWorthCasting, SEARCHES_BY_NAME } from './casual-library-exile';
import { lifeForManaWorthIt } from './casual-life-for-mana';
import { hasWorthwhileMode, isModalText } from './casual-modes';
import { PAY_LIFE_ABOVE } from './casual-permanents';
import { grantsLandDrops } from './casual-play-rules';
import { isPreventionSpell, preventionKey, worthCastingPrevention } from './casual-prevention';
import { chooseUnlockDoor } from './casual-rooms';
import { chooseIgnoreSearchLock } from './casual-search-lock';
import { chooseSecretReveal } from './casual-secret-player';
import { chooseTapForMana } from './casual-tap-mana';
import { turnManaWorthCasting } from './casual-turn-mana';
import {
  asFace,
  effectiveCost,
  findObject,
  isCreature,
  isLand,
  manaValueOf,
  opposingCreatures,
  ownCreatureCount,
  ownLife,
  powerOf,
  withoutReminder,
} from './casual-view';
import { multikickerHasRoom, needsPaidX, xSpellHasRoom } from './casual-x';
import { lossValue } from './evaluate';

/**
 * What a spell's text says it targets. The targets decision comes only after the cast has started
 * and `cancel` is never used (it can loop), so `worthCasting` decides beforehand whether a hostile
 * target will exist.
 */
const TARGETS_SPELL = /target (activated or triggered ability|(\w+ )?spell)/i;
const TARGETS_CREATURE = /target creature/i;
/** "Return X target creature cards from your graveyard": as many of its own creature cards as X (D-386). */
const RETURNS_X_CREATURE_CARDS = /\bX target creature cards? from your graveyard/i;
/** "Return ... target creature cards that each have a different mana value X or less" from its own graveyard (Agadeem's Awakening). */
const RETURNS_DIFFERENT_MANA_VALUES =
  /from your graveyard to the battlefield any number of target creature cards that each have a different mana value/i;
const TARGETS_PERMANENT = /target (artifact|enchantment|planeswalker|battle|permanent)/i;

/**
 * Mass removal of creatures, read from the rules text without its reminder text: destroy, exile or return all creatures,
 * damage or -N/-N to each creature, -1/-1 counters on each creature, all creatures to the bottom of the library. Only worth
 * it when the opponent loses more than we do (`sweeperWorthCasting`). The words "each creature" alone are not a wipe: the
 * reminder text of convoke ("Each creature you tap while casting this spell"), "Draw a card for each creature you control"
 * and "Add {R} for each creature you control" were all read as one, and held back unless the opponent had more creatures.
 */
const SWEEPER =
  /\b(?:destroy|exile) all (?:nontoken )?creatures\b|\breturn all creatures\b|\bdamage to each creature\b|\b(?:all|each) creatures? gets? -|-1\/-1 counters? on each creature\b|\bput all creatures on the bottom\b/i;
/** A wipe of the opponents' creatures only ("Destroy all creatures you don't control"): the agent loses none of its own. */
const ONE_SIDED = /\bcreatures you don['’]t control\b/i;

/** Mass removal that spares the enchanted creatures (D-429, CR 303.4): "Destroy all creatures that aren't enchanted": only the creatures with no Aura attached are lost. */
const SWEEPER_SPARING_ENCHANTED = /destroy all creatures that aren['’]t enchanted/i;

const isNonPermanentSpell = (o: ObjectView): boolean =>
  o.types.includes('instant') || o.types.includes('sorcery');

/**
 * Whether a wipe of the creatures `lost` picks is worth casting: the opponents lose more creatures than the agent does (the wipe is
 * a card, so an even trade of creatures is no gain) and the creatures they lose are worth more than the agent's, each valued as the
 * board evaluator values a creature (`creatureValue`: its body, its keywords, a token at a share), a commander's times
 * what it costs to cast again (`lossValue`, CR 903.8). The count alone let the AI pilot games wipe a
 * winning board of a 7/8, a 2/5 flier and a 2/2 to kill a 3/3, a 2/4 and two 1/1s.
 */
function sweeperWorthCasting(view: GameView, lost: (o: ObjectView) => boolean): boolean {
  const side = (own: boolean): ObjectView[] =>
    view.battlefield.filter(
      (o) => isCreature(o) && (o.controller === view.viewer) === own && lost(o),
    );
  const worth = (own: boolean): number => side(own).reduce((sum, o) => sum + lossValue(o), 0);
  return side(false).length > side(true).length && worth(false) > worth(true);
}

/** "Each opponent sacrifices an artifact or enchantment of their choice." as the whole text of a spell (Tribute to the Wild). */
const EDICT = /^each opponent sacrifices an? ([a-z ]+?)(?: of their choice)?\.$/i;
const EDICT_TYPES: readonly string[] = [
  'artifact',
  'enchantment',
  'creature',
  'planeswalker',
  'land',
];

/**
 * Whether casting `spell` now is sensible. Permanents (creatures, artifacts, ...) are always cast.
 * An instant or sorcery that needs a hostile target is cast only when one will exist:
 * - text naming a target spell (a counterspell): only when the top object of the stack is the
 *   opponent's, so it cannot be aimed at our own spell;
 * - text naming a target creature (removal, bounce): only when the opponent controls a creature;
 *   other permanent types: when the opponent controls any permanent;
 * - a pump or keyword gain on a target creature (`casual-helpful.ts`): only when we control one;
 * - a fight or a bite (`casual-fight.ts`): only when some pair of creatures gains us something.
 * Spells without such a target (burn that may go face, draw, life gain, discard) are cast freely.
 * A board wipe is cast only when the opponents lose more creatures than we do, and creatures worth more (`sweeperWorthCasting`).
 * A damage prevention spell (a Fog) is cast only to survive combat damage (`casual-prevention.ts`).
 * "Each opponent sacrifices an artifact or enchantment" is cast only when an opponent has one.
 */
export function worthCasting(view: GameView, spell: ObjectView): boolean {
  // An Aura needs a host on the right side: the cast cannot be cancelled once it has started.
  // D-408: one that has flash only if it targets a commander is held up for a response that saves the agent's commander (outside its sorcery timing).
  if (isAura(spell)) {
    return (
      auraHasHost(view, spell) && (!flashesForCommander(spell) || commanderAuraWorthCasting(view))
    );
  }
  if (!isNonPermanentSpell(spell)) return championWorthCasting(view, spell);
  if (isPreventionSpell(spell)) return worthCastingPrevention(view, spell);
  // Final Fortune: an extra turn that ends in losing the game is cast only when it wins.
  if (isLastTurnSpell(spell)) return lastTurnWorthCasting(view);
  // High Tide: only when the extra mana pays for something the agent wants (`casual-turn-mana.ts`).
  const tide = turnManaWorthCasting(view, spell, (other) => worthCasting(view, other));
  if (tide !== null) return tide;
  // Demonic Consultation: exiles cards of its own library, and all of it when the name is missed (casual-library-exile.ts).
  if (SEARCHES_BY_NAME.test(spell.oracleText)) return nameSearchWorthCasting(view);
  // A modal spell (D-114): worth casting when some mode is worth choosing now; the other modes' targets
  // do not matter (the engine offers it only when a legal set of modes exists).
  if (isModalText(spell.oracleText)) return hasWorthwhileMode(view, spell.oracleText);
  // D-386: "Return X target creature cards from your graveyard to your hand" has no hostile target: it is worth casting when a creature card of its own graveyard can be returned
  // (what it discards is judged with the additional cost, `additionalCostsWorthPaying`).
  if (
    RETURNS_X_CREATURE_CARDS.test(spell.oracleText) ||
    RETURNS_DIFFERENT_MANA_VALUES.test(spell.oracleText)
  )
    return ownGraveyardCreatures(view).length > 0;
  // D-429: the creatures that are lost are those with no Aura attached to them, on both sides.
  if (SWEEPER_SPARING_ENCHANTED.test(spell.oracleText)) {
    return sweeperWorthCasting(view, (o) => !isEnchanted(view, o));
  }
  const rules = withoutReminder(spell.oracleText);
  if (SWEEPER.test(rules)) {
    return ONE_SIDED.test(rules)
      ? opposingCreatures(view).length > 0
      : sweeperWorthCasting(view, () => true);
  }
  // An edict with nothing to take: no opponent has a permanent of the types it names.
  const edict = EDICT.exec(rules.trim());
  if (edict !== null) {
    const types = (edict[1] ?? '').toLowerCase().split(/ or /);
    if (types.every((t) => EDICT_TYPES.includes(t)))
      return view.battlefield.some(
        (o) => o.controller !== view.viewer && types.some((t) => o.types.includes(t as never)),
      );
  }
  // D-129: a spell that copies a spell helps only when the spell on top is one of ours.
  if (copiesTargetSpell(spell.oracleText)) return copyWorthCasting(view);
  // CR 701.12a-b (Sudden Substitution): "exchange control of target noncreature spell and target creature" gives a creature for the opponent's spell on top: not a counterspell.
  if (exchangesSpell(spell.oracleText)) return exchangeWorthCasting(view);
  if (TARGETS_SPELL.test(withoutReminder(spell.oracleText))) {
    const top = view.stack[view.stack.length - 1];
    return top !== undefined && top.controller !== view.viewer;
  }
  // A pump or a keyword gain needs a creature of our own to help, not one of the opponent's.
  if (isHelpfulSpell(spell) && TARGETS_CREATURE.test(spell.oracleText)) {
    return ownCreatureCount(view) >= creaturesToHelp(spell.oracleText);
  }
  // A protection spell for "target permanent you control" needs a permanent of ours, not one of the opponent's.
  if (isHelpfulSpell(spell) && TARGETS_PERMANENT.test(spell.oracleText)) {
    return view.battlefield.some((o) => o.controller === view.viewer);
  }
  // Issue 1068: a fight or a bite waits for a pair that gains something.
  const fight = fightWorthCasting(view, spell);
  if (fight !== null) return fight;
  if (TARGETS_CREATURE.test(spell.oracleText)) return opposingCreatures(view).length > 0;
  if (TARGETS_PERMANENT.test(spell.oracleText)) {
    return view.battlefield.some((o) => o.controller !== view.viewer);
  }
  return true;
}

/** `worthCasting`, and at most one prevention spell per turn (a second adds nothing). */
function allowed(view: GameView, spell: ObjectView, activations: ReadonlySet<string>): boolean {
  if (isPreventionSpell(spell) && activations.has(preventionKey(view))) return false;
  return (
    additionalCostsWorthPaying(view, spell) &&
    worthCasting(view, spell) &&
    lifeForManaWorthIt(view, spell)
  );
}

/** One way to play a card: the card as the face an option names, and the option's `face`. */
export interface Play {
  readonly obj: ObjectView;
  /** Present exactly when the engine's option carries a face (a card with several to choose from). */
  readonly face: number | undefined;
  /** True for the cast without paying the mana cost (`alternative: 'free'`). */
  readonly free?: true;
  /**
   * True for the cast that pays life equal to the mana value rather than the mana cost (`alternative: 'lifeForMana'`, Marshland Bloodcaster's permission). Always with `free` (no
   * mana is spent), and used only for a card with no ordinary cast, while the life left stays above `PAY_LIFE_ABOVE`.
   */
  readonly lifeForMana?: true;
  /** True for the cast that pays the mana a permanent names rather than the mana cost (`alternative: 'manaGrant'`, Fist of Suns). */
  readonly manaGrant?: true;
  /** True for the cast of an airbent card from exile for {2} (`alternative: 'airbend'`, CR 701.65a): the only way it is cast. */
  readonly airbend?: true;
  /** CR 702.102a (Fuse): the play that casts both halves of a split card as one spell (the engine's option has `fused` and no face). */
  readonly fused?: true;
  /** The named alternative cost the play pays (Overload, Evoke, Dash, Spectacle: `casual-alt-costs.ts`, D-121, D-124). */
  readonly alt?: NamedAlternativeKind;
  /** The permanent type of a card cast from the graveyard by `playFromGraveyardEachType` that has more than one: the engine lists one option for each, the first one is played. */
  readonly permanentType?: Extract<
    PriorityDecision['options'][number],
    { kind: 'castSpell' }
  >['permanentType'];
}

export const withFace = (face: number | undefined) => (face === undefined ? {} : { face });

/** The permanent type the engine's option of a graveyard cast carries, and whether it casts both halves (Fuse), to be given back with the action. */
export const withType = (p: Pick<Play, 'permanentType' | 'fused'>) => ({
  ...(p.permanentType === undefined ? {} : { permanentType: p.permanentType }),
  ...(p.fused === true ? { fused: true as const } : {}),
});

/** Whether a land option is the back-face land of a modal double-faced card that is also a spell. */
const isSpellLand = (p: Play): boolean =>
  p.obj.layout === 'modal_dfc' && p.obj.faces?.some((f) => !f.types.includes('land')) === true;

const RETURNS_A_LAND = /return a land you control to its owner's hand/i;

/**
 * Whether playing this land only bounces it again: a bounce land ("When this enters, return a land
 * you control to its owner's hand", Rakdos Carnarium) with no other land on the battlefield must
 * return itself, so the land drop is spent for nothing (the trigger is mandatory and the land is
 * the only legal choice).
 */
export function bouncesItself(view: GameView, o: ObjectView): boolean {
  if (!RETURNS_A_LAND.test(o.oracleText)) return false;
  return !view.battlefield.some((p) => p.controller === view.viewer && isLand(p));
}

/** Land to play: one that enters untapped if possible (a tapped land wastes this turn's mana). */
export function chooseLand(lands: readonly Play[], draw: (n: number) => number): Play | undefined {
  const untapped = lands.filter((l) => !/enters (the battlefield )?tapped/i.test(l.obj.oracleText));
  const pool = untapped.length > 0 ? untapped : lands;
  if (pool.length === 0) return undefined;
  return pool[draw(pool.length)];
}

/**
 * The lands the agent would play: every land card, and a modal double-faced card's land face too,
 * but only while the agent has fewer than four lands: after that the card is worth more as the
 * spell on its other face, which the spell step may cast. A plain land is always preferred to one.
 */
export function landPlays(view: GameView, d: PriorityDecision): Play[] {
  const plays = d.options.flatMap((o) => {
    const base = o.kind === 'playLand' ? findObject(view, o.object) : undefined;
    return base === undefined
      ? []
      : [
          {
            obj: asFace(base, o.kind === 'playLand' ? o.face : undefined),
            face: o.kind === 'playLand' ? o.face : undefined,
          },
        ];
  });
  const useful = plays.filter((p) => !bouncesItself(view, p.obj));
  const plain = useful.filter((p) => !isSpellLand(p));
  if (plain.length > 0) return plain;
  const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
  return lands < 4 ? useful : [];
}

/** CR 715.3: the text of an Adventure names a target (the spell needs one to be worth casting). */
const namesTarget = (o: ObjectView): boolean => /\btarget\b/i.test(o.oracleText);

/**
 * The face to cast of one card, from the faces the engine offers that are worth casting (listed in
 * face order). An Adventure card casts its Adventure first when that names a target (`worthCasting`
 * has checked one exists), else the creature; a split or modal double-faced card casts the first
 * face it can afford and judges worthwhile (the spell step picks among cards by mana value).
 */
function pickFace(faces: readonly Play[]): Play | undefined {
  const [first] = faces;
  if (first === undefined || faces.length === 1) return first;
  // CR 702.102a: both halves of a split card with Fuse, when that is worth casting and can be paid, is the better cast.
  const both = faces.find((p) => p.fused === true);
  if (both !== undefined) return both;
  if (first.obj.layout === 'adventure') {
    const adventure = faces.find((p) => p.face === 1);
    if (adventure !== undefined && namesTarget(adventure.obj)) return adventure;
    return faces.find((p) => p.face === 0) ?? first;
  }
  return first;
}

/** CR 702.152a: a `castSpell` option that blitzes a card from the graveyard ("You may cast this card from your graveyard using its blitz ability"). */
export function isGraveyardBlitz(view: GameView, o: PriorityDecision['options'][number]): boolean {
  return (
    o.kind === 'castSpell' &&
    o.alternative === 'blitz' &&
    findObject(view, o.object)?.zone === 'graveyard'
  );
}

/**
 * The casts from hand, command zone or exile (an Adventure) worth making: one play per card. A card
 * with a free option (`alternative: 'free'`, D-095) is cast that way: the same additional costs, no
 * mana; a card that can only be cast free (no mana for the ordinary cast) is still a play.
 */
export function spellPlays(
  view: GameView,
  d: PriorityDecision,
  activations: ReadonlySet<string>,
): Play[] {
  const byCard = new Map<string, Play[]>();
  for (const o of d.options) {
    // A card in the graveyard (flashback, escape, blitz) is a play of its own, considered after the hand (below).
    if (
      o.kind !== 'castSpell' ||
      isGraveyardBlitz(view, o) ||
      o.alternative === 'flashback' ||
      o.alternative === 'escape' ||
      o.alternative === 'retrace' ||
      o.alternative === 'jumpStart' ||
      o.alternative === 'harmonize' ||
      o.alternative === 'disturb' ||
      // Issue 105: casting for energy (`grantEnergyAlternative`) is not a play the AI weighs; it casts the card the ordinary way.
      o.alternative === 'energyGrant'
    )
      continue;
    const base = findObject(view, o.object);
    if (base === undefined) continue;
    const life = o.alternative === 'lifeForMana';
    const free = o.alternative === 'free' || life;
    const granted = o.alternative === 'manaGrant';
    // CR 701.65a: an airbent card is cast for {2} or not at all, so it is weighed as an ordinary cast.
    const airbend = o.alternative === 'airbend';
    const alt =
      o.alternative === undefined || free || granted || o.alternative === 'airbend'
        ? undefined
        : o.alternative;
    const play: Play = {
      obj: asFace(base, o.face),
      face: o.face,
      ...(free ? { free: true } : {}),
      ...(life ? { lifeForMana: true as const } : {}),
      ...(granted ? { manaGrant: true as const } : {}),
      ...(airbend ? { airbend: true as const } : {}),
      ...(alt === undefined ? {} : { alt }),
      ...(o.permanentType === undefined ? {} : { permanentType: o.permanentType }),
      ...(o.fused === true ? { fused: true as const } : {}),
    };
    if (!allowed(view, play.obj, activations)) continue;
    // CR 118.9: paying life rather than mana is a last resort of the agent: never when it would leave it in danger (as for a shock land), and no spell with an {X} (it asks the
    // question of X as for any cast: the mana is the limit it reasons about).
    if (life && (needsPaidX(play.obj) || ownLife(view) - manaValueOf(play.obj) <= PAY_LIFE_ABOVE)) {
      continue;
    }
    // D-103: X is 0 for a spell cast without paying its mana cost or for an alternative cost (CR 107.3b), which makes an
    // instant or sorcery with an {X} worth nothing; and a paid one is cast only with some X to spend. D-237: the same
    // for a creature that enters with X +1/+1 counters and dies on arrival at X = 0 (issue 131).
    if (needsPaidX(play.obj)) {
      if (free || airbend || granted || alt !== undefined || !xSpellHasRoom(view, play.obj))
        continue;
    }
    // D-110: a Multikicker spell is cast only with mana to kick it at least once.
    if (
      isNonPermanentSpell(play.obj) &&
      !free &&
      alt === undefined &&
      !multikickerHasRoom(view, play.obj, effectiveCost(play.obj))
    ) {
      continue;
    }
    byCard.set(base.id, [...(byCard.get(base.id) ?? []), play]);
  }
  return [...byCard.values()].flatMap((plays) => {
    // One play per face: the free option replaces the ordinary one of the same face, and a named alternative
    // cost (D-121) replaces it when `chooseNamedAlternative` wants it.
    const perFace = new Map<number | undefined, Play>();
    const named = new Map<number | undefined, Map<NamedAlternativeKind, Play>>();
    const paidWithLife = new Map<number | undefined, Play>();
    const paidWithGrant = new Map<number | undefined, Play>();
    for (const p of plays) {
      if (p.lifeForMana === true) {
        paidWithLife.set(p.face, p);
        continue;
      }
      if (p.manaGrant === true) {
        paidWithGrant.set(p.face, p);
        continue;
      }
      if (p.alt !== undefined) {
        const forFace = named.get(p.face) ?? new Map<NamedAlternativeKind, Play>();
        forFace.set(p.alt, p);
        named.set(p.face, forFace);
        continue;
      }
      const have = perFace.get(p.face);
      if (have === undefined || p.free === true) perFace.set(p.face, p);
    }
    for (const [face, offered] of named) {
      const ordinary = perFace.get(face);
      const first = offered.values().next().value as Play | undefined;
      if (first === undefined) continue;
      const kind = chooseNamedAlternative(
        view,
        first.obj,
        new Set(offered.keys()),
        ordinary !== undefined,
      );
      const chosen = kind === undefined ? undefined : offered.get(kind);
      if (chosen !== undefined) perFace.set(face, chosen);
    }
    // A granted mana cost is paid only for a face the mana cost cannot pay.
    for (const [face, p] of paidWithGrant) if (!perFace.has(face)) perFace.set(face, p);
    // Life is paid only for a face the mana cannot cast.
    for (const [face, p] of paidWithLife) if (!perFace.has(face)) perFace.set(face, p);
    return pickFace([...perFace.values()]) ?? [];
  });
}

/** The mana a granted alternative cost spends (Fist of Suns names five). */
const GRANTED_MANA_SPEND = 5;

/** The cost a play spends: nothing for a free cast, the alternative cost it pays, else what the view says it costs now. */
export const spendOf = (p: Play): number =>
  p.free === true
    ? 0
    : p.airbend === true
      ? 2
      : p.manaGrant === true
        ? GRANTED_MANA_SPEND
        : p.alt === undefined
          ? effectiveCost(p.obj)
          : alternativeSpend(p.obj, p.alt);

export function choosePriorityAction(
  view: GameView,
  d: PriorityDecision,
  draw: (n: number) => number,
  activations: Set<string> = new Set(),
): Action {
  // 0. A creature of ours about to die that can regenerate does so first, with the mana that is there.
  const saving = chooseRegenerateActivation(view, d, activations);
  if (saving !== null) return saving;

  // 0b. The player a permanent of ours chose secretly has a creature attacking us: reveal it and exile that creature (`casual-secret-player.ts`).
  const secret = chooseSecretReveal(view, d);
  if (secret !== null) return secret;

  // 0c. Our own search is waiting and "players can't search libraries" is in play: pay to ignore it (`casual-search-lock.ts`).
  const unlockSearch = chooseIgnoreSearchLock(view, d);
  if (unlockSearch !== null) return unlockSearch;

  // 1. A land, if one is playable.
  const land = chooseLand(landPlays(view, d), draw);
  if (land !== undefined) return { kind: 'playLand', object: land.obj.id, ...withFace(land.face) };

  // 2. The most expensive worthwhile spell from hand, command zone or exile (ties by PRNG). A cast
  // with an alternative cost (flashback) is a different play and is considered below. A card with
  // several faces is one play: see `pickFace`.
  const spells = spellPlays(view, d, activations);
  if (spells.length > 0) {
    // A permanent that makes the hand cheaper goes first; then the most valuable spell (printed mana
    // value), and among equals the one that costs least now, so reductions are counted.
    const reducers = spells.filter(
      (s) => discountsHand(view, s.obj) || grantsLandDrops(view, s.obj),
    );
    const earlier = reducers.length > 0 ? reducers : spells;
    // D-129 (CR 702.40a): a Storm spell is cast late in the turn, after every other spell worth casting: it copies
    // itself once for each spell cast before it.
    const others = earlier.filter((s) => !hasStorm(s.obj));
    const pool = others.length > 0 ? others : earlier;
    const best = Math.max(...pool.map((s) => manaValueOf(s.obj)));
    const valued = pool.filter((s) => manaValueOf(s.obj) === best);
    const cheapest = Math.min(...valued.map(spendOf));
    const top = valued.filter((s) => spendOf(s) === cheapest);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined) {
      if (isPreventionSpell(chosen.obj)) activations.add(preventionKey(view));
      return {
        kind: 'castSpell',
        object: chosen.obj.id,
        ...(chosen.free === true ? { alternative: 'free' as const } : {}),
        ...(chosen.alt === undefined ? {} : { alternative: chosen.alt }),
        ...(chosen.lifeForMana === true ? { alternative: 'lifeForMana' as const } : {}),
        ...(chosen.manaGrant === true ? { alternative: 'manaGrant' as const } : {}),
        ...(chosen.airbend === true ? { alternative: 'airbend' as const } : {}),
        ...withFace(chosen.face),
        ...withType(chosen),
      };
    }
  }

  // 2b. Flashback (CR 702.34a): only once no worthwhile spell is left to cast from the hand, so a
  // card in the graveyard never takes the mana a better hand cast needs. The most expensive
  // worthwhile one by printed mana value (the flashback cost itself is not shown on a view); ties
  // by PRNG. The engine lists the option only when the cost can be paid.
  const flashbacks = d.options.flatMap((o) => {
    const obj =
      o.kind === 'castSpell' && o.alternative === 'flashback'
        ? findObject(view, o.object)
        : undefined;
    return obj !== undefined && allowed(view, obj, activations) && flashbackWorthPaying(view, obj)
      ? [obj]
      : [];
  });
  if (flashbacks.length > 0) {
    const best = Math.max(...flashbacks.map(manaValueOf));
    const top = flashbacks.filter((s) => manaValueOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined) {
      if (isPreventionSpell(chosen)) activations.add(preventionKey(view));
      return { kind: 'castSpell', object: chosen.id, alternative: 'flashback' };
    }
  }

  // 2b'. Retrace (CR 702.81a, D-667): a card in the graveyard cast by discarding a land card, only while the hand has a land card the agent cannot play this turn
  // (it has played its land, or it holds two or more); the most valuable card by mana value, ties by PRNG. Which land goes is answered as any discard cost is.
  const mine = view.seats.find((x) => x.id === view.viewer);
  const landsInHand = (mine?.hand ?? []).filter((o) => isLand(o)).length;
  const spareLand = landsInHand >= 2 || (landsInHand === 1 && (mine?.landsPlayedThisTurn ?? 0) > 0);
  const retraces = spareLand
    ? d.options.flatMap((o) => {
        const obj =
          o.kind === 'castSpell' && o.alternative === 'retrace'
            ? findObject(view, o.object)
            : undefined;
        return obj !== undefined && allowed(view, obj, activations) ? [obj] : [];
      })
    : [];
  if (retraces.length > 0) {
    const best = Math.max(...retraces.map(manaValueOf));
    const top = retraces.filter((s) => manaValueOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined)
      return { kind: 'castSpell', object: chosen.id, alternative: 'retrace' };
  }

  // 2c. Escape (CR 702.138a, D-124): like flashback, only once no worthwhile spell is left to cast from the hand.
  // The most valuable worthwhile card by printed mana value; ties by PRNG. The engine lists the option only when
  // the escape cost and the other cards to exile are there; which cards go is answered by `chooseEscapeExile`.
  const escapes = d.options.flatMap((o) => {
    const obj =
      o.kind === 'castSpell' && o.alternative === 'escape' ? findObject(view, o.object) : undefined;
    return obj !== undefined && allowed(view, obj, activations) ? [obj] : [];
  });
  if (escapes.length > 0) {
    const best = Math.max(...escapes.map(manaValueOf));
    const top = escapes.filter((s) => manaValueOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined)
      return { kind: 'castSpell', object: chosen.id, alternative: 'escape' };
  }

  // 2c'. Harmonize (CR 702.180a): the same, a card of the graveyard once no worthwhile spell is left to cast from the hand. The engine lists the
  // option only when the cost can be paid, with a creature tapped if that is what it takes; the tap is answered by `choosePermanentToTap`.
  const harmonized = d.options.flatMap((o) => {
    const obj =
      o.kind === 'castSpell' && o.alternative === 'harmonize'
        ? findObject(view, o.object)
        : undefined;
    return obj !== undefined && allowed(view, obj, activations) ? [obj] : [];
  });
  if (harmonized.length > 0) {
    const best = Math.max(...harmonized.map(manaValueOf));
    const top = harmonized.filter((s) => manaValueOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined) {
      if (isPreventionSpell(chosen)) activations.add(preventionKey(view));
      return { kind: 'castSpell', object: chosen.id, alternative: 'harmonize' };
    }
  }

  // 2c'. Disturb (CR 702.146a): the same, a transforming card of the graveyard cast transformed (the option names the back face, `face` 1) once no worthwhile spell is left
  // to cast from the hand; the one with the greatest mana value, ties by PRNG.
  const disturbed = d.options.flatMap((o) => {
    const obj =
      o.kind === 'castSpell' && o.alternative === 'disturb'
        ? findObject(view, o.object)
        : undefined;
    return obj !== undefined && allowed(view, obj, activations) ? [obj] : [];
  });
  if (disturbed.length > 0) {
    const best = Math.max(...disturbed.map(manaValueOf));
    const top = disturbed.filter((s) => manaValueOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined) {
      return { kind: 'castSpell', object: chosen.id, face: 1, alternative: 'disturb' };
    }
  }

  // 2c''. Blitz from the graveyard (CR 702.152a): once no worthwhile spell is left to cast from the hand, a creature that can attack at once (`wantsBlitz`) is cast for its
  // blitz cost; the strongest by power, ties by PRNG. The discard it costs is answered as any discard cost is.
  const blitzed = d.options.flatMap((o) => {
    const obj =
      isGraveyardBlitz(view, o) && o.kind === 'castSpell' ? findObject(view, o.object) : undefined;
    return obj !== undefined && allowed(view, obj, activations) && wantsBlitz(view, obj)
      ? [obj]
      : [];
  });
  if (blitzed.length > 0) {
    const best = Math.max(...blitzed.map(powerOf));
    const top = blitzed.filter((s) => powerOf(s) === best);
    const chosen = top[draw(top.length)];
    if (chosen !== undefined) return { kind: 'castSpell', object: chosen.id, alternative: 'blitz' };
  }

  // 2c'''. "Tap X untapped tokens you control: Add X mana in any combination of colors" (Hazel of the Rootbloom, `casual-tap-mana.ts`): the engine's payment never taps it, so the agent
  // activates it for the mana a spell it wants is missing, once nothing else in the hand can be cast.
  const tapMana = chooseTapForMana(view, d, (s) => allowed(view, s, activations));
  if (tapMana !== null) return tapMana;

  // 2d. The special actions of Suspend and Foretell (D-128, `casual-later.ts`): once nothing worth casting is left.
  const special = chooseSpecialAction(view, d, worthCasting);
  if (special !== null) return special;

  // 2e. A face-down permanent of ours that is worth turning face up (D-313, `casual-face-down.ts`): with the mana left after the spells.
  const faceUp = chooseTurnFaceUp(view, d);
  if (faceUp !== null) return faceUp;

  // 2f. A locked half of a Room of ours (CR 709.5e, `casual-rooms.ts`): unlocked with the mana left after the spells.
  const unlock = chooseUnlockDoor(view, d);
  if (unlock !== null) return unlock;

  // 2g. The companion (CR 702.139a, `casual-companion.ts`): the {3} comes out of mana nothing else used this turn.
  const companion = chooseBringCompanion(view, d);
  if (companion !== null) return companion;

  // 3. A land to cycle, or a pump that changes the combat (see casual-activations.ts).
  const activation = chooseActivation(view, d, activations);
  if (activation !== null) return activation;

  // 4. Pass. Never concede; no other mana ability is activated by hand.
  return { kind: 'pass' };
}
