/**
 * Lowering (D-063, proposal 3.6): bound IR in, engine AST out, gated by what the engine runs.
 * `lower` is the only place IR becomes an `Ability` or spell text, and `validateCard` stays the
 * last gate (D-007), so a lowering bug still cannot mark a card supported.
 */
import type { Ability, Effect, SpellText } from '@commander-arena/engine';
import type { IrAbility } from '../ir/types';
import {
  ABILITY_NEEDS,
  lowerKeyword,
  lowerModalSpell,
  lowerReplacement,
  lowerSpell,
} from './abilities';
import { ACTIVATED_NEEDS, lowerActivated } from './activated';
import { ADAMANTOISE_NEEDS, lowerRedirectDamage } from './adamantoise';
import { ALEXANDER_NEEDS } from './alexander';
import { AMOUNT_NEEDS } from './amounts';
import { ANGEL_NEEDS } from './angels';
import { ARDEN_NEEDS } from './arden';
import { ATTACHMENT_NEEDS } from './attachments';
import { AURA_GRAVEYARD_NEEDS } from './aura-graveyard';
import { AVENGERS_STATICS_NEEDS } from './avengers-statics';
import { BERSERKER_NEEDS } from './berserker';
import { CHOOSE_PER_OPPONENT_COPY_NEEDS } from './choose-per-opponent-copy';
import { CLASH_DEFENDING_NEEDS } from './clash-defending';
import { CONDITION_NEEDS } from './conditions';
import { COST_NEEDS } from './costs';
import { COUNCIL_VOTES_NEEDS } from './council-votes';
import { COUNTER_BLITZ_G_NEEDS } from './counter-blitz-g';
import { COUNTER_GROUP_A_NEEDS } from './counter-group-a';
import { COUNTER_INTELLIGENCE_G2_NEEDS } from './counter-intelligence-g2';
import { COUNTER_INTELLIGENCE_G3_NEEDS } from './counter-intelligence-g3';
import { DESTINY_NEEDS } from './destiny';
import { DIFFERENT_POWERS_NEEDS } from './different-powers';
import { DRAGON_NEEDS } from './dragons';
import { EFFECT_LOWERINGS, lowerPerPreventedToken } from './effects';
import { SEARCH_NEEDS } from './effects-more';
import { ELVEN_COUNCIL_REVEAL_NEEDS } from './elven-council-reveal';
import { ENTERS_EMBLEM_NEEDS } from './enters-emblem';
import { EXILED_WITH_NEEDS } from './exiled-with';
import type { FeatureRef } from './features';
import { FINALE_NEEDS } from './finale';
import { FRIEND_OR_FOE_NEEDS } from './friend-or-foe';
import { GIDEON_NEEDS } from './gideon';
import { GRAVEYARD_UNTARGETABLE_NEEDS } from './graveyard-untargetable';
import { GUIDED_NATURE_NEEDS } from './guided-nature';
import { KORVOLD_NEEDS } from './korvold';
import { registerLateLowerers } from './late';
import { LEAVES_RETURN_THIS_CARD_NEEDS } from './leaves-return-this-card';
import { LEGENDS_LEGACY_NEEDS } from './legends-legacy';
import { LIMIT_BREAK_G1_NEEDS } from './limit-break-g1';
import { LOCKE_NEEDS } from './locke';
import { MELD_NEEDS } from './meld';
import { MODAL_NEEDS, MODE_CHOICE_NEEDS, MODE_COST_NEEDS } from './modal';
import { NATURE_BEAST_NEEDS } from './nature-beast';
import { NOUN_EXTRA_NEEDS, SELECTOR_NEEDS } from './nouns';
import { OPEN_HOSTILITY_A_NEEDS } from './open-hostility-a';
import { PHASE_OUT_SOME_NEEDS } from './phase-out-some';
import { PLANESWALKER_NEEDS } from './planeswalker';
import { PLAYER_CHOICES_NEEDS } from './player-choices';
import { PLAYER_PUTS_GRAVEYARD_CARD_NEEDS } from './player-puts-graveyard-card';
import { REVEAL_LIBRARY_TOP_NEEDS } from './reveal-library-top';
import { REVEAL_PAY_LIFE_NEEDS } from './reveal-pay-life';
import { REVEAL_TOP_CARD_NEEDS } from './reveal-top-card';
import { REVEAL_TOP_DUEL_NEEDS } from './reveal-top-duel';
import { REVERSE_TURN_ORDER_NEEDS } from './reverse-turn-order';
import { SEARCH_OPPONENT_LIBRARY_NEEDS } from './search-opponent-library';
import { SECRET_CHOICES_NEEDS } from './secret-choices';
import { SECRET_PLAYER_NEEDS } from './secret-player';
import { SECRET_VOTES_NEEDS } from './secret-votes';
import {
  COMBAT_DAMAGE_BATCH_NEEDS,
  COMBAT_DAMAGE_TO_PLAYER_NEEDS,
  NEXT_CAST_NEEDS,
  SENTENCE_NEEDS,
} from './sentences';
import { usesSharesWithSource } from './sliver-d';
import { ALTERNATIVE_COST_NEEDS, lowerAlternativeKeyword, lowerSpellCosts } from './spell-costs';
import { lowerStatic, STATIC_NEEDS } from './statics';
import { THEN_MAY_RETURN_NEEDS } from './then-may-return';
import { lowerTriggered, TRIGGER_NEEDS } from './triggers';
import { TROYAN_G4_NEEDS } from './troyan-g4';
import type { FaceCosts, LowerContext, LowerResult, SpellParts } from './types';
import { VEHICLE_ANIMATE_NEEDS } from './vehicle-animate';
import { VOTE_PERMANENTS_NEEDS } from './vote-permanents';
import { WIN_GAME_NEEDS } from './win-game';

