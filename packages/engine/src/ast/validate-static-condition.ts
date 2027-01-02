/**
 * Validation of the "as long as" condition of a static ability (D-133, CR 611.3a). `derive` reads it while it is working out
 * the characteristics of permanents, so it may read only what no layer 7 effect changes (CR 613.8), and only the static
 * abilities that act in a layer or are read where a rule acts (`modifyPt`, `grantKeyword`, `grantAbility`, `restriction`)
 * go through `derive` at all: any other static ability would silently ignore a condition, so it is refused.
 */
import type { Condition, ObjectFilter, StaticEffect } from './types';
import { type AstIssue, issue, kindOf } from './validate-base';
import {
  checkCondition,
  checkFilter,
  filterSome,
  readsCombatOrSource,
  readsKeywords,
} from './validate-parts';

/** The static effects that take a condition. */
const CONDITIONAL_STATICS: readonly StaticEffect['kind'][] = [
  'modifyPt',
  'grantKeyword',
  'loseKeyword',
  'grantAbility',
  'restriction',
  // CR 509.1c (Ace's Baseball Bat): the requirement a restriction is, with the creatures that obey it.
  'mustBeBlockedBy',
  // CR 615.1, 700.8c (Multiclass Baldric): "As long as you have a full party, prevent all damage that would be dealt to equipped creature": read where the damage is dealt (`rules/prevention.ts`).
  'preventDamageToThis',
  // D-133: read where the attackers are declared, with `evaluateCondition` (`rules/attack-tax.ts`).
  'attackTax',
  // CR 508.1a (Queen Mother Ramonda): "As long as you're the monarch, creatures with power 2 or less can't attack you": read where the attackers are declared (`rules/attack-bans.ts`), after the layers.
  'cantAttackYou',
  // D-133: read as the spell is cast, with `evaluateCondition` (`rules/legality.ts`).
  'castFromGraveyard',
  // D-149: "You can't cast ~ during your first, second, or third turns of the game": read as the spell is cast (`rules/cast-restrictions.ts`).
  'cantCastThis',
  // D-179: "As long as this Equipment is attached to a creature, your opponents can't cast spells during your turn": read as a spell is cast.
  'opponentsCantCastOnYourTurn',
  // CR 120.3a, 611.3a (Archon of Coronation): "As long as you're the monarch, damage doesn't cause you to lose life": read as damage is dealt (`rules/player-protection.ts`), with `staticConditionHolds`.
  'damageNoLifeLoss',
  // D-151 (Celebration): "As long as two or more nonland permanents entered ... this turn, ~ is a Dragon with base power and toughness 4/4": the
  // layer 4 and 7b effects of the permanent, with a condition that reads no characteristic (`PLAIN_CONDITIONS`).
  'setTypes',
  'setColors',
  'setPt',
  // D-229: "As long as there are fewer than eight cards in your graveyard, ~ isn't a creature": layer 4, a plain condition.
  'loseTypes',
  // Bello, Bard of the Brambles: "During your turn, each ... is a 4/4 Elemental creature ...": layers 4, 6 and 7b of one effect, a plain condition.
  'animate',
  // The Reality Chip: "As long as ~ is attached to a creature, you may play lands and cast spells from the top of your library": read where the card on top is played or cast (`rules/library-play.ts`, `rules/legality.ts`).
  'playLandsFromTopOfLibrary',
  'castFromTopOfLibrary',
  // The same card's "you may look at the top card of your library any time": read where the top card is shown (`topCardVisibleTo`, `rules/statics.ts`), as the play permission is.
  'lookAtTopOfLibrary',
];

/** The conditions a static ability that works in layer 4 or 5 may have: they read no characteristics, so they cannot depend on the layers (CR 613.8). */
const PLAIN_CONDITIONS: readonly Condition['kind'][] = [
  'lifeTotal',
  'lifeBelowHalfStarting',
  'opponentPoisonAtLeast',
  'opponentCardsInHand', // CR 402.1: the number of cards in a hand, which no layer changes
  'ownTurnNumber',
  'enteredThisTurn',
  'thisEnteredThisTurn', // D-423: the turn log
  'counterPutOnThisThisTurn', // CR 122.6: the turn log
  'thisMonstrous', // CR 701.37b: the designation, which no layer changes
  'thisHarnessed', // CR 701.64b: the designation, which no layer changes
  'thisRenowned', // CR 702.112b: the designation, which no layer changes
  'thisSaddled', // CR 702.171b: the designation, which no layer changes
  'playerDealtDamage',
  'lifeGainedThisTurn',
  'lifeGainedAndLostThisTurn',
  'youLostLifeThisTurn',
  'castFromGraveyardThisTurn',
  'cardsInGraveyard',
  'cardsInLibrary',
  'controlCommander',
  'yourTurn',
  'maxSpeed', // CR 702.179e: the speed of the controller, which no layer changes
  'and',
  'or',
  'not',
];

