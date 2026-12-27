/**
 * Validation of what Auras, Equipment and static abilities add to the AST (CR 301.5, 303.4, 604,
 * 611.3, 613): enchant filters, static subjects, granted keywords, and which cards may use them.
 * `validate.ts` and `validate-parts.ts` compose these.
 */
import { CARD_TYPES, type CardType, COLORS, SUPERTYPES, type Subtype } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import { GRANTABLE_KEYWORDS } from './features';
import { readsOnlyController } from './filter-shape';
import type {
  Ability,
  AlternativeCost,
  Keyword,
  ObjectFilter,
  StaticSubject,
  Trigger,
} from './types';
import { isOneOf, kindOf } from './validate-base';
import {
  type AstIssue,
  checkEnumList,
  checkFilter,
  filterSome,
  isCount,
  issue,
  readsCombatOrSourceBesidesCommander,
} from './validate-parts';

export { GRANTABLE_KEYWORDS };

/** A filter read on the battlefield only: statics and enchant abilities affect permanents. */
export function checkBattlefieldFilter(f: ObjectFilter, path: string, out: AstIssue[]): void {
  checkFilter(f, path, out);
  if (f.zone !== undefined && f.zone !== 'battlefield') {
    issue(out, `${path}.zone`, 'only permanents on the battlefield can be affected here');
  }
  if (f.stackKind !== undefined) {
    issue(out, `${path}.stackKind`, 'only permanents on the battlefield can be affected here');
  }
  for (const [i, member] of (f.anyOf ?? []).entries()) {
    if (member.zone !== undefined || member.stackKind !== undefined) {
      issue(out, `${path}.anyOf[${i}]`, 'anyOf members may not set zone or stackKind');
    }
  }
}

/**
 * A static ability's subject. `keywords` (D-149) allows a filter that names a keyword ("creatures you control with flying"): only
 * a `grantKeyword` or a `modifyPt` may. `derive` reads the keywords after the effects that give them (CR 613.8a) for the first, and
 * applies the second (layer 7c) after layer 6 is done (CR 613.1f, 613.4c).
 */