// The clause that creates a token with an ability in quotes lowers that ability with these two (stage P35, D-176; `late.ts`).
registerLateLowerers({
  triggered: lowerTriggered,
  activated: lowerActivated,
  static: lowerStatic,
  replacement: lowerReplacement,
  preventedToken: lowerPerPreventedToken,
});

export type { FeatureRef } from './features';
export { isRunnable, missingFeatures } from './features';
export type {
  FaceCosts,
  LowerContext,
  LowerFailure,
  Lowering,
  LowerResult,
  SpellParts,
} from './types';
export { newContext } from './types';

/**
 * What one ability lowers to: engine abilities, the pieces of a spell's text, or what a line says
 * about the cost of casting its card (the face's additional and alternative costs, stage P13).
 */
export type Lowered =
  | { readonly kind: 'abilities'; readonly abilities: readonly Ability[] }
  | { readonly kind: 'spell'; readonly parts: SpellParts }
  | { readonly kind: 'faceCosts'; readonly costs: FaceCosts };

export function lower(ability: IrAbility, ctx: LowerContext): LowerResult<Lowered> {
  const wrap = <T>(r: LowerResult<T>, make: (value: T) => Lowered): LowerResult<Lowered> =>
    r.ok ? { ok: true, value: make(r.value), rule: r.rule } : r;
  // CR 107.3j: a triggered or static ability has no X announced for it, so a text that reads X
  // there (not defined by "where X is ...", which no rule reads) is refused, as `validateCard` does.
  const withoutX = <T>(r: LowerResult<T>): LowerResult<T> =>
    r.ok && ctx.usesX && !ctx.selfCast
      ? { ok: false, needs: [], at: ability.span, rule: ability.rule }
      : r;
  // Titan of Littjara (CR 205.3m): "shares a creature type with it" is read only in a triggered ability about the card itself (checked there).
  if (ability.kind !== 'triggered' && usesSharesWithSource(ability)) {
    return { ok: false, needs: [], at: ability.span, rule: ability.rule };
  }
  switch (ability.kind) {
    case 'keyword': {
      // Overload, Evoke, Dash and the other named alternatives (Madness and Foretell: stage P26) are
      // alternative costs of the face, not abilities (stage P22).
      const alternative = lowerAlternativeKeyword(ability);
      if (alternative !== null) {
        return wrap(alternative, (costs) => ({ kind: 'faceCosts', costs }));
      }
      return wrap(lowerKeyword(ability, ctx), (abilities) => ({ kind: 'abilities', abilities }));
    }
    case 'replacement':
      return wrap(
        // Stage P43 (D-193): a redirection of damage is the ability of a creature face.
        ability.event.verb === 'redirectDamage'
          ? lowerRedirectDamage(ability, ctx)
          : lowerReplacement(ability),
        (abilities) => ({ kind: 'abilities', abilities }),
      );
    case 'activated':
      return wrap(lowerActivated(ability, ctx), (abilities) => ({ kind: 'abilities', abilities }));
    case 'spell':
      return wrap(lowerSpell(ability, ctx), (parts) => ({ kind: 'spell', parts }));
    case 'triggered':
      return wrap(withoutX(lowerTriggered(ability, ctx)), (abilities) => ({
        kind: 'abilities',
        abilities,
      }));
    case 'static': {
      const costs = lowerSpellCosts(ability);
      if (costs !== null) return wrap(costs, (value) => ({ kind: 'faceCosts', costs: value }));
      return wrap(withoutX(lowerStatic(ability, ctx)), (abilities) => ({
        kind: 'abilities',
        abilities,
      }));
    }
    case 'modal':
      return wrap(lowerModalSpell(ability, ctx), (parts) => ({ kind: 'spell', parts }));
  }
}