/** The conditions a permission to cast (`castAsThoughFlash`, `castFromTopOfLibrary`) reads as the spell is cast, with the power of permanents among them (CR 208.1). */
const PERMISSION_CONDITIONS: readonly Condition['kind'][] = ['thisPowerParity'];

/** The conditions a permanent's permission to cast as though it had flash reads as the spell is cast (CR 601.3b): those above, the state of the permanent itself and the spells cast this turn. */
const FLASH_CONDITIONS: readonly Condition['kind'][] = [
  ...PERMISSION_CONDITIONS,
  'thisMatches',
  'spellsCastThisTurn',
];

/** How many targets it takes to say whether a condition on what the spell targets holds: one is enough for a test, for either of two and for what else is asked with it. */
function targetTests(c: Condition): number {
  if (c?.kind === 'spellTargets') return 1;
  if (c?.kind === 'and') return c.terms.reduce((n, t) => n + targetTests(t), 0);
  if (c?.kind === 'or') return Math.max(0, ...c.terms.map(targetTests));
  return c?.kind === 'not' && targetTests(c.term) > 0 ? 2 : 0;
}

/**
 * CR 601.2c, 601.3d: each target says on its own whether a discount or a flash permission by the targets applies (`rules/target-classes.ts`): "if it doesn't target" or "if it targets a
 * Dinosaur and an Elf" is not read.
 */
function checkTargetTests(condition: Condition, path: string, out: AstIssue[]): void {
  if (targetTests(condition) > 1) {
    issue(out, path, 'a condition on the targets tests one target for one thing');
  }
}

/** Whether a filter on the permanent itself tests a counter and nothing else (`hasCounter`, with the `raw` words the grammar keeps). */
function onlyCounterTest(f: ObjectFilter | undefined): boolean {
  if (f === undefined || f.hasCounter === undefined) return false;
  return Object.keys(f).every((k) => k === 'hasCounter' || k === 'raw');
}

/** Whether a filter tests who owns the permanents and nothing else (`notOwnedByYou`, `ownedByYou`, with the `raw` words the grammar keeps). */
function onlyOwnershipTest(f: ObjectFilter | undefined): boolean {
  if (f === undefined || (f.notOwnedByYou !== true && f.ownedByYou !== true)) return false;
  return Object.keys(f).every((k) => k === 'notOwnedByYou' || k === 'ownedByYou' || k === 'raw');
}

/** Whether a filter tests card types and nothing else (`types`, with the `raw` words the grammar keeps; `controller: 'you'` is the controller of the permanent with the ability). */
function onlyCardTypesTest(f: ObjectFilter | undefined): boolean {
  if (f === undefined || f.types === undefined || f.types.length === 0) return false;
  if (f.controller !== undefined && f.controller !== 'you') return false;
  return Object.keys(f).every((k) => k === 'types' || k === 'controller' || k === 'raw');
}

/** Whether a filter asks whether the permanent is attacking and nothing else (`raw` is the words the grammar keeps). */
function onlyAttacking(f: ObjectFilter | undefined): boolean {
  return f?.attacking === true && Object.keys(f).every((k) => k === 'attacking' || k === 'raw');
}

/** Whether a filter asks for attacking creatures of the card types and subtypes it names, and for nothing else of the combat or the source (`raw` is the words the grammar keeps). */
function onlyAttackingTest(f: ObjectFilter | undefined): boolean {
  if (f === undefined || f.attacking !== true) return false;
  const { attacking: _attacking, ...rest } = f;
  void _attacking;
  return !filterSome(rest, (m) => readsCombatOrSource(m) || readsKeywords(m));
}

