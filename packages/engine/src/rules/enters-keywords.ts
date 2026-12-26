/**
 * Devour (CR 702.82a) and Riot (CR 702.136a), D-185: two static abilities that a permanent applies as it enters the battlefield
 * (CR 614.12), each with a choice its controller makes before the permanent is there. The zone-change pipeline (`rules/zones.ts`) and the
 * creation of a token (`rules/enter-token.ts`) both read them here, so they cannot disagree.
 *
 * - Devour N: "As this object enters, you may sacrifice any number of creatures. This permanent enters with N +1/+1 counters on it for
 *   each creature sacrificed this way." The controller chooses the creatures among those they control, none being a legal answer
 *   (`devourDecision`); the permanent is not on the battlefield yet, so it is never one of them.
 * - Unleash (CR 702.98a): "You may have this permanent enter with an additional +1/+1 counter on it", asked once for each instance after the instances of riot
 *   (`entryQuestion`; the answers of both share one list). Its other half, "can't block as long as it has a +1/+1 counter", is a static ability `derive` expands.
 * - Riot: "You may have this permanent enter with an additional +1/+1 counter on it. If you don't, it gains haste." Each instance works
 *   separately (CR 702.136b), so the controller is asked once for each (`riotDecision`). An instance is a printed keyword or one that a
 *   permanent already on the battlefield gives (`grantKeyword`: "Nontoken creatures you control have riot"), which the entering permanent
 *   sees as it enters (CR 614.12: the game looks at the permanents already there for the abilities that will apply to it).
 */
import type { Ability, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChooseOptionDecision, ChoosePermanentDecision } from '../state/decisions';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { manaSpentOf } from './mana-spent';
import { mayHaveStatic } from './printed-statics';
import { cantBeSacrificed } from './sacrifice-prevention';
import { finalChapterOf, hasReadAhead } from './saga';
import { matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';

/** The two answers to a riot question, in the order the decision lists them (CR 702.136a). */
export const RIOT_OPTIONS: readonly string[] = ['counter', 'haste'];

/** The counter devour and riot put on a permanent. */
export const PLUS_COUNTER = '+1/+1';

/** N of the devour ability these abilities have (CR 702.82a), 0 for none. A face has at most one (`validateCard`). */
export function devourOf(abilities: readonly Ability[]): number {
  for (const a of abilities)
    if (a.kind === 'keyword' && a.keyword.kind === 'devour') return a.keyword.count;
  return 0;
}

/** The quality of the devour ability these abilities have (CR 702.82c, "Devour Food 3": "Food"), or undefined for creatures. */
export function devourQualityOf(abilities: readonly Ability[]): string | undefined {
  for (const a of abilities)
    if (a.kind === 'keyword' && a.keyword.kind === 'devour') return a.keyword.of;
  return undefined;
}

/** The two answers to an unleash question, in the order the decision lists them (CR 702.98a). */
export const UNLEASH_OPTIONS: readonly string[] = ['counter', 'none'];

/**
 * How many instances of the keyword `kind` (riot, CR 702.136b; unleash, CR 702.98a) `entering` has as it enters: the printed ones in `abilities` and the ones the static
 * abilities of the permanents on the battlefield give it. `entering` is the permanent as it would be on the battlefield (`zone: 'battlefield'`, its controller).
 */
function keywordInstances(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
  kind: EntryKeyword,
): number {
  let count = abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === kind).length;
  for (const grant of keywordGrants(state, kind)) {
    // Read ahead is asked only of a permanent with chapter abilities, a Saga whatever card it is (a copy of one too), so the Saga subtype is not read off the card.
    const { subtypes, ...others } = grant.filter;
    const filter = kind === 'readAhead' && subtypes?.includes('Saga') ? others : grant.filter;
    if (matchesFilter(state, entering, filter, grant.ctx)) count += 1;
  }
  return count;
}

/** The keywords a permanent's static ability gives that are applied as another permanent enters (CR 614.12). */
type EntryKeyword = 'riot' | 'unleash' | 'readAhead';