/**
 * "Exile X target creatures, then investigate X times. Return the exiled cards to the battlefield ... at the beginning of the next end step." (issue 128, Disorder in the Court; CR 603.7c,
 * 400.7j): a delayed return of `moved` is bound as the delayed ability is created, to what the last instruction moved or made; a token made between the exile and the return (the Clues) would
 * be what it names. The delayed ability is created as the spell resolves whichever sentence says it, so it is put right after the move it is about.
 */
function hoistDelayedReturns(effects: readonly Effect[]): readonly Effect[] {
  const out = [...effects];
  for (let i = 0; i < out.length; i += 1) {
    const e = out[i];
    if (
      e?.kind !== 'delayedTrigger' ||
      e.effect.kind !== 'moveToZone' ||
      e.effect.objects.kind !== 'moved'
    ) {
      continue;
    }
    let j = i - 1;
    while (j >= 0 && (out[j]?.kind === 'createToken' || out[j]?.kind === 'createCopies')) j -= 1;
    if (j < i - 1 && j >= 0 && (out[j]?.kind === 'exile' || out[j]?.kind === 'moveToZone')) {
      out.splice(i, 1);
      out.splice(j + 1, 0, e);
    }
  }
  return out;
}

/** The text of a spell from the pieces of its lines, in order: one effect stays a bare effect. */
export function finishSpell(parts: readonly SpellParts[]): SpellText {
  const targets = parts.flatMap((p) => p.targets);
  const effects = hoistDelayedReturns(parts.flatMap((p) => p.effects));
  const x = parts.some((p) => p.x);
  // A modal spell (stage P19) is the whole text: `parseFaceText` refuses a face with other spell lines.
  const modal = parts.find((p) => p.modal !== undefined)?.modal;
  if (modal !== undefined) {
    return { modes: [...modal.modes], chooseModes: modal.chooseModes, ...(x ? { x: true } : {}) };
  }
  const [only] = effects;
  const effect: Effect =
    effects.length === 1 && only !== undefined ? only : { kind: 'sequence', effects: [...effects] };
  return {
    ...(targets.length > 0 ? { targets: [...targets] } : {}),
    effect,
    ...(x ? { x: true } : {}),
  };
}