function plainOnly(
  c: Condition,
  path: string,
  out: AstIssue[],
  owner = 'a static ability that changes types or colors',
  /** Whether a count of permanents by card type may be read: only `derive` gives `plainConditionHolds` the layer 4 types it needs (a draw replacement does not). */
  typeCounts = true,
): void {
  // CR 613.8, 122.1 (Arixmethes, Slumbering Isle): "as long as ~ has a slumber counter on it, it's a land": a test of the counters on the permanent itself and nothing else (no type, no
  // keyword, no power: those are what the layers change), which belong to no layer, so layer 4 may read it.
  if (c?.kind === 'thisMatches' && onlyCounterTest(c.filter)) return;
  // CR 700.5, 613.8 (Mogis, God of Slaughter): the devotion of the controller reads the mana costs of the permanents they control (layers 1 and 2 only), which no layer 4 to 7 effect changes.
  if (c?.kind === 'amountIs' && typeof c.amount !== 'number' && c.amount?.kind === 'devotion')
    return;
  // CR 122.1, 613.8 (Hero of Bretagard): "as long as ~ has five or more counters on it": the counters of a kind on the permanent itself, which belong to no layer.
  if (
    c?.kind === 'amountIs' &&
    typeof c.amount !== 'number' &&
    c.amount?.kind === 'countersOn' &&
    c.amount.of?.kind === 'this' &&
    c.amount.kinds !== true
  ) {
    return;
  }
  // CR 108.3, 613.8 (Arvinox, the Mind Flail): "you control three or more permanents you don't own": a count of the permanents the controller controls that they do not own. Who owns an
  // object is no characteristic and no layer changes it, so layer 4 may read it; the filter names nothing else.
  if (c?.kind === 'controlsAtLeast' && onlyOwnershipTest(c.filter)) return;
  // CR 613.8, 613.1d (Starfield of Nyx): "you control five or more enchantments": a count of the permanents of the controller of the card types the filter names, read from the card types
  // after layer 1 and the effects of resolved spells and abilities (the first pass `groupTypeEffects` reads too), so it cannot depend on the effect it conditions.
  if (typeCounts && c?.kind === 'controlsAtLeast' && onlyCardTypesTest(c.filter)) return;
  if (!PLAIN_CONDITIONS.includes(c?.kind)) {
    issue(
      out,
      path,
      `${owner} may only have a condition that reads no characteristic (a life total, a turn, what entered or what damage was dealt this turn, the cards in a zone, a commander), not ${kindOf(c)}`,
    );
    return;
  }
  if (c.kind === 'maxSpeed' && c.player?.kind !== 'you') {
    issue(out, `${path}.player`, `${owner} may only read the speed of its controller (you)`);
  }
  if (c.kind === 'and' || c.kind === 'or') {
    for (const [i, t] of (c.terms ?? []).entries())
      plainOnly(t, `${path}.terms[${i}]`, out, owner, typeCounts);
  } else if (c.kind === 'not') {
    plainOnly(c.term, `${path}.term`, out, owner, typeCounts);
  }
}

/**
 * The `while` of a `skipDraw` replacement (D-332): read by `plainConditionHolds` as the draw would happen, for the controller of the permanent, with no
 * trigger, source or earlier instruction, so it may only be a plain condition (the same set a layer 4 static ability may read).
 */
export function checkPlainCondition(c: Condition, path: string, out: AstIssue[]): void {
  checkCondition(c, path, out);
  plainOnly(c, path, out, 'a replacement of a draw', false);
}

/** Why a filter cannot be read by `derive` without the layers it is part of (D-111, D-120, D-131, D-133). */
function filterProblem(f: ObjectFilter): string | null {
  // CR 201.2, 613.8 (Galactus): "a creature named X": the name is no characteristic a layer 3 to 7 effect changes (only a copy effect, layer 1, does), so the condition may read it.
  const besidesName = (m: ObjectFilter): boolean => {
    const { named: _named, ...rest } = m;
    void _named;
    return readsCombatOrSource(rest);
  };
  if (filterSome(f, besidesName)) return 'the combat or the power of the source';
  if (filterSome(f, readsKeywords)) return 'a keyword';
  if (filterSome(f, (m) => m.power !== undefined || m.toughness !== undefined)) {
    return 'a power or a toughness';
  }
  return null;
}

/**
 * CR 119.3 (Rakdos, Lord of Riots; Theater of Horrors): the conditions of a permission or restriction that is read where the card is cast or played (`evaluateCondition`, not
 * `derive`) may also read the life players lost this turn. Terms joined by and, or, not are walked; anything else is the ordinary static condition.
 */
function checkReadAtUse(c: Condition, path: string, out: AstIssue[]): void {
  if (c?.kind === 'aPlayerLostLifeThisTurn') return;
  if (c?.kind === 'and' || c?.kind === 'or') {
    for (const [i, t] of (c.terms ?? []).entries()) checkReadAtUse(t, `${path}.terms[${i}]`, out);
  } else if (c?.kind === 'not') {
    checkReadAtUse(c.term, `${path}.term`, out);
  } else {
    checkCondition(c, path, out);
  }
}