/** One static ability of a permanent on the battlefield that gives riot, unleash or read ahead to the permanents its filter names, and whose condition holds. */
interface KeywordGrant {
  readonly filter: ObjectFilter;
  readonly ctx: { readonly controller: SeatId; readonly source: ObjectId };
}

/**
 * The abilities that give the keyword `kind` in `state`, in the order of the battlefield. They depend on `state` alone, so the tokens created together, which all look at the
 * game before them (`rules/token-batch.ts`), read them once. The cache only saves work.
 */
const grantsCache = new WeakMap<GameState, Map<EntryKeyword, readonly KeywordGrant[]>>();

function keywordGrants(state: GameState, kind: EntryKeyword): readonly KeywordGrant[] {
  let perState = grantsCache.get(state);
  const hit = perState?.get(kind);
  if (hit !== undefined) return hit;
  const grants: KeywordGrant[] = [];
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined || !mayHaveStatic(state, permanent, 'grantKeyword')) continue;
    for (const ability of derive(state, permanent).abilities) {
      if (
        ability.kind !== 'static' ||
        ability.static.kind !== 'grantKeyword' ||
        ability.static.keyword.kind !== kind ||
        ability.static.subject.kind !== 'filter'
      ) {
        continue;
      }
      if (
        ability.condition !== undefined &&
        !staticConditionHolds(state, ability.condition, permanent)
      ) {
        continue;
      }
      const { filter, other } = ability.static.subject;
      grants.push({
        filter: { ...filter, ...(other === true ? { other: true } : {}), zone: 'battlefield' },
        ctx: { controller: controllerOf(state, permanent), source: id },
      });
    }
  }
  if (perState === undefined) {
    perState = new Map();
    grantsCache.set(state, perState);
  }
  perState.set(kind, grants);
  return grants;
}

/** How many instances of riot `entering` has as it enters (CR 702.136b). */
export function riotInstances(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
): number {
  return keywordInstances(state, abilities, entering, 'riot');
}

/** How many instances of unleash `entering` has as it enters (CR 702.98a): each is its own question, like riot's. */
export function unleashInstances(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
): number {
  return keywordInstances(state, abilities, entering, 'unleash');
}

/** How many questions of riot and unleash `entering` asks as it enters. */
export function entryQuestionCount(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
): number {
  return riotInstances(state, abilities, entering) + unleashInstances(state, abilities, entering);
}

/** Who asks an entry question, and about what: the player, the permanent (or the spell that makes a token) and its name and text. */
export interface EntryAsker {
  readonly seat: SeatId;
  readonly source: ObjectId;
  readonly name: string;
  readonly text: string;
}

/**
 * The next question of riot (CR 702.136a) or unleash (CR 702.98a) of `entering`, given the answers so far (the riot instances come first, then the unleash ones), or null when
 * every instance has been answered.
 */
export function entryQuestion(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
  who: EntryAsker,
  soFar: readonly string[],
): Omit<ChooseOptionDecision, 'id'> | null {
  const riot = riotInstances(state, abilities, entering);
  const asked = riotDecision(who.seat, who.source, who.name, who.text, soFar);
  if (soFar.length < riot) return asked;
  if (soFar.length < riot + unleashInstances(state, abilities, entering)) {
    return { ...asked, purpose: 'unleash', options: UNLEASH_OPTIONS };
  }
  return null;
}

/**
 * The permanents `seat` controls, which devour may sacrifice (CR 702.82a), in battlefield order: creatures, or with `quality` ("Devour Food 3", CR 702.82c) the
 * permanents of that subtype, whatever else they are.
 */
export function devourCandidates(state: GameState, seat: SeatId, quality?: string): ObjectId[] {
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) return false;
    // CR 701.21a, 101.2: a permanent that can't be sacrificed is no choice.
    if (cantBeSacrificed(state, id)) return false;
    const derived = derive(state, obj);
    return quality === undefined
      ? derived.types.includes('creature')
      : derived.subtypes.includes(quality);
  });
}