export function checkStaticSubject(
  s: StaticSubject,
  path: string,
  out: AstIssue[],
  keywords = false,
  allowPair = false,
  allowGoaded = false,
  allowSourcePower = false,
  allowNoAbilities = false,
): void {
  switch (s?.kind) {
    case 'this':
      break;
    case 'pair':
      // D-286 (CR 702.95b): "each of those creatures": read by the three static abilities that `derive` applies through `subjectAffects`.
      if (!allowPair) {
        issue(
          out,
          path,
          "the 'pair' subject is for a static ability that changes power and toughness or grants a keyword or an ability only",
        );
      }
      break;
    case 'attached':
      if (s.andThis !== undefined && (s.andThis !== true || !allowPair)) {
        issue(
          out,
          `${path}.andThis`,
          "'andThis' is true, and for a static ability that changes power and toughness, grants a keyword or an ability, or restricts",
        );
      }
      // The host's types ("Enchanted creature"): see StaticSubject. Each list is non-empty when set.
      checkEnumList(out, `${path}.types`, s.types, CARD_TYPES, 'card type');
      checkEnumList(out, `${path}.supertypes`, s.supertypes, SUPERTYPES, 'supertype');
      break;
    case 'filter':
      checkBattlefieldFilter(s.filter, `${path}.filter`, out);
      // Attacking is read from the current combat. Resolution-only source values remain unavailable here.
      if (
        filterSome(s.filter, (f) => {
          // `modified` (issue 345, CR 700.9) is read from the counters and attachments, which no layer changes. `goaded` (CR 701.15b) is read after the layers by a restriction
          // (`derive-statics.ts` applies it once every goad of a static ability has been), never by an ability that changes characteristics.
          const {
            attacking: _attacking,
            // CR 509.1g (Crescendo of War): "blocking creatures" are read from the combat in progress, as `attacking` is (`subjectAffects`).
            blocking: _blocking,
            modified: _modified,
            goaded,
            powerLessThanSource,
            powerAtMostSource,
            attackingOpponents,
            attackingChosenPlayer: _attackingChosenPlayer,
            // CR 509.1h (Throatseeker): "unblocked" is read from the combat in progress, as `attacking` is (`subjectAffects`).
            unblocked: _unblocked,
            // CR 400.7 (Deathleaper, Terror Weapon): "creatures you control that entered this turn" is read from the turn log, which no layer changes (`subjectAffects`).
            enteredThisTurn: _entered,
            notEnteredThisTurn: _notEntered,
            ...rest
          } = f;
          // The permanents that entered under the controller are read by the filters of a resolving effect only.
          if (f.enteredUnderYourControl !== undefined) return true;
          // CR 702.95b: the pairing is read by the filters of a trigger or effect only.
          if (f.selfOrPaired !== undefined) return true;
          // CR 508.1b (D-650): "creatures attacking your opponents" is read from the combat in progress, as `attacking` is; the other forms need the source's own view.
          if (attackingOpponents !== undefined && attackingOpponents !== 'players') return true;
          // CR 701.15a (Baeloth Barrityl): only the group a static ability goads may compare power with its source: `derive` reads the source's power before the goad pass.
          if (powerLessThanSource !== undefined && !allowSourcePower) return true;
          if (powerAtMostSource !== undefined) return true;
          return (
            readsCombatOrSourceBesidesCommander(rest) || (goaded !== undefined && !allowGoaded)
          );
        })
      ) {
        issue(
          out,
          `${path}.filter`,
          'a static ability cannot read resolution-only values or compare power with its source',
        );
      }
      // D-422: `derive` reads the group before layers 6 and 7 with the view of each permanent alone: one attached to a permanent of a kind, or a permanent with another Aura attached, needs the view
      // of another object, which only a count or a condition is given. "Enchanted creatures you control" (Syr Armont) and "creatures you control that are equipped" (Long-Lost Lances) and "enchanted or equipped" (Halvar) are
      // read from the attachments' copiable subtypes (`subjectAffects`), the way "modified" is.
      if (
        filterSome(
          s.filter,
          (f) =>
            f.enchantedByOther !== undefined ||
            f.hasAttached !== undefined ||
            f.enchantedByYou === true ||
            // Umbra Mystic: a host named only by who controls it needs no view of it (`readsOnlyController`).
            (f.attachedTo?.kind === 'matching' && !readsOnlyController(f.attachedTo.filter)),
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          "a static ability's group cannot be named by the kind of permanent something is attached to (D-422)",
        );
      }
      if (
        !keywords &&
        filterSome(
          s.filter,
          (f) =>
            f.keywords !== undefined || f.notKeywords !== undefined || f.notLandwalks !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'only a static ability that grants a keyword or changes power and toughness can name a keyword in its subject (CR 613.8)',
        );
      }
      // CR 113.12, 613.8 (Ruxa): "with no abilities" is read after layer 6, so only an effect that gives no ability may name it: a "+N/+N" or a rule about combat. One that gave an ability
      // would take its own subject out of the group as it applied.
      if (
        filterSome(
          s.filter,
          (f) =>
            f.noManaAbilities !== undefined ||
            f.hasManaAbility !== undefined ||
            f.hasTapAbility !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'a static ability cannot name "without mana abilities" in its subject: it is read after layer 6 (CR 605.1, 613.8)',
        );
      }
      if (!allowNoAbilities && filterSome(s.filter, (f) => f.noAbilities !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'only a static ability that changes power and toughness or states a combat rule can name "no abilities" in its subject (CR 113.12, 613.8)',
        );
      }
      if (s.other !== undefined && typeof s.other !== 'boolean') {
        issue(out, `${path}.other`, 'other must be a boolean');
      }
      if (s.andThis !== undefined && (s.andThis !== true || !allowPair)) {
        issue(
          out,
          `${path}.andThis`,
          "'andThis' is true, and for a static ability that changes power and toughness, grants a keyword or an ability, or restricts",
        );
      }
      break;
    default:
      issue(out, path, `unknown static subject ${kindOf(s)}`);
  }
}

/** D-376 (CR 702.16a): the card types a protection or a player's protection names: at least one, each a card type of `CARD_TYPES`. */
export function checkProtectionTypes(types: unknown, path: string, out: AstIssue[]): void {
  if (!Array.isArray(types) || types.length === 0) {
    issue(out, path, 'protection from a card type needs at least one card type');
    return;
  }
  checkEnumList(out, path, types, CARD_TYPES, 'card type');
}