function walk(c: Condition, path: string, out: AstIssue[]): void {
  switch (c?.kind) {
    case 'controlsAtLeast':
    case 'thisMatches': {
      // CR 700.9 (Orochi Merge-Keeper): "~ is modified" is read before the layers are settled (`rules/modified-before-layers.ts`), so a static ability's condition may name it on the permanent itself.
      const { modified: _modified, ...withoutModified } = c.filter;
      void _modified;
      const problem = filterProblem(c.kind === 'thisMatches' ? withoutModified : c.filter);
      if (problem !== null) {
        issue(
          out,
          `${path}.filter`,
          `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
        );
      }
      return;
    }
    case 'opponentControlsAtLeast': {
      // CR 109.4, 613.8 (Black Scarab, Wu Admiral): "an opponent controls a black permanent", counted over every opponent's permanents through layers 1, 4 and 5. One permanent only: with
      // several opponents a larger count would be one opponent's, which the sum over opponents cannot tell.
      if (c.count !== 1) {
        issue(
          out,
          `${path}.count`,
          "a static ability's condition asks whether an opponent controls one permanent that matches, not a larger count",
        );
      }
      const problem = filterProblem(c.filter);
      if (problem !== null) {
        issue(
          out,
          `${path}.filter`,
          `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
        );
      }
      return;
    }
    case 'objectMatches': {
      // D-179: "as long as this Equipment is attached to a creature": the permanent this one is attached to matches the filter.
      if (c.inZone !== undefined) {
        issue(out, `${path}.inZone`, "a static ability's condition does not read inZone (D-412)");
      }
      if (kindOf(c.of) !== 'attached') {
        issue(
          out,
          `${path}.of`,
          "a static ability's condition reads the permanent it is attached to (attached), not another object",
        );
      }
      const problem = filterProblem(c.filter);
      if (problem !== null) {
        issue(
          out,
          `${path}.filter`,
          `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
        );
      }
      return;
    }
    case 'amountIs': {
      // D-423: "as long as another Aura is attached to enchanted creature": a count of objects (never a greatest, a total or a devotion: they read power or
      // another layer 7 result), read through layers 1, 4 and 5.
      const amount = c.amount;
      // CR 613.8: the counters on this permanent belong to no layer, so `countersOn` of `this` may be read.
      if (typeof amount !== 'number' && amount?.kind === 'countersOn') {
        if (amount.counter !== undefined && typeof amount.counter !== 'string') {
          issue(out, `${path}.amount.counter`, 'the kind of counter is a name');
        }
        if (amount.of?.kind !== 'this') {
          issue(
            out,
            `${path}.amount.of`,
            "a static ability's condition reads the counters on this permanent only",
          );
        }
        return;
      }
      // CR 205.2a (delirium): the card types among the cards of a graveyard or exile, which no layer changes.
      if (typeof amount !== 'number' && amount?.kind === 'cardTypesAmong') {
        if (amount.also !== undefined) {
          issue(
            out,
            `${path}.amount.also`,
            "a static ability's condition cannot add the card types of a second filter (CR 613.8)",
          );
        }
        const zone = amount.filter?.zone;
        if (zone === 'battlefield' || zone === 'stack') {
          issue(
            out,
            `${path}.amount.filter`,
            "a static ability's condition counts the card types of cards outside the battlefield and the stack",
          );
        }
        const problem = amount.filter === undefined ? null : filterProblem(amount.filter);
        if (problem !== null) {
          issue(
            out,
            `${path}.amount.filter`,
            `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
          );
        }
        return;
      }
      // CR 700.8, 613.8 (full party): the creatures in the party, read through layers 1, 4 and 5 like a count of objects.
      if (typeof amount !== 'number' && amount?.kind === 'partySize') return;
      // CR 700.5, 613.8 (Mogis, God of Slaughter): the devotion of the controller reads mana costs (layers 1 and 2 only), which no type-changing or P/T effect changes.
      if (typeof amount !== 'number' && amount?.kind === 'devotion') return;
      if (typeof amount === 'number' || amount?.kind !== 'countOf') {
        issue(
          out,
          `${path}.amount`,
          "a static ability's condition compares a count of objects (countOf) with a number or the card types among cards (cardTypesAmong), or the devotion",
        );
        return;
      }
      const problem = filterProblem(amount.filter);
      if (problem !== null) {
        issue(
          out,
          `${path}.amount.filter`,
          `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
        );
      }
      return;
    }
    case 'enteredThisTurn': // D-151: the turn log, which no layer changes
      // CR 400.7: "another Elf" leaves out the permanent the condition belongs to, which a static ability's layer 4 and 5 reading does not know.
      if (c.other === true) {
        issue(
          out,
          `${path}.other`,
          "a static ability's condition does not read 'another' permanent that entered this turn",
        );
      }
      return;
    case 'blockingOrBlockedBy': {
      // CR 506.4, 509.1g (Sting, the Glinting Dagger): the combat in progress is no characteristic, and the other creature is read through layers 1, 4 and 5 only.
      const problem = filterProblem(c.filter);
      if (problem !== null) {
        issue(
          out,
          `${path}.filter`,
          `a static ability's condition cannot read ${problem}: it would depend on the layer it applies in (CR 613.8)`,
        );
      }
      return;
    }
    case 'cardsInGraveyard': // D-229: the cards in a zone, which no layer changes
      if (c.filter !== undefined) {
        issue(
          out,
          `${path}.filter`,
          "a static ability's condition counts every card of a graveyard, not a kind of card: it would read characteristics (CR 613.8)",
        );
      }
      return;
    case 'yourTurn': // D-206: the active player, which no layer changes
    case 'sacrificedThisTurn': // CR 701.21a: the turn log, which no layer changes
    case 'thisEnteredThisTurn': // D-423: the turn log, which no layer changes
    case 'counterPutOnThisThisTurn': // CR 122.6 (Beast, Erudite Aerialist): the turn log, which no layer changes
    case 'thisMonstrous': // CR 701.37b: the designation, which no layer changes
    case 'thisHarnessed': // CR 701.64b: the designation, which no layer changes
    case 'thisRenowned': // CR 702.112b: the designation, which no layer changes
    case 'thisSaddled': // CR 702.171b: the designation, which no layer changes
    case 'controlCommander':
    case 'lifeTotal':
    case 'lifeBelowHalfStarting': // CR 119.1: the seats' life totals, which no layer changes
    case 'opponentPoisonAtLeast':
    case 'opponentCardsInHand': // CR 402.1: the number of cards in a hand, which no layer changes
    case 'ownTurnNumber': // D-149: the turns the controller has had, which no layer changes
    case 'playerDealtDamage':
    case 'lifeGainedThisTurn': // D-252: the turn log, which no layer changes
    case 'spellsCastThisTurn': // CR 601.2i (Lyse Hext): the spells cast this turn, from the turn log, which no layer changes
    case 'thisAttackedThisTurn': // CR 508.1 (Agent Frank Horrigan): the turn log, which no layer changes
    case 'thisInCombat': // CR 506.4 (Tromokratis): the combat in progress, which no layer changes
    case 'defendingPlayerControlsMostCreatures': // CR 508.5 (Hooded Horror): the combat, control (layer 2) and card types (layer 4)
    case 'defendingPlayerControlsAtLeast': // CR 508.5 (Bouncing Beebles): the combat and what the defending player controls
    case 'attackingAlone': // CR 506.5 (Security Bypass): the combat in progress, which no layer changes
    case 'attachedIsAttacking': // CR 508.1 (Ace's Baseball Bat): the same
    case 'attachedControlledByAnother': // CR 613.1b (Dog Umbra): control, settled in layer 2 before the layers a static ability with it applies in
    case 'lifeGainedAndLostThisTurn': // D-593: both turn-log reads
    case 'youLostLifeThisTurn': // CR 119.3 (Essence Channeler): the turn log, which no layer changes
    case 'castFromGraveyardThisTurn': // Issue 159: the turn log, which no layer changes
    case 'cardsInLibrary': // D-331: the cards in a zone, which no layer changes
    case 'chosenOption': // D-151: what the permanent chose as it entered
    case 'paired': // D-286: the pair, read from the object table and no characteristic (`rules/pairing.ts`)
      return;
    case 'completedDungeon': // CR 309.7: the dungeons a player completed, which no layer changes
    case 'maxSpeed': // CR 702.179e: the speed of a player, which no layer changes
    case 'playerHasRadCounters': // CR 122.1i, 728.1: the rad counters of a player, which no layer changes
    case 'playerHasDesignation':
      if (
        !['you', 'eachPlayer', 'eachOpponent', 'all', 'controllerOf', 'ownerOf'].includes(
          kindOf(c.player),
        ) &&
        // CR 508.5 (Nightkin Ambusher): "as long as defending player has a rad counter", the player the permanent attacks.
        !(c.kind === 'playerHasRadCounters' && kindOf(c.player) === 'defendingPlayer')
      ) {
        issue(
          out,
          `${path}.player`,
          'a static ability names players by you, each player or each opponent',
        );
      }
      return;
    case 'and':
    case 'or':
      for (const [i, t] of (c.terms ?? []).entries()) walk(t, `${path}.terms[${i}]`, out);
      return;
    case 'not':
      walk(c.term, `${path}.term`, out);
      return;
    default:
      issue(
        out,
        path,
        `a static ability's condition is a count of permanents, a life total, a commander, a designation or whether this permanent matches a filter, not ${kindOf(c)}`,
      );
  }
}