/** Every feature reference a lowering can name: what the dimension test checks against the engine. */
export const DECLARED_NEEDS: readonly FeatureRef[] = [
  ...new Set<FeatureRef>([
    ...EFFECT_LOWERINGS.flatMap((l) => l.needs),
    ...ABILITY_NEEDS,
    ...ALTERNATIVE_COST_NEEDS,
    ...MODAL_NEEDS,
    ...MODE_COST_NEEDS,
    ...MODE_CHOICE_NEEDS,
    ...ACTIVATED_NEEDS,
    ...COST_NEEDS,
    ...SEARCH_NEEDS,
    ...TRIGGER_NEEDS,
    ...STATIC_NEEDS,
    ...ATTACHMENT_NEEDS,
    ...ANGEL_NEEDS,
    ...ARDEN_NEEDS,
    ...CLASH_DEFENDING_NEEDS,
    ...LOCKE_NEEDS,
    ...AURA_GRAVEYARD_NEEDS,
    ...LIMIT_BREAK_G1_NEEDS,
    ...COUNTER_BLITZ_G_NEEDS,
    ...LEAVES_RETURN_THIS_CARD_NEEDS,
    ...ENTERS_EMBLEM_NEEDS,
    ...COUNTER_GROUP_A_NEEDS,
    ...AVENGERS_STATICS_NEEDS,
    ...COUNTER_INTELLIGENCE_G2_NEEDS,
    ...COUNTER_INTELLIGENCE_G3_NEEDS,
    ...BERSERKER_NEEDS,
    ...OPEN_HOSTILITY_A_NEEDS,
    ...DIFFERENT_POWERS_NEEDS,
    ...VEHICLE_ANIMATE_NEEDS,
    ...DRAGON_NEEDS,
    ...TROYAN_G4_NEEDS,
    ...KORVOLD_NEEDS,
    ...COUNCIL_VOTES_NEEDS,
    ...PHASE_OUT_SOME_NEEDS,
    ...SECRET_VOTES_NEEDS,
    ...SECRET_CHOICES_NEEDS,
    ...SECRET_PLAYER_NEEDS,
    ...VOTE_PERMANENTS_NEEDS,
    ...PLAYER_CHOICES_NEEDS,
    ...FRIEND_OR_FOE_NEEDS,
    ...CHOOSE_PER_OPPONENT_COPY_NEEDS,
    ...FINALE_NEEDS,
    ...GIDEON_NEEDS,
    ...REVEAL_TOP_DUEL_NEEDS,
    ...REVEAL_PAY_LIFE_NEEDS,
    ...PLAYER_PUTS_GRAVEYARD_CARD_NEEDS,
    ...SEARCH_OPPONENT_LIBRARY_NEEDS,
    ...ELVEN_COUNCIL_REVEAL_NEEDS,
    ...LEGENDS_LEGACY_NEEDS,
    ...REVEAL_TOP_CARD_NEEDS,
    ...REVEAL_LIBRARY_TOP_NEEDS,
    ...ALEXANDER_NEEDS,
    ...PLANESWALKER_NEEDS,
    ...NATURE_BEAST_NEEDS,
    ...GUIDED_NATURE_NEEDS,
    ...THEN_MAY_RETURN_NEEDS,
    ...DESTINY_NEEDS,
    ...WIN_GAME_NEEDS,
    ...REVERSE_TURN_ORDER_NEEDS,
    ...MELD_NEEDS,
    ...EXILED_WITH_NEEDS,
    ...ADAMANTOISE_NEEDS,
    ...GRAVEYARD_UNTARGETABLE_NEEDS,
    ...CONDITION_NEEDS,
    ...SENTENCE_NEEDS,
    ...NEXT_CAST_NEEDS,
    ...COMBAT_DAMAGE_TO_PLAYER_NEEDS,
    ...COMBAT_DAMAGE_BATCH_NEEDS,
    ...AMOUNT_NEEDS,
    ...(Object.values(SELECTOR_NEEDS) as FeatureRef[]),
    'token:Treasure',
    'token:Food',
    'token:Clue',
    'token:Map',
    'token:Gingerbrute',
    'token:Tarmogoyf',
    'token:Incubator',
    'token:Lander',
    'token:Wicked Role',
    'token:Virtuous Role',
    'token:Monster Role',
    'token:Royal Role',
    'token:Sorcerer Role',
    'token:Junk',
    'token:Mutagen',
    'token:Blood',
    'token:Powerstone',
    'token:Vibranium',
    'token:custom',
    'token:copyOf',
    'token:copyExceptions',
    'token:tapped',
    // D-648: "that's attacking that opponent" (`createToken` `attacking`).
    'token:attacking',
    // Ugin, the Ineffable: "When that token leaves the battlefield, put the exiled card into your hand" (`createToken.exiledToHandWhenLeaves`).
    'token:leavesReturnsExiled',
    ...NOUN_EXTRA_NEEDS,
    'selector:colorChoice',
    // Issue 104: "search your graveyard, hand, and/or library" (the engine's `search.zones`).
    'selector:searchZones',
  ]),
];