/** CR 702.16a, 205.3m: the creature types a protection names (Feline Sovereign): at least one, each a creature type of the rules. */
export function checkProtectionSubtypes(subtypes: unknown, path: string, out: AstIssue[]): void {
  if (!Array.isArray(subtypes) || subtypes.length === 0) {
    issue(out, path, 'protection from a creature type needs at least one creature type');
    return;
  }
  checkEnumList(out, path, subtypes, CREATURE_TYPES, 'creature type');
}

/**
 * D-472, D-473: the parameter of a keyword that is granted and has one: "afflict 3" (CR 702.130a, a positive whole number) and a landwalk
 * (CR 702.14a, a land type or "nonbasic", as for a printed one).
 */
export function checkGrantedParameter(k: Keyword, path: string, out: AstIssue[]): void {
  if (k?.kind === 'afflict' && (!isCount(k.count) || k.count < 1)) {
    issue(out, `${path}.count`, 'afflict needs a positive integer');
  }
  if (k?.kind === 'mobilize' && k.count !== 'power' && (!isCount(k.count) || k.count < 1)) {
    issue(out, `${path}.count`, 'mobilize needs a positive integer or its power');
  }
  if (k?.kind === 'toxic' && (!isCount(k.count) || k.count < 1)) {
    // CR 702.164a: "toxic 1", a positive whole number; several toxic abilities add up (CR 702.164b).
    issue(out, `${path}.count`, 'toxic needs a positive integer');
  }
  if (k?.kind === 'annihilator' && (!isCount(k.count) || k.count < 1)) {
    // D-640 (CR 702.86a): "annihilator 2", a positive whole number.
    issue(out, `${path}.count`, 'annihilator needs a positive integer');
  }
  if (k?.kind === 'firebending' && (!isCount(k.count) || k.count < 1)) {
    // CR 702.189a: "firebending 4", a positive whole number.
    issue(out, `${path}.count`, 'firebending needs a positive integer');
  }
  if (k?.kind === 'bloodthirst' && (!isCount(k.count) || k.count < 1)) {
    // Issue 115 (CR 702.54a): "bloodthirst 2", a positive whole number.
    issue(out, `${path}.count`, 'bloodthirst needs a positive integer');
  }
  if (k?.kind === 'fabricate' && (!isCount(k.count) || k.count < 1)) {
    // CR 702.123a: "fabricate 1", a positive whole number (issue 114).
    issue(out, `${path}.count`, 'fabricate needs a positive integer');
  }
  if (k?.kind === 'ward') {
    // D-638 (CR 702.21a): the cost is paid when the ward ability resolves (rules/pay-unless.ts): mana, life and discarding, as for a printed ward.
    if (!Array.isArray(k.cost) || k.cost.length === 0) {
      issue(out, `${path}.cost`, 'ward needs a cost');
    } else {
      k.cost.forEach((c, i) => {
        if (c?.kind !== 'mana' && c?.kind !== 'payLife' && c?.kind !== 'discard') {
          issue(out, `${path}.cost[${i}]`, 'a granted ward may cost mana, life or a discard');
        }
      });
    }
  }
  if (k?.kind === 'landwalk') {
    if (typeof k.landType !== 'string' || k.landType === '') {
      issue(out, `${path}.landType`, 'landwalk needs a land type or "nonbasic"');
    } else if (k.landType !== 'nonbasic' && !/^[A-Z][A-Za-z'-]*$/.test(k.landType)) {
      issue(out, `${path}.landType`, `${JSON.stringify(k.landType)} is not a land type`);
    }
  }
}

export function checkGrantedKeyword(
  k: Keyword,
  path: string,
  out: AstIssue[],
  /** A static `grantKeyword`, which may read the player its permanent chose as it entered ("protection from the chosen player"). */
  staticGrant = false,
): void {
  // D-259 (CR 702.16): a static ability may give protection from colors; its colors are checked as a printed protection keyword is.
  // D-376: or from card types, or from the chosen card type.
  if (k?.kind === 'protection') {
    if (k.from === 'cardType') {
      checkProtectionTypes(k.types, `${path}.types`, out);
    } else if (k.from === 'subtype') {
      checkProtectionSubtypes(k.subtypes, `${path}.subtypes`, out);
    } else if (k.from === 'color') {
      if (!Array.isArray(k.colors) || k.colors.length === 0) {
        issue(out, `${path}.colors`, 'protection needs at least one color');
      } else {
        k.colors.forEach((c, i) => {
          if (!isOneOf(c, COLORS)) issue(out, `${path}.colors[${i}]`, `unknown color ${String(c)}`);
        });
      }
      // Benevolent Blessing (issue 1129): what `keepsAttachedYouControl` becomes once applied, never written.
      if (k.keepsAttached !== undefined) {
        issue(
          out,
          `${path}.keepsAttached`,
          'keepsAttached is what chosenColor becomes, never written',
        );
      }
    } else if (
      k.from === 'chosenColor' &&
      k.keepsAttachedYouControl !== undefined &&
      k.keepsAttachedYouControl !== true
    ) {
      issue(
        out,
        `${path}.keepsAttachedYouControl`,
        'keepsAttachedYouControl must be true when present',
      );
    } else if (
      k.from === 'colorOfChoice' ||
      k.from === 'colorlessOrColorOfChoice' ||
      k.from === 'colorless' ||
      k.from === 'cardTypeOfChoice' ||
      (k.from === 'chosenPlayer' && !staticGrant) ||
      k.from === 'player'
    ) {
      // D-451, D-514: asked as an effect resolves; a static ability or a printed keyword has nothing to ask.
      issue(
        out,
        `${path}.from`,
        'protection from the color of your choice is chosen as an effect resolves: only a grantKeyword effect gives it',
      );
    } else if (
      k.from !== 'colorsNotInCommanderIdentity' &&
      k.from !== 'chosenCardType' &&
      k.from !== 'chosenCreatureType' &&
      k.from !== 'chosenColor' &&
      k.from !== 'chosenPlayer' &&
      k.from !== 'ringBearer' &&
      k.from !== 'multicolored' &&
      k.from !== 'spellsAndCastThisTurn' &&
      k.from !== 'everything' &&
      k.from !== 'manaValue'
    ) {
      issue(
        out,
        `${path}.from`,
        `unknown protection quality ${String((k as { from: unknown }).from)}`,
      );
    }
    return;
  }
  if (k?.kind === 'equip') {
    // CR 702.6a, 702.6c, 613.1f: "have equip Pirate {1} and equip {3}": an equip ability given to a group, with a mana cost and, for "equip [quality]", the creatures
    // it may target. The permanent that is given it attaches as an Equipment does, so the ability that gives it goes with one that makes the group Equipment.
    if (!Array.isArray(k.cost) || k.cost.length === 0 || k.cost.some((c) => c?.kind !== 'mana')) {
      issue(out, `${path}.cost`, 'a granted equip costs mana only');
    }
    if (k.costReducedIf !== undefined) {
      issue(out, `${path}.costReducedIf`, 'a granted equip has no cost reduction of its own');
    }
    if (k.restriction !== undefined) {
      checkFilter(k.restriction, `${path}.restriction`, out);
      if (
        filterSome(
          k.restriction,
          (f) => f.zone !== undefined || f.owner !== undefined || f.controller !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.restriction`,
          'an equip restriction names a quality of the creature: no zone, owner or controller',
        );
      }
    }
    return;
  }
  if (k?.kind === 'crew') {
    // CR 702.122a, 613.1f (Kotori, Swift Reconfiguration): "Vehicles you control have crew 2": a Crew ability given to a permanent, with the power it asks for.
    if (!Number.isSafeInteger(k.power) || k.power < 1) {
      issue(out, `${path}.power`, 'a granted crew power must be a positive integer');
    }
    return;
  }
  if (k?.kind === 'hexproofFrom' && k.monocolored === true) {
    // CR 702.11d, 105.2a (Dragonfire Blade): "has hexproof from monocolored", given by a static ability.
    if (!Array.isArray(k.colors) || k.colors.length !== 0) {
      issue(out, `${path}.colors`, 'hexproof from monocolored names no color');
    }
    return;
  }
  if (!GRANTABLE_KEYWORDS.includes(k?.kind)) {
    issue(
      out,
      path,
      `a static ability cannot grant ${kindOf(k)}: only keywords without parameters can be granted (and afflict and landwalk, D-472, D-473)`,
    );
    return;
  }
  checkGrantedParameter(k, path, out);
}

/**
 * Face-level rules: an Aura has exactly the enchant ability that defines it (CR 303.4a, 702.5a) and
 * only an Aura has one; an "attached" subject needs an Aura or an Equipment to be attached to
 * something (CR 301.5a, 303.4b).
 */
export function checkAttachmentFace(
  abilities: readonly Ability[],
  face: {
    readonly types: readonly CardType[];
    readonly subtypes: readonly Subtype[];
    readonly alternativeCosts?: readonly AlternativeCost[];
  },
  path: string,
  out: AstIssue[],
): void {
  const isAura = face.subtypes.includes('Aura');
  // CR 702.103a: a card with bestow is an Aura while it is attached, so its abilities may speak of "enchanted creature".
  const bestows = face.alternativeCosts?.some((a) => a?.kind === 'bestow') === true;
  const isEquipment = face.subtypes.includes('Equipment');
  // CR 303.4, 205.1b (Cloudform): an enchantment whose ability makes it an Aura ("it becomes an Aura with enchant creature", `becomeAura`) may speak of "enchanted creature": it is
  // attached once it is one, and its static abilities about the creature it enchants apply from then on.
  const becomesAura =
    !isAura &&
    face.types.includes('enchantment') &&
    JSON.stringify(abilities).includes('"kind":"becomeAura"');
  const enchants = abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'enchant');
  if (isAura && !face.types.includes('enchantment')) {
    issue(out, `${path}.subtypes`, 'an Aura is an enchantment (CR 303.4)');
  }
  if (isAura && enchants.length === 0) {
    issue(out, `${path}.abilities`, 'an Aura needs an enchant ability (CR 303.4a, 702.5a)');
  }
  if (!isAura && enchants.length > 0) {
    issue(out, `${path}.abilities`, 'only an Aura has an enchant ability (CR 702.5a)');
  }
  // D-629: "Whenever enchanted player is attacked" belongs to an Aura that enchants a player.
  const enchantsPlayer = enchants.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'enchant' && a.keyword.player === true,
  );
  abilities.forEach((a, i) => {
    if (a.kind === 'triggered') {
      checkEnchantedPlayerTrigger(
        a.trigger,
        enchantsPlayer,
        `${path}.abilities[${i}].trigger`,
        out,
      );
    }
    // CR 303.4b, 301.5a (Righteous Authority): the turn of the controller of what an Aura or an Equipment is attached to.
    if (
      a.kind === 'triggered' &&
      a.trigger.kind === 'step' &&
      a.trigger.whose === 'enchantedController' &&
      !isAura &&
      !isEquipment &&
      !bestows
    ) {
      issue(
        out,
        `${path}.abilities[${i}].trigger`,
        'the step of the controller of what is attached needs an Aura or an Equipment',
      );
    }
    const subject = a.kind === 'static' && 'subject' in a.static ? a.static.subject : null;
    // CR 702.89a (Dog Umbra): "this Aura has umbra armor": only an Aura protects what it is attached to.
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantAbility' &&
      subject?.kind === 'this' &&
      a.static.ability.kind === 'replacement' &&
      !isAura &&
      !bestows
    ) {
      issue(out, `${path}.abilities[${i}].static.subject`, 'only an Aura gives itself umbra armor');
    }
    if (subject?.kind === 'attached' && !isAura && !isEquipment && !bestows && !becomesAura) {
      issue(
        out,
        `${path}.abilities[${i}].static.subject`,
        'an "attached" subject needs an Aura or an Equipment: nothing else is attached to a permanent',
      );
    }
  });
  // CR 303.4m (Maddening Hex): "attach this Aura to another one of your opponents" is the instruction of an Aura that enchants a player.
  if (!enchantsPlayer && JSON.stringify(abilities).includes('"kind":"attachToRandomOpponent"')) {
    issue(
      out,
      `${path}.abilities`,
      'attachToRandomOpponent needs an Aura that enchants a player (CR 303.4m)',
    );
  }
  // CR 303.4m (Curse of Conformity): "creatures enchanted player controls" (`controller: 'enchantedPlayer'`) is read from an Aura that enchants a player.
  if (!enchantsPlayer && JSON.stringify(abilities).includes('"controller":"enchantedPlayer"')) {
    issue(
      out,
      `${path}.abilities`,
      "controller 'enchantedPlayer' needs an Aura that enchants a player (CR 303.4m)",
    );
  }
  // CR 303.4m (Curse of Exhaustion): "Enchanted player can't cast more than one spell each turn" is read from an Aura that enchants a player.
  if (!enchantsPlayer && JSON.stringify(abilities).includes('"players":"enchantedPlayer"')) {
    issue(
      out,
      `${path}.abilities`,
      'castLimitPerTurn of the enchanted player needs an Aura that enchants a player (CR 303.4m)',
    );
  }
  // CR 303.4m (Archnemesis): "attach this Aura to that player" is the instruction of an Aura that enchants a player.
  if (!enchantsPlayer && JSON.stringify(abilities).includes('"kind":"attachToPlayer"')) {
    issue(
      out,
      `${path}.abilities`,
      'attachToPlayer needs an Aura that enchants a player (CR 303.4m)',
    );
  }
  // CR 400.7, 607.1 (Animate Dead): "that creature" (`putWithThis`) and "put onto the battlefield with this Aura" (`ObjectFilter.putWithSource`) name what an ability of this same
  // permanent put onto the battlefield (`moveToZone.putWithSource`): a face that reads the link needs the ability that makes it.
  const reads = { link: false, makes: false };
  scanLink(abilities, reads);
  if (reads.link && !reads.makes) {
    issue(
      out,
      `${path}.abilities`,
      'putWithThis and putWithSource name what an ability of this permanent put onto the battlefield: a moveToZone with putWithSource is needed',
    );
  }
}

/** Whether a tree of abilities reads the link of `putWithSource` and whether it makes one (a `moveToZone` with the flag). */
function scanLink(node: unknown, found: { link: boolean; makes: boolean }): void {
  if (Array.isArray(node)) {
    for (const item of node) scanLink(item, found);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  if (record.kind === 'putWithThis') found.link = true;
  if (record.putWithSource === true) {
    if (record.kind === 'moveToZone') found.makes = true;
    else found.link = true;
  }
  for (const value of Object.values(record)) scanLink(value, found);
}

/**
 * The triggers about the player an Aura enchants (D-629; Tenuous Truce, CR 303.4m): "Whenever enchanted player is attacked", "At the beginning of enchanted opponent's end step",
 * "When you attack enchanted opponent or a planeswalker they control", "when they attack you": each belongs to an Aura that enchants a player. The two flags of Tenuous Truce are
 * true when present; "they attack" is whoever declares (`who` `any`), and the attack on the enchanted player or their planeswalkers is not one of the other readings of whom was
 * attacked.
 */
function checkEnchantedPlayerTrigger(
  t: Trigger,
  enchantsPlayer: boolean,
  path: string,
  out: AstIssue[],
): void {
  const needsPlayer =
    (t.kind === 'step' && t.whose === 'enchantedPlayer') ||
    (t.kind === 'castSpell' && t.by === 'enchantedPlayer') ||
    (t.kind === 'drawn' && t.who === 'enchantedPlayer') ||
    (t.kind === 'losesGame' && t.who === 'enchantedPlayer') ||
    (t.kind === 'attacks' && t.at === 'enchantedPlayer') ||
    (t.kind === 'attackBatch' &&
      (t.attackedEnchantedPlayer === true ||
        t.attackedEnchantedPlayerOrPlaneswalkers === true ||
        t.byEnchantedPlayer === true));
  if (needsPlayer && !enchantsPlayer) {
    issue(
      out,
      path,
      'a trigger about the enchanted player needs an Aura that enchants a player (D-629)',
    );
  }
  if (t.kind !== 'attackBatch') return;
  if (t.byEnchantedPlayer !== undefined) {
    if (t.byEnchantedPlayer !== true) {
      issue(out, `${path}.byEnchantedPlayer`, 'byEnchantedPlayer is true when present');
    }
    if (t.who !== 'any') {
      issue(out, `${path}.who`, "byEnchantedPlayer names the attacking player: who is 'any'");
    }
  }
  if (t.attackedEnchantedPlayerOrPlaneswalkers !== undefined) {
    if (t.attackedEnchantedPlayerOrPlaneswalkers !== true) {
      issue(
        out,
        `${path}.attackedEnchantedPlayerOrPlaneswalkers`,
        'attackedEnchantedPlayerOrPlaneswalkers is true when present',
      );
    }
    if (
      t.attackedEnchantedPlayer === true ||
      t.attackedYou === true ||
      t.attackedYouOrPlaneswalkers === true ||
      t.eachAttackedPlayer === true
    ) {
      issue(
        out,
        `${path}.attackedEnchantedPlayerOrPlaneswalkers`,
        'attackedEnchantedPlayerOrPlaneswalkers does not go with attackedEnchantedPlayer, attackedYou, attackedYouOrPlaneswalkers or eachAttackedPlayer',
      );
    }
  }
}