/**
 * The plain checks of a static ability's condition. `objectMatches` (D-179, "as long as this Equipment is attached to a creature") is read by the
 * static ability itself, not by a resolving effect, so its filter is checked here and `walk` checks what it names.
 */
function checkStaticTerm(c: Condition, path: string, out: AstIssue[]): void {
  if (c?.kind === 'objectMatches') {
    checkFilter(c.filter, `${path}.filter`, out);
    if (
      filterSome(
        c.filter,
        (f) =>
          f.zone !== undefined ||
          f.stackKind !== undefined ||
          f.controller !== undefined ||
          f.owner !== undefined,
      )
    ) {
      issue(
        out,
        `${path}.filter`,
        'objectMatches describes the object (type, subtype, color, ...): no zone, controller, owner or stackKind',
      );
    }
  } else if (c?.kind === 'and' || c?.kind === 'or') {
    for (const [i, t] of (c.terms ?? []).entries()) checkStaticTerm(t, `${path}.terms[${i}]`, out);
  } else if (c?.kind === 'not') {
    checkStaticTerm(c.term, `${path}.term`, out);
  } else {
    checkCondition(c, path, out);
  }
}

/**
 * D-520: the intervening "if" of a triggered ability of an Aura or an Equipment that reads the permanent it is attached to ("At the beginning of each upkeep, if
 * enchanted creature is untapped, tap it", CR 603.4, 303.4b, 301.5a): `objectMatches` of `attached`, as a static ability's condition reads it (`checkStaticTerm`). The
 * filter describes the object (type, subtype, color, tapped): it is read as the ability triggers and again as it resolves, with the game as it is.
 */