/** The question of an instance of riot (CR 702.136a): `soFar` is what the earlier instances answered (of riot, and for a later question of unleash, theirs too). */
export function riotDecision(
  seat: SeatId,
  source: ObjectId,
  sourceName: string,
  sourceOracleText: string,
  soFar: readonly string[],
): Omit<ChooseOptionDecision, 'id'> {
  return {
    kind: 'chooseOption',
    seat,
    purpose: 'riot',
    options: RIOT_OPTIONS,
    riotSoFar: soFar,
    source,
    sourceName,
    sourceOracleText,
  };
}

/** The question of devour (CR 702.82a): which of `legal` to sacrifice, none or all being legal. */
export function devourDecision(
  seat: SeatId,
  source: ObjectId,
  legal: readonly ObjectId[],
  quality?: string,
): Omit<ChoosePermanentDecision, 'id'> {
  return {
    kind: 'choosePermanent',
    seat,
    source,
    subject: source,
    purpose: 'devour',
    min: 0,
    max: legal.length,
    legal,
    ...(quality === undefined ? {} : { devourQuality: quality }),
  };
}

/**
 * The counters the permanent enters with because of devour and riot (CR 702.82a, 702.136a), added to its other counters: N for each creature
 * sacrificed, and one for each instance of riot that chose the counter. `abilities` are the permanent's own (the devour number).
 */
export function keywordEntryCounters(
  abilities: readonly Ability[],
  riot: readonly string[],
  devoured: number,
): Record<string, number> {
  const count = devourOf(abilities) * devoured + riot.filter((r) => r === 'counter').length;
  return count > 0 ? { [PLUS_COUNTER]: count } : {};
}

/** Whether an instance of riot chose haste (CR 702.136a: "If you don't, it gains haste"). */
export function riotGivesHaste(riot: readonly string[]): boolean {
  return riot.some((r) => r === 'haste');
}

/** The counter Sunburst puts on a permanent that is not a creature (CR 702.44a). */
export const CHARGE_COUNTER = 'charge';

/**
 * The counters Sunburst puts on a permanent as it enters (CR 702.44a, 702.44b, 702.44d): for each instance (the printed ones in `abilities` and the ones the spell gained as it was cast,
 * `StackData.gainedKeywords`), one counter for each color of mana spent to cast the spell, read from the spell the permanent came from. A +1/+1 counter if the object enters as a creature
 * (`isCreature`: its card type, ignoring type-changing effects), otherwise a charge counter. Nothing unless it enters from the stack as a resolving spell and colored mana was spent on it
 * (a token, a copy of a spell and a card put onto the battlefield by an effect have no mana spent).
 */
export function sunburstCounters(
  abilities: readonly Ability[],
  spell: GameObject,
  isCreature: boolean,
): Record<string, number> {
  if (spell.zone !== 'stack' || spell.stack?.kind !== 'spell') return {};
  const instances =
    abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'sunburst').length +
    (spell.stack.gainedKeywords?.filter((k) => k.kind === 'sunburst').length ?? 0);
  const count = instances * manaSpentOf(spell, undefined, false, true);
  return count > 0 ? { [isCreature ? PLUS_COUNTER : CHARGE_COUNTER]: count } : {};
}

/**
 * `abilities` with Read ahead added when a permanent already on the battlefield gives it to `entering` ("Sagas you control have read ahead", CR 702.155a, 614.12): the Saga
 * then asks the chapter it starts at, as a printed one does (CR 702.155b). Only a permanent with chapter abilities is affected; a second instance is redundant (CR 702.155c).
 */
export function withGrantedReadAhead(
  state: GameState,
  abilities: readonly Ability[],
  entering: GameObject,
): readonly Ability[] {
  if (finalChapterOf(abilities) === 0 || hasReadAhead(abilities)) return abilities;
  return keywordInstances(state, abilities, entering, 'readAhead') > 0
    ? [...abilities, { kind: 'keyword', keyword: { kind: 'readAhead' } }]
    : abilities;
}
