/**
 * The objects an instruction was about, so a later one can name them again (CR 608.2c: "they", "those creatures"). One definition for every effect that changes objects where
 * they are; an effect that moves or makes objects names them another way (`moved`).
 */
import type { Effect, ObjectFilter, ObjectSelector } from '@commander-arena/engine';

const PT_KEYS = /^(?:power|toughness|basePower|baseToughness)/u;
const COUNTER_KEYS = /^(?:hasCounter|noCounter|countersAtLeast|modified)$/u;
const TYPE_KEYS =
  /^(?:types|notTypes|supertypes|notSupertypes|subtypes|notSubtypes|outlaw|nonbasicLandType|chosenType|notChosenType|sharesCreatureTypeWith|sharesCardTypeWith)$/u;
// What a group lacks: the only type questions that adding a type can change the answer of.
const LACKED_TYPE_KEYS = /^(?:notTypes|notSupertypes|notSubtypes|notChosenType)$/u;
const CREATURE_TYPE_KEYS =
  /^(?:subtypes|notSubtypes|outlaw|chosenType|notChosenType|sharesCreatureTypeWith)$/u;
const COLOR_KEYS = /^(?:colors|notColors|colorless|colorCount|sharesColorWith|chosenColor)$/u;
const ABILITY_KEYS =
  /^(?:keywords|notKeywords|notLandwalks|noAbilities|noManaAbilities|hasManaAbility|hasTapAbility|hasMutate|hasCycling|hasMadness)$/u;

/** Whether the effect can change what a filter key asks about. */
function changes(effect: Effect, key: string): boolean {
  switch (effect.kind) {
    case 'tap':
    case 'untap':
      return key === 'tapped';
    case 'addCounters':
    case 'doubleCounters':
      return COUNTER_KEYS.test(key) || PT_KEYS.test(key);
    case 'modifyPt':
    case 'setPt':
      return PT_KEYS.test(key);
    case 'setTypes':
      if (effect.basePt !== undefined && PT_KEYS.test(key)) return true;
      // "In addition" (CR 205.1b) takes nothing away: the objects stay what the group asked for.
      if (effect.additive === true) return LACKED_TYPE_KEYS.test(key);
      // Creature types alone leave the card types and supertypes as they are (CR 205.1a).
      return effect.types === undefined && effect.supertypes === undefined
        ? CREATURE_TYPE_KEYS.test(key)
        : TYPE_KEYS.test(key);
    case 'setColors':
      return COLOR_KEYS.test(key);
    case 'grantKeyword':
    case 'loseAllAbilities':
      return ABILITY_KEYS.test(key);
    case 'dealDamage':
      return key.startsWith('dealtDamage');
    default:
      return true;
  }
}

function keysOf(filter: ObjectFilter): string[] {
  return Object.entries(filter).flatMap(([key, value]) =>
    key === 'anyOf' ? (value as readonly ObjectFilter[]).flatMap(keysOf) : [key],
  );
}

/** Whether a group named by a filter is still the same group when the filter is read again after the effect (the engine reads `each` as each instruction runs). */
export function stillNames(effect: Effect, objects: ObjectSelector): boolean {
  if (objects.kind !== 'each') return true;
  return keysOf(objects.filter).every((key) => !changes(effect, key));
}

/** The group ("each ...") or the targets an instruction that changes objects where they are was about; `null` for any other instruction. */
export function affectedObjects(effect: Effect): ObjectSelector | null {
  switch (effect.kind) {
    case 'tap':
    case 'untap':
    case 'addCounters':
    case 'doubleCounters':
    case 'modifyPt':
    case 'setPt':
    case 'setTypes':
    case 'setColors':
    case 'grantKeyword':
    case 'loseAllAbilities':
      return (effect.objects.kind === 'each' || effect.objects.kind === 'target') &&
        stillNames(effect, effect.objects)
        ? effect.objects
        : null;
    case 'distributeCounters':
      return effect.to.kind === 'target' ? effect.to : null;
    case 'dealDamage':
      return effect.to.kind === 'each' && stillNames(effect, effect.to) ? effect.to : null;
    default:
      return null;
  }
}