export function checkAttachedIf(c: Condition, path: string, out: AstIssue[]): void {
  if (c?.kind !== 'objectMatches') return;
  if (c.inZone !== undefined) {
    issue(out, `${path}.inZone`, 'an intervening if does not read inZone (D-412)');
  }
  checkStaticTerm(c, path, out);
}

/** The condition of the static ability `s`, if it has one. */
/** Archelos, Lagoon Mystic (CR 611.3a): the "as long as" of a replacement of a group that enters: the same terms as a static ability's, read as a permanent enters. */
export function checkReplacementCondition(
  condition: Condition,
  path: string,
  out: AstIssue[],
): void {
  checkStaticTerm(condition, `${path}.condition`, out);
  walk(condition, `${path}.condition`, out);
}

export function checkStaticCondition(
  s: StaticEffect,
  condition: Condition | undefined,
  path: string,
  out: AstIssue[],
): void {
  if (condition === undefined) return;
  // D-181, CR 601.2f: "This spell costs {3} less to cast if you control a creature with power 4 or greater": the spell's own reduction, read as its
  // cost is determined (`rules/cast-cost.ts`), not by `derive`, so it may read the game as an `amountIs` condition does, power included.
  if (s?.kind === 'costReduction') {
    checkTargetTests(condition, `${path}.condition`, out);
    // CR 601.2f, 604.2 (Gran-Gran): "Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard": a static ability
    // of a permanent, read as the total cost is determined (`rules/cast-cost.ts`, with `staticConditionHolds`), not by `derive`.
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // Convergence of Dominion (CR 611.3a, 601.2f): "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less to activate": read as the ability is
  // activated (`rules/activate-adjust.ts`, with `staticConditionHolds`), which no layer changes. Only the reduction of the abilities of objects `objects` names.
  if (s?.kind === 'abilityCostReduction' && s.abilities === 'ofObjects') {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // New Perspectives (CR 702.29a, 118.9): "As long as you have seven or more cards in hand, you may pay {0} rather than pay cycling costs": read as the cycling ability is activated
  // (`rules/activate-adjust.ts`, with `staticConditionHolds`), which no layer changes.
  if (s?.kind === 'cyclingCostReplacement') {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // Forge Anew (CR 611.3a): "During your turn, you may activate equip abilities any time ...": read as the ability is activated, which no layer changes.
  if (s?.kind === 'instantSpeedEquip') {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 702.187b (Mayhem): "As long as you discarded this card this turn, you may cast it from your graveyard": the card's own permission, read as the spell is cast (`rules/legality.ts`,
  // with `evaluateCondition`) from the turn log, which no layer changes.
  if (s?.kind === 'castFromGraveyard' && condition?.kind === 'thisDiscardedThisTurn') {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // Siege Behemoth (CR 506.4, 510.1c): "as long as ~ is attacking", a rule read as combat damage is assigned, after the layers: the condition tests only whether the permanent is
  // attacking. Any other static ability may not read the combat (CR 613.8).
  if (
    s?.kind === 'restriction' &&
    s.restriction === 'mayAssignDamageAsUnblocked' &&
    condition?.kind === 'thisMatches' &&
    onlyAttacking(condition.filter)
  ) {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // D-408, CR 601.3b, 601.3d: "You may cast this spell as though it had flash if it targets a commander": the spell's own permission, read as the spell is cast
  // (`rules/flash-targets.ts`), not by `derive`. A permanent's own `castAsThoughFlash` takes no condition.
  if (s?.kind === 'castAsThoughFlash') {
    // Kianne, Corrupted Memory (CR 601.3b): "As long as ~'s power is even, you may cast noncreature spells as though they had flash": a permanent's permission read as the spell is cast
    // (`rules/legality.ts`, with `evaluateCondition`), so it may read the power of the permanent, as `thisPowerParity` does, or the permanents its controller has.
    if (kindOf(s.spells) !== 'this') {
      // CR 513.1, 601.3b: "During each opponent's end step, you may cast spells as though they had flash": read where the permission is used.
      if (kindOf(condition) === 'opponentsEndStep') return;
      // Quicksilver, Speedster ("As long as ~ is tapped"; `thisMatches`) and Captain Mar-Vell ("As long as an opponent has cast a spell this turn"; `spellsCastThisTurn`): read as
      // the spell is cast, with `evaluateCondition` (`rules/own-flash.ts`), so the state of the permanent and the turn log may be read.
      if (!FLASH_CONDITIONS.includes(condition?.kind)) {
        issue(
          out,
          `${path}.condition`,
          `a permanent's permission to cast as though it had flash takes only a condition on the power of the permanent, on whether it is tapped, on the permanents its controller controls or on the spells cast this turn, or the condition opponentsEndStep, not ${kindOf(condition)}`,
        );
        return;
      }
    }
    checkTargetTests(condition, `${path}.condition`, out);
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // Augur of Autumn (Coven): "As long as you control three or more creatures with different powers, you may cast creature spells from the top of your library": read as the spell is cast, with
  // `evaluateCondition` (`rules/legality.ts`), so it may read the powers of the permanents.
  if (s?.kind === 'castFromTopOfLibrary' && PERMISSION_CONDITIONS.includes(condition?.kind)) {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 305.1, 401.5, 604.1: "As long as an opponent controls more lands than you, you may play lands from the top of your library": the permission is read as a land is
  // played (`rules/library-play.ts`), with `evaluateCondition`, not by `derive`, so the condition may read the game as an `amountIs` condition does.
  if (
    s?.kind === 'playLandsFromTopOfLibrary' &&
    condition.kind === 'amountIs' &&
    typeof condition.amount !== 'number' &&
    condition.amount?.kind === 'opponentsWithMore'
  ) {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 601.3, 401.5, 604.1 (Augur of Autumn): "As long as you control three or more creatures with different powers, you may cast creature spells from the top of your
  // library": the permission is read as the spell is cast (`rules/legality.ts`), with `evaluateCondition`, not by `derive`, so the condition may read the powers.
  if (
    s?.kind === 'castFromTopOfLibrary' &&
    condition.kind === 'amountIs' &&
    typeof condition.amount !== 'number' &&
    condition.amount?.kind === 'differentPowersAmong'
  ) {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 607.2a, 601.2a (Evendo Brushrazer): "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with this creature": the permission is read as
  // the card is played (`rules/legality.ts`), with `evaluateCondition`, not by `derive`.
  if (s?.kind === 'playFromLinkedExile') {
    checkReadAtUse(condition, `${path}.condition`, out);
    return;
  }
  // CR 611.3a, 601.2a (Tinybones, Bauble Burglar): "During your turn, you may play cards you don't own with stash counters on them from exile": read as the card is played
  // (`rules/exiled-by.ts`), with `evaluateCondition`, not by `derive`.
  if (s?.kind === 'playFromExiledByYou') {
    checkReadAtUse(condition, `${path}.condition`, out);
    return;
  }
  // CR 101.2, 601.2 (Rakdos, Lord of Riots): "You can't cast ~ unless an opponent lost life this turn", read as the spell is cast (`rules/cast-restrictions.ts`).
  if (s?.kind === 'cantCastThis') {
    checkReadAtUse(condition, `${path}.condition`, out);
    return;
  }
  // Issue 81 (Windcrag Siege, "Mardu — ..."; CR 607.2d): an additional trigger linked to an option the permanent chose as it entered, read by `rules/trigger-doubling.ts`. No other condition.
  if (s?.kind === 'doubleTriggers') {
    // Cloud (CR 603.2d): "As long as ~ is equipped, ..." reads the permanent itself; `rules/trigger-doubling.ts` reads the last-known one for a look-back ability.
    if (s.equipmentToo === true) {
      checkCondition(condition, `${path}.condition`, out);
      return;
    }
    if (kindOf(condition) !== 'chosenOption') {
      issue(
        out,
        `${path}.condition`,
        'a doubleTriggers static ability takes only the condition chosenOption (a linked ability of a choice made as the permanent entered)',
      );
    }
    return;
  }
  // CR 615.1, 506.4 (Sanwell, Avenger Ace): "As long as an artifact creature you control is attacking, prevent all damage that would be dealt to ~": a prevention is read where the damage
  // would be dealt (`rules/prevention.ts`), not by `derive`, so its condition may count the attacking creatures its controller controls.
  if (
    s?.kind === 'preventDamageToThis' &&
    condition.kind === 'controlsAtLeast' &&
    onlyAttackingTest(condition.filter)
  ) {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 702.34a, 611.3a (Return the Past): "During your turn, each instant and sorcery card in your graveyard has flashback": read as casting is decided
  // (`rules/flashback-grant.ts`, with `staticConditionHolds`), which no layer changes. Only the controller's own turn.
  if (s?.kind === 'grantFlashbackToGraveyardCards') {
    if (kindOf(condition) !== 'yourTurn') {
      issue(
        out,
        `${path}.condition`,
        'a grantFlashbackToGraveyardCards static ability takes only the condition yourTurn',
      );
      return;
    }
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 702.81a, 611.3a (Six): "During your turn, nonland permanent cards in your graveyard have retrace": read where the grant is looked at (`grantsFor` in
  // `rules/mana-cost-keyword-grant.ts`, with `staticConditionHolds`), which no layer changes. Only the controller's own turn.
  if (s?.kind === 'grantKeywordFromManaCost') {
    if (kindOf(condition) !== 'yourTurn') {
      issue(
        out,
        `${path}.condition`,
        'a grantKeywordFromManaCost static ability takes only the condition yourTurn',
      );
      return;
    }
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 611.3a, 613.8 (Abaddon the Despoiler): "During your turn, spells you cast from your hand ... have cascade": read as the spell is looked at (`spellGrantsOn` in
  // `rules/derive-statics.ts`), which no layer changes. Only the controller's own turn.
  if (s?.kind === 'grantKeywordToSpells') {
    if (kindOf(condition) !== 'yourTurn') {
      issue(
        out,
        `${path}.condition`,
        'a grantKeywordToSpells static ability takes only the condition yourTurn',
      );
      return;
    }
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 601.2f, 607.2d (Monastery Siege): a tax on spells linked to the option the permanent chose; read as the total cost is determined (`rules/cost-increase.ts`).
  if (s?.kind === 'costIncrease') {
    if (kindOf(condition) !== 'chosenOption') {
      issue(
        out,
        `${path}.condition`,
        'a costIncrease static ability takes only the condition chosenOption',
      );
      return;
    }
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 604.2, 508.1c (Mirri, Weatherlight Duelist): "As long as ~ is tapped, no more than one creature can attack you each combat": read as attackers and blockers are declared
  // (`rules/combat-limits.ts`, with `staticConditionHolds`).
  if (s?.kind === 'combatCreatureLimit') {
    checkCondition(condition, `${path}.condition`, out);
    return;
  }
  // CR 615.1, 611.3a (Thunderstaff): "As long as this artifact is untapped, ... prevent 1 of that damage": a prevention is read where the damage would be dealt
  // (`rules/prevention.ts`, with `staticConditionHolds`), not by `derive`. Only a condition on the state of the permanent itself.
  if (s?.kind === 'preventDamageAround') {
    if (kindOf(condition) !== 'thisMatches') {
      issue(
        out,
        `${path}.condition`,
        'a preventDamageAround static ability takes only a condition on its own permanent (thisMatches)',
      );
      return;
    }
    checkStaticTerm(condition, `${path}.condition`, out);
    return;
  }
  if (!CONDITIONAL_STATICS.includes(s?.kind)) {
    issue(
      out,
      `${path}.condition`,
      `a "${kindOf(s)}" static ability takes no condition: only +N/+N, keyword and mana-ability grants and restrictions apply "as long as" something is true`,
    );
    return;
  }
  // CR 113.6g: "can't be countered" is the spell's own ability, read on the stack, not through `derive`'s battlefield pass.
  if (s.kind === 'restriction' && s.restriction === 'cantBeCountered') {
    issue(
      out,
      `${path}.condition`,
      '"can\'t be countered" takes no condition: it works on the stack',
    );
    return;
  }
  checkStaticTerm(condition, `${path}.condition`, out);
  walk(condition, `${path}.condition`, out);
  if (
    s.kind === 'setTypes' ||
    s.kind === 'setColors' ||
    s.kind === 'loseTypes' ||
    s.kind === 'animate'
  )
    plainOnly(condition, `${path}.condition`, out);
}
