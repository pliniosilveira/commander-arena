/**
 * The "can the engine run it" half of validateAst (SPEC 17.2 A7, D-007). The structural checks
 * in validate.ts say an AST is well-formed; this says every node in it is in SUPPORTED_FEATURES.
 * A card that is marked `supported` but uses anything else is a bug in the card data, caught here
 * before it can reach a game.
 */
import type { CardDefinition, CardFace } from '../cards/definition';
import { LOOK_BACK_TRIGGER_KINDS, SUPPORTED_FEATURES } from './features';
import { overloadIssue } from './overload';
import type {
  Ability,
  Condition,
  Cost,
  Effect,
  ModeChoice,
  ObjectFilter,
  ObjectSelector,
  SpellMode,
  TargetSpec,
  Trigger,
} from './types';
import { kickerOnlyTargets } from './validate-cast';
import { layoutSupportIssues } from './validate-layouts';
import { type AstIssue, becomesAsEnters } from './validate-parts';

const NO_TARGETS: ReadonlyMap<string, TargetSpec> = new Map();

/** The target slots of an ability or spell by id, for the checks that need to know what they match. */
function targetMap(specs: readonly TargetSpec[] | undefined): ReadonlyMap<string, TargetSpec> {
  return new Map((specs ?? []).map((spec) => [spec.id, spec]));
}

/**
 * Whether a card the filter matches could be an Aura (CR 303.4): false when the filter names a type
 * other than enchantment, excludes enchantments, or names a subtype that is not Aura (an Aura has no
 * land or creature subtypes) or the basic supertype.
 */
function mightMatchAura(f: ObjectFilter): boolean {
  const { anyOf, ...outer } = f;
  if (anyOf !== undefined) return anyOf.some((member) => mightMatchAura({ ...outer, ...member }));
  if (f.types !== undefined && !f.types.includes('enchantment')) return false;
  if (f.notTypes?.includes('enchantment')) return false;
  if (f.subtypes !== undefined && !f.subtypes.includes('Aura')) return false;
  // D-385: "of the chosen type" is a creature type, which an Aura has no more than one that names a subtype does (CR 205.3d).
  if (f.chosenType === true) return false;
  if (f.supertypes?.includes('basic')) return false;
  return true;
}

/**
 * CR 303.4f: an Aura that enters the battlefield other than by resolving as an Aura spell has its
 * controller choose what it enchants, which the engine does not ask. So an effect that puts onto
 * the battlefield a card that could be an Aura is not implemented (docs/ROADMAP.md).
 */
function auraEntryIssue(filter: ObjectFilter | null, path: string, out: AstIssue[]): void {
  if (filter === null || !mightMatchAura(filter)) return;
  out.push({
    path,
    message:
      'putting a card that could be an Aura onto the battlefield without casting it is not implemented by the engine yet',
  });
}

/**
 * A token that is a copy of a permanent (CR 707.2) enters without the questions its original asks as
 * it enters, which the engine has no step for: an Aura chooses what to enchant (CR 303.4f). So a copy whose
 * source could be one is not implemented (the questions of a land, D-211, are asked: `rules/enter-token.ts`).
 * `filter` describes the permanent copied (a target slot, or what the trigger is
 * about); null when it cannot be known, which is refused too.
 */
function copySourceIssues(filter: ObjectFilter | null, path: string, out: AstIssue[]): void {
  if (filter === null) {
    out.push({
      path,
      message: 'a copy of a permanent the engine cannot tell the type of is not implemented yet',
    });
    return;
  }
  // D-668 (CR 303.4f): a token copy of an Aura asks what it enchants as it enters (`rules/enter-token.ts`), so a source that could be an Aura is run.
  // D-211 (CR 614.12): a token that is a copy of a land asks the questions of a shock land and of a land that reveals a card as a permanent does
  // (`rules/enter-token.ts`), so a copy whose source could be a land is run.
}

/** The filter of the cards an effect's selector names, when the selector says (a target slot, "each"). */
function selectedFilter(
  sel: ObjectSelector,
  targets: ReadonlyMap<string, TargetSpec>,
): ObjectFilter | null {
  if (sel.kind === 'each') return sel.filter;
  if (sel.kind !== 'target') return null;
  const what = targets.get(sel.id)?.what;
  return what?.kind === 'object' ? what.filter : null;
}

/**
 * The filter of the objects the latest moving effect named, for the `moved` reference after it
 * (CR 400.7j): null when that effect's selector gives none ("this").
 */
interface MovedFilter {
  current: ObjectFilter | null;
  /** The filters of the earlier `chooseObjects` instructions, by id, for a `chosen` selector after them (CR 608.2d). */
  chosen?: Map<string, ObjectFilter>;
}

function walkEffect(
  effect: Effect,
  path: string,
  out: AstIssue[],
  targets: ReadonlyMap<string, TargetSpec> = NO_TARGETS,
  moved: MovedFilter = { current: null },
  subject: ObjectFilter | null = null,
): void {
  if (!SUPPORTED_FEATURES.effectKinds.includes(effect.kind)) {
    out.push({ path, message: `effect "${effect.kind}" is not implemented by the engine yet` });
  }
  switch (effect.kind) {
    case 'repeatable':
      walkEffect(effect.effect, `${path}.effect`, out, targets, moved, subject);
      return;
    case 'sequence':
      for (const [i, e] of effect.effects.entries()) {
        walkEffect(e, `${path}.effects[${i}]`, out, targets, moved, subject);
      }
      return;
    case 'conditional':
      // CR 608.2c: the condition must be one the engine evaluates; both branches are walked.
      conditionIssues(effect.condition, `${path}.condition`, out);
      walkEffect(effect.effect, `${path}.effect`, out, targets, moved, subject);
      if (effect.else !== undefined) {
        walkEffect(effect.else, `${path}.else`, out, targets, moved, subject);
      }
      return;
    case 'may':
      // D-135: "you may [do something]": the wrapped effect is held to the same rules.
      walkEffect(effect.effect, `${path}.effect`, out, targets, moved, subject);
      return;
    case 'chooseOne':
      // D-175: each offered instruction is held to the same rules, with the targets and the moved objects of the sequence around it.
      for (const [i, option] of effect.options.entries()) {
        walkEffect(option.effect, `${path}.options[${i}].effect`, out, targets, moved, subject);
      }
      return;
    case 'reflexive':
      // D-511 (CR 603.12, 700.2b): "When you do, choose one —": each mode is walked as a mode of any modal ability.
      if (effect.modes !== undefined) walkModes(effect.modes, effect.chooseModes, path, out);
      // CR 603.12 (D-135): a triggered ability of its own: its own targets, and nothing carried over from the sequence.
      walkEffect(
        effect.effect,
        `${path}.effect`,
        out,
        targetMap(effect.targets),
        { current: null },
        null,
      );
      return;
    case 'mayCast': {
      // D-135: the permission is for a card in the graveyard (`runMayCast` skips any other).
      // Mission Briefing (CR 608.2d, 601.2): "choose an instant or sorcery card in your graveyard. You may cast it this turn": a card chosen as the effect resolves, not targeted.
      const filter =
        effect.objects.kind === 'choose'
          ? effect.objects.filter
          : selectedFilter(effect.objects, targets);
      // Lorehold group 2 (CR 607.2a): `from: 'exile'` is for a card the permanent exiled with its linked ability, which only `exiledWithSource` names.
      if (effect.from === 'exile') {
        if (filter?.zone !== 'exile' || filter.exiledWithSource !== true) {
          out.push({
            path: `${path}.objects`,
            message:
              "a cast permission from exile is for a card exiled with this permanent: the target says zone 'exile' and exiledWithSource",
          });
        }
        return;
      }
      // Hildibrand Manderville (CR 603.10a): the card the dying permanent became names itself; it is in the graveyard when the ability resolves or the permission is not given.
      if (
        effect.adventure === true &&
        (effect.objects.kind === 'thisCard' || effect.objects.kind === 'triggerCard')
      ) {
        return;
      }
      // Skyclave Shade (CR 113.6b): the card itself, in the graveyard its triggered ability works from; it is there when the ability resolves or the permission is not given.
      if (effect.objects.kind === 'this') return;
      const zone = filter?.zone;
      if (zone !== 'graveyard') {
        out.push({
          path: `${path}.objects`,
          message:
            'a cast permission is for a card in a graveyard: the target says zone "graveyard"',
        });
      }
      return;
    }
    case 'changeTarget': {
      // CR 115.7a, 115.9a (D-181): the engine changes the one target of a spell or ability on the stack; a slot that could name a spell with
      // several targets would change them in a way (CR 115.7a: all or none) it does not run.
      const filter =
        effect.object.kind === 'target'
          ? selectedFilter({ kind: 'target', id: effect.object.id }, targets)
          : null;
      if (filter?.zone !== 'stack' || (effect.to === undefined && filter.singleTarget !== true)) {
        out.push({
          path: `${path}.object`,
          message:
            'changing a target is run for a target spell or ability on the stack with a single target (singleTarget)',
        });
      }
      return;
    }
    case 'exile':
    case 'destroy':
      moved.current = selectedFilter(effect.objects, targets);
      return;
    case 'moveToZone': {
      // "It" (a `moved` reference) is whatever the effect before it named: a card that could be an
      // Aura cannot be put back onto the battlefield (CR 303.4f), whichever way it is named.
      const named =
        effect.objects.kind === 'moved'
          ? moved.current
          : effect.objects.kind === 'choose'
            ? effect.objects.filter
            : selectedFilter(effect.objects, targets);
      // D-149: an Aura card named by a target, `moved`, `each` or the like chooses what it enchants as it enters (CR 303.4f: `rules/aura-entry.ts`);
      // one picked by a `choose` selector from a card zone does too (issue 103: `runChooseMove`); a `choose` among permanents is not a move to the battlefield.
      if (
        effect.to === 'battlefield' &&
        effect.objects.kind === 'choose' &&
        !['hand', 'graveyard', 'exile', 'command'].includes(effect.objects.filter.zone ?? '')
      ) {
        auraEntryIssue(named, `${path}.objects`, out);
      }
      moved.current = named;
      return;
    }
    case 'addMana':
      // A resolving spell or ability has no way to ask which color: only a mana
      // ability (CR 605.3b) lets the player choose, so choices are not run in an `addMana` effect.
      if (effect.mana.kind !== 'fixed') {
        out.push({
          path: `${path}.mana`,
          message: `a spell or ability effect adding "${effect.mana.kind}" mana is not implemented by the engine yet`,
        });
      }
      return;
    case 'search':
      for (const [i, d] of effect.destinations.entries()) {
        if (!SUPPORTED_FEATURES.searchDestinationKinds.includes(d.zone)) {
          out.push({
            path: `${path}.destinations[${i}]`,
            message: `putting a searched card into "${d.zone}" is not implemented by the engine yet`,
          });
        }
        // CR 303.4f: a card found that is an Aura chooses what it enchants as it enters, whatever the search looks for (`withAuraEntries` in `rules/search.ts`); with no
        // permanent it could enchant it stays in the library (CR 303.4g).
      }
      return;
    case 'revealUntil':
      // CR 303.4f (Reality Scramble): an Aura found chooses what it enchants as it enters (`withAuraEntries` in `rules/reveal-until.ts`); it is "it" afterwards (D-145).
      moved.current = effect.filter;
      return;
    case 'lookAtTop':
      // CR 303.4f (D-230): an Aura taken onto the battlefield chooses what it enchants (`withAuraEntries` in `rules/look-take.ts`).
      return;
    case 'counterUnlessPays':
      // CR 702.21a: mana, life and discarding cards, no X (rules/pay-unless.ts, D-095).
      activationCostIssues(effect.cost, `${path}.cost`, out, ['mana', 'payLife', 'discard']);
      return;
    case 'payAnyAmount':
      // D-257: "If you do, draw X cards": held to the same rules as any effect (a reflexive ability's was not walked before and still is not).
      if (effect.ifPaid !== undefined) {
        walkEffect(effect.ifPaid, `${path}.then`, out, targets, moved, subject);
      }
      return;
    case 'payTogether':
      walkEffect(effect.after, `${path}.after`, out, targets, moved, subject);
      return;
    case 'mayPay':
      // CR 702.101a (D-120): paid as Ward's cost is (rules/pay-unless.ts): mana, life and (Lorehold group 1, "you may pay {1} and discard a card") discarding cards, no X.
      // D-364: the life may be an amount, worked out as the instruction resolves (`rules/life-amounts.ts`).
      activationCostIssues(
        effect.cost,
        `${path}.cost`,
        out,
        [
          'mana',
          'payLife',
          'discard',
          'energy',
          'energyAmount',
          'sacrifice',
          'putOpponentExileInGraveyard',
        ],
        false,
        true,
      );
      mayPaySacrificeIssues(effect.cost, `${path}.cost`, out);
      // Ulamog's Nullifier (CR 608.2d): `rules/pay-unless.ts` puts the cards of exile after the life and the energy and before the mana; not beside a sacrifice or a discard,
      // which it asks about at another stage.
      if (
        effect.cost.some((c) => c.kind === 'putOpponentExileInGraveyard') &&
        effect.cost.filter(
          (c) =>
            c.kind === 'putOpponentExileInGraveyard' ||
            c.kind === 'sacrifice' ||
            c.kind === 'discard',
        ).length > 1
      ) {
        out.push({
          path: `${path}.cost`,
          message:
            'cards of exile put into a graveyard for a "you may" are one cost, not combined with another of them, a sacrifice or a discard',
        });
      }
      // The cards are discarded as Ward's discard is (rules/pay-unless.ts): any cards of the hand, no filter and no name.
      effect.cost.forEach((c, i) => {
        if (c.kind === 'discard' && (c.filter !== undefined || c.named !== undefined)) {
          out.push({
            path: `${path}.cost[${i}]`,
            message:
              'a discard in the payment of a "you may pay" takes any cards: no filter, no name',
          });
        }
      });
      walkEffect(effect.effect, `${path}.effect`, out, targets, moved, subject);
      if (effect.otherwise !== undefined) {
        walkEffect(effect.otherwise, `${path}.otherwise`, out, targets, moved, subject);
      }
      return;
    case 'regenerate':
      // CR 701.19a, 514.2: the shield ends with the turn.
      if (!SUPPORTED_FEATURES.durationKinds.includes(effect.duration)) {
        out.push({
          path: `${path}.duration`,
          message: `duration "${effect.duration}" is not implemented by the engine yet`,
        });
      }
      return;
    case 'cumulativeUpkeep':
      // CR 702.24a (D-127): paid as `unlessPays` pays: mana, life and discarding cards, no X.
      activationCostIssues(effect.cost, `${path}.cost`, out, ['mana', 'payLife', 'discard']);
      return;
    case 'unlessPays':
      // CR 118.12a: paid as Ward's cost is (rules/pay-unless.ts), and, D-209, with energy; what happens when it is not is any effect.
      // CR 107.3 (Champions of Minas Tirith): with `xIsHandSize` the {X} of the mana cost is a number of cards, worked out as the player is asked.
      // Satya, Aetherflux Genius (CR 107.14, 608.2c): an amount of energy is worked out as the instruction resolves, as a `mayPay`'s is.
      activationCostIssues(
        effect.cost,
        `${path}.cost`,
        out,
        ['mana', 'payLife', 'discard', 'energy', 'energyAmount', 'sacrifice'],
        effect.xIsHandSize === true ||
          effect.xIsCount !== undefined ||
          effect.xAmount !== undefined,
      );
      // CR 701.21a, 118.12a (Gitrog Monster): "unless you sacrifice a land" is paid as Ward—Sacrifice is.
      unlessSacrificeIssues(effect.cost, `${path}.cost`, out);
      (effect.orCosts ?? []).forEach((alt, i) => {
        activationCostIssues(alt, `${path}.orCosts[${i}]`, out, [
          'mana',
          'payLife',
          'discard',
          'energy',
          'energyAmount',
          'sacrifice',
        ]);
        unlessSacrificeIssues(alt, `${path}.orCosts[${i}]`, out);
      });
      walkEffect(effect.effect, `${path}.effect`, out, targets, moved, subject);
      return;
    case 'becomeCopy':
      // CR 611.2a: only "until end of turn" has an end the engine runs (CR 514.2). The source must
      // be a permanent on the battlefield (a copy of an Aura or a land is a copy effect on an
      // object that already entered, so nothing is asked, unlike a token).
      // D-642 (CR 611.2a, 707.2): and no end at all (`permanent`): "each other token you control becomes a copy of that token" is a layer 1 copy effect that lasts as long as the
      // permanent does.
      if (
        effect.duration !== 'permanent' &&
        !SUPPORTED_FEATURES.durationKinds.includes(effect.duration)
      ) {
        out.push({
          path: `${path}.duration`,
          message: `duration "${effect.duration}" is not implemented by the engine yet`,
        });
      }
      if (effect.of.kind === 'target') {
        const zone = selectedFilter(effect.of, targets)?.zone;
        // A card of a graveyard is copied as it is there (CR 707.2, D-232: the engine copies the copiable values of a card in any zone): "becomes a copy of target creature card in your graveyard".
        if (zone !== undefined && zone !== 'battlefield' && zone !== 'graveyard') {
          out.push({
            path: `${path}.of`,
            message:
              'only a permanent on the battlefield or a card in a graveyard can be copied by becoming a copy',
          });
        }
      }
      return;
    case 'modifyPt':
    case 'setPt':
    case 'switchPt':
    case 'loseAllAbilities':
    case 'setTypes':
    case 'setColors':
    case 'changeText':
    case 'grantKeyword':
    case 'restrict':
      // CR 611.2a: only "until end of turn" has an end the engine runs (CR 514.2); a `restrict` also runs "for as long as you control this" (D-196).
      // D-230: and no end at all (`permanent`, CR 611.2a) for what an effect gives a permanent it put onto the battlefield: a base power and toughness, types, a keyword.
      if (
        effect.duration === 'permanent' &&
        (effect.kind === 'setPt' ||
          effect.kind === 'setTypes' ||
          // CR 611.2a, 612.1 (New Blood): the text change has no end.
          effect.kind === 'changeText' ||
          effect.kind === 'grantKeyword' ||
          // CR 613.1f, 611.2a: "Target creature becomes a Treasure artifact ... and loses all other card types and abilities" (Vraska, Betrayal's Sting): no end, a layer 6 loss.
          effect.kind === 'loseAllAbilities' ||
          // Vronos, Masked Inquisitor (CR 509.1b, 611.2a): "gains ... 'This creature can't be blocked.'" with no end.
          (effect.kind === 'restrict' && effect.restriction === 'cantBeBlocked') ||
          // Issue 159: "It's a black Zombie in addition to its other colors and types" (a Zombie from a graveyard keeps being one); The Master, Transcendent (CR 105.3, 613.1e):
          // "It's a green Mutant with base power and toughness 3/3" replaces the colors for good.
          effect.kind === 'setColors')
      ) {
        return;
      }
      if (!SUPPORTED_FEATURES.durationKinds.includes(effect.duration)) {
        out.push({
          path: `${path}.duration`,
          message: `duration "${effect.duration}" is not implemented by the engine yet`,
        });
      }
      return;
    case 'sacrifice':
      if (!SUPPORTED_FEATURES.sacrificeSelectors.includes(effect.objects.kind as never)) {
        out.push({
          path: `${path}.objects`,
          message: `sacrificing "${effect.objects.kind}" is not implemented by the engine yet`,
        });
      }
      return;
    case 'chooseObjects':
      // CR 608.2d: what a `chosen` selector after it may name is what this filter matches.
      moved.chosen = new Map([...(moved.chosen ?? []), [effect.id, effect.filter]]);
      return;
    case 'createCopies':
      // Shredder, Shadow Master: the copies of the attacking creature itself, which is a creature (never an Aura or a land).
      if (effect.objects.kind === 'this') return;
      // D-213: the copies of a group; a source that could be an Aura asks a question the token has no step for (CR 303.4f).
      copySourceIssues(
        effect.objects.kind === 'chosen'
          ? (moved.chosen?.get(effect.objects.id) ?? null)
          : selectedFilter(effect.objects, targets),
        `${path}.objects`,
        out,
      );
      return;
    case 'createToken': {
      const token = effect.token;
      if (token.kind === 'preset') {
        if (!SUPPORTED_FEATURES.tokenPresets.includes(token.preset)) {
          out.push({
            path: `${path}.token`,
            message: `the ${token.preset} token is not implemented by the engine yet`,
          });
        }
        return;
      }
      if (token.kind === 'copyOf') {
        if (!SUPPORTED_FEATURES.tokenKinds.includes('copyOf')) {
          out.push({ path: `${path}.token`, message: 'a token copy is not implemented yet' });
        } else if (
          (token.setPt !== undefined ||
            token.setColors !== undefined ||
            token.addColors !== undefined ||
            token.setCreatureTypes !== undefined ||
            token.setTypes !== undefined ||
            token.noManaCost !== undefined) &&
          !SUPPORTED_FEATURES.tokenKinds.includes('copyExceptions')
        ) {
          out.push({
            path: `${path}.token`,
            message: 'a token copy with exceptions of characteristics is not implemented yet',
          });
        } else if (token.object.kind === 'target') {
          copySourceIssues(selectedFilter(token.object, targets), `${path}.token.object`, out);
        } else if (token.object.kind === 'triggerSubject') {
          copySourceIssues(subject, `${path}.token.object`, out);
        }
        // `this` is checked against the card it sits on (`copiesThisIssues`).
        return;
      }
      const def = token.definition;
      for (const type of def.types) {
        if (!SUPPORTED_FEATURES.tokenTypes.includes(type)) {
          out.push({
            path: `${path}.token.definition.types`,
            message: `a ${type} token is not implemented by the engine yet`,
          });
        }
      }
      for (const [i, a] of def.abilities.entries()) {
        walkAbility(
          a,
          `${path}.token.definition.abilities[${i}]`,
          out,
          'token',
          effect.attachTo !== undefined,
        );
        if (a.kind === 'static' && 'subject' in a.static && a.static.subject.kind === 'attached') {
          // CR 303.4, 301.5: what an Equipment or an Aura (Preston Garvey's Settlement token) gives to the permanent it is attached to.
          if (!def.subtypes.includes('Equipment') && !def.subtypes.includes('Aura')) {
            out.push({
              path: `${path}.token.definition.abilities[${i}]`,
              message: 'only an Equipment or an Aura token can have an "attached" static ability',
            });
          }
        }
      }
      return;
    }
    default:
      return;
  }
}

/**
 * A symbol of a mana ability's cost the planner can plan: generic ({1}), one color ({U}, {C}) or a
 * hybrid symbol ({R/W}, {C/W}, {2/W}; CR 107.4e, D-099).
 */
const PLAIN_COST_SYMBOL = /^(0|[1-9][0-9]*|[WUBRGC]|[WUBRG]\/[WUBRG]|C\/[WUBRG]|2\/[WUBRG])$/;

function conditionIssues(c: Condition, path: string, out: AstIssue[]): void {
  if (!SUPPORTED_FEATURES.conditionKinds.includes(c.kind)) {
    out.push({ path, message: `condition "${c.kind}" is not implemented by the engine yet` });
    return;
  }
  switch (c.kind) {
    case 'and':
    case 'or':
      for (const [i, t] of c.terms.entries()) conditionIssues(t, `${path}.terms[${i}]`, out);
      return;
    case 'not':
      conditionIssues(c.term, `${path}.term`, out);
      return;
    default:
      return;
  }
}

/** Whether the condition reads the battlefield (counts permanents), at any depth. */
function conditionCountsPermanents(c: Condition): boolean {
  switch (c.kind) {
    case 'controlsAtLeast':
    case 'opponentControlsAtLeast':
    case 'opponentControlsNone':
    case 'controlsGreatest':
    case 'controlCommander':
      return true;
    case 'and':
    case 'or':
      return c.terms.some(conditionCountsPermanents);
    case 'not':
      return conditionCountsPermanents(c.term);
    default:
      return false;
  }
}

/**
 * Issues for the costs of an activated ability or of Cycling (CR 602.1, 702.29a): each kind must be
 * in `costKinds` (and in `allowed` when the caller narrows it). An {X} in a mana cost is announced
 * (CR 602.2b, D-103) only for the ability itself (`allowX`), not for a keyword's cost.
 */
function activationCostIssues(
  costs: readonly Cost[],
  path: string,
  out: AstIssue[],
  allowed?: readonly Cost['kind'][],
  allowX = false,
  /** D-135: the life paid may be an amount that reads the game: only the cost of an activated ability has it worked out. */
  allowLifeAmount = false,
): void {
  const sacrifices = costs.filter((c) => c.kind === 'sacrifice').length;
  const discards = costs.filter((c) => c.kind === 'discard').length;
  const tapping = costs.filter((c) => c.kind === 'tapCreatures').length;
  const tappingPermanents = costs.filter((c) => c.kind === 'tapPermanents').length;
  if (
    tappingPermanents > 1 ||
    (tappingPermanents === 1 && costs.some((c) => c.kind === 'tapCreatures'))
  ) {
    // `breakDown` (rules/activate-costs.ts) pays the permanents to tap before the mana, the sacrifice and the discard (D-625: next to a mana
    // cost too, the player chooses them before paying the mana); it has no place for a second one or for a crew cost.
    out.push({
      path,
      message:
        'a cost that taps untapped permanents combined with another one or a creature-tapping cost is not implemented by the engine yet',
    });
  }
  if (
    tapping > 1 ||
    (tapping === 1 &&
      costs.some((c) => c.kind === 'mana' || c.kind === 'sacrifice' || c.kind === 'discard'))
  ) {
    // `breakDown` (rules/activate-costs.ts) pays a crew cost alone: the creatures are chosen after
    // the other costs, and nothing promises they are still untapped or not spent on mana.
    out.push({
      path,
      message:
        'a creature-tapping cost combined with another creature-tapping, mana, sacrifice or discard cost is not implemented by the engine yet',
    });
  }
  if (
    costs.filter((c) => c.kind === 'blight').length > 1 ||
    (costs.some((c) => c.kind === 'blight') && costs.some((c) => c.kind === 'tapCreatures'))
  ) {
    // D-407: `breakDown` pays one blight cost, of N counters, and not with a crew cost (the creatures are chosen after the other costs).
    out.push({
      path,
      message:
        'more than one blight cost, or one with a creature-tapping cost, is not implemented by the engine yet',
    });
  }
  if (
    allowed?.includes('putOpponentExileInGraveyard') !== true &&
    costs.some((c) => c.kind === 'putOpponentExileInGraveyard' && (c.count ?? 1) !== 1)
  ) {
    // Ulamog's Nullifier (CR 608.2d): `breakDown` (rules/activate-costs.ts) puts one card; two or more are paid only by `rules/pay-unless.ts`, for a "you may".
    out.push({
      path,
      message:
        'putting more than one card an opponent owns from exile into a graveyard is run only in the cost of a "you may"',
    });
  }
  if (costs.some((c) => c.kind === 'blight' && c.optional === true)) {
    // CR 118.8: "you may blight 1" is the optional additional cost of a spell (`CardFace.additionalCosts`); no ability's cost is optional.
    out.push({
      path,
      message: 'an optional blight is run only as an additional cost to cast a spell',
    });
  }
  if (costs.some((c) => c.kind === 'collectEvidence')) {
    // CR 701.59a, 118.8: "you may collect evidence 8" is the optional additional cost of a spell (`CardFace.additionalCosts`); no ability's cost is run.
    out.push({
      path,
      message: 'collect evidence is run only as an additional cost to cast a spell',
    });
  }
  if (costs.some((c) => c.kind === 'removeCountersReduction')) {
    // CR 118.8, 601.2f: "you may remove any number of +1/+1 counters ... costs {2} less" is the optional additional cost of a spell (`CardFace.additionalCosts`); no ability's cost is run.
    out.push({
      path,
      message:
        "removing counters to lower a spell's cost is run only as an additional cost to cast a spell",
    });
  }
  if (costs.some((c) => c.kind === 'waterbend' && c.optional === true)) {
    // CR 118.8: "you may waterbend {6}" is the optional additional cost of a spell (`CardFace.additionalCosts`); no ability's cost is optional.
    out.push({
      path,
      message: 'an optional waterbend is run only as an additional cost to cast a spell',
    });
  }
  if (
    costs.filter((c) => c.kind === 'waterbend').length > 1 ||
    (costs.some((c) => c.kind === 'waterbend') &&
      costs.some(
        (c) =>
          c.kind === 'tapCreatures' ||
          c.kind === 'tapPermanents' ||
          c.kind === 'untapPermanents' ||
          (c.kind === 'removeCounters' &&
            (c.among !== undefined || c.counter === undefined || c.fromOne === true)),
      ))
  ) {
    // CR 701.67a: `breakDown` pays one waterbend cost, its permanents chosen before the mana, with no order next to the other costs that choose permanents to tap.
    out.push({
      path,
      message:
        'more than one waterbend cost, or one with a cost that taps other permanents, is not implemented by the engine yet',
    });
  }
  if (
    allowed?.includes('blight') === true &&
    costs.some((c) => c.kind === 'blight') &&
    costs.length > 1
  ) {
    // CR 702.21a, 701.68a: `rules/pay-unless.ts` pays a blight as the only cost of the ability.
    out.push({
      path,
      message:
        'a blight cost of Ward is the only cost of the ability: it is not combined with another',
    });
  }
  if (
    costs.filter((c) => c.kind === 'untapPermanents').length > 1 ||
    (costs.some((c) => c.kind === 'untapPermanents') &&
      costs.some(
        (c) => c.kind === 'tapCreatures' || c.kind === 'tapPermanents' || c.kind === 'blight',
      ))
  ) {
    // CR 701.26b: `breakDown` pays one untap cost, after the mana, and has no order for it next to a crew cost, a cost that taps permanents or a blight.
    out.push({
      path,
      message:
        'more than one untap cost, or one with a creature-tapping or blight cost, is not implemented by the engine yet',
    });
  }
  const removingAmong = costs.filter(
    (c) =>
      c.kind === 'removeCounters' &&
      (c.among !== undefined || c.counter === undefined || c.countX === true || c.fromOne === true),
  );
  if (
    removingAmong.length > 1 ||
    (removingAmong.length === 1 &&
      costs.some(
        (c) =>
          c.kind === 'tapCreatures' ||
          c.kind === 'untapPermanents' ||
          c.kind === 'blight' ||
          c.kind === 'loyalty',
      ))
  ) {
    // Federation Fleet group D: `breakDown` pays one such cost, and has no order for it next to a crew cost, an untap cost, a blight or a loyalty cost.
    out.push({
      path,
      message:
        'more than one "remove counters from among" cost, or one with a crew, untap, blight or loyalty cost, is not implemented by the engine yet',
    });
  }
  if (sacrifices > 1) {
    // `breakDown` (rules/activate-costs.ts) pays one sacrifice; an ability with two is never offered.
    out.push({
      path,
      message: 'more than one sacrifice cost is not implemented by the engine yet',
    });
  }
  if (discards > 1) {
    // `breakDown` (rules/activate-costs.ts) pays one discard cost, of N cards.
    out.push({ path, message: 'more than one discard cost is not implemented by the engine yet' });
  }
  if (costs.filter((c) => c.kind === 'returnToHand' || c.kind === 'exilePermanent').length > 1) {
    // `breakDown` pays one return cost (D-139), of N permanents.
    out.push({
      path,
      message:
        'more than one cost that returns permanents to hand is not implemented by the engine yet',
    });
  }
  for (const [i, c] of costs.entries()) {
    if (
      !SUPPORTED_FEATURES.costKinds.includes(c.kind) ||
      allowed?.includes(c.kind) === false ||
      // D-386: "discard X cards" is an additional cost of a spell; an activated ability does not announce one.
      c.kind === 'discardX' ||
      // Issue 105: an amount of energy worked out as an offer is made belongs to a `mayPay` only.
      (c.kind === 'energyAmount' && allowed?.includes('energyAmount') !== true) ||
      // Issue 114 (CR 107.3a, 602.2b): "Pay X {E}" announces its X as an ordinary activated ability is activated (`allowed` is left out for that cost only).
      (c.kind === 'energy' && c.countX === true && allowed !== undefined)
    ) {
      out.push({
        path: `${path}[${i}]`,
        message: `cost "${c.kind}" is not implemented by the engine yet`,
      });
    } else if (c.kind === 'mana' && c.symbols.includes('X') && !allowX) {
      out.push({
        path: `${path}[${i}]`,
        message: 'X in the cost of a keyword is not implemented by the engine yet',
      });
    } else if (c.kind === 'mana' && c.onlyChosenColor === true && !allowX) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'spending only mana of the chosen color is run only for the mana cost of an activated ability',
      });
    } else if (c.kind === 'payLife' && typeof c.amount !== 'number' && !allowLifeAmount) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'life paid by an amount (equal to a count) is run only as the cost of an activated ability',
      });
    }
  }
}

/**
 * CR 702.21a, 701.21a: "Ward—Sacrifice a legendary artifact or legendary creature." is paid as the ward ability resolves (`rules/pay-unless.ts`): the payer chooses `count` permanents they
 * control that match, nothing else is paid with it. Not run: the source itself (the payer does not control the ward permanent), X, any number, several different permanents.
 */
function unlessSacrificeIssues(costs: readonly Cost[], path: string, out: AstIssue[]): void {
  for (const [i, c] of costs.entries()) {
    if (c.kind !== 'sacrifice') continue;
    // Enchanter's Bane (CR 701.21a): "unless that player sacrifices it", the permanent a target named; `validateCard` allows it only in an `unlessPays`.
    if (
      ('kind' in c.what && c.what.kind !== 'target') ||
      c.countX !== undefined ||
      c.anyNumber !== undefined ||
      c.differentNames !== undefined ||
      c.alongside !== undefined
    ) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'a sacrifice of Ward is a number of permanents the payer controls that match a filter: not the permanent itself, X, any number or several different kinds',
      });
    } else if (costs.length > 1) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'a sacrifice cost of Ward is the only cost of the ability: it is not combined with another',
      });
    }
  }
}

/**
 * CR 701.21a, 118.3 (issue 128, Killer Service: "you may pay {2} and sacrifice a token."): the sacrifice of a "you may pay" is paid as Ward's is (`rules/pay-unless.ts`): the payer chooses
 * `count` permanents they control that match a filter, after the life and the energy and before the mana. Not run: the source itself, a target, X, any number, several different kinds,
 * a second sacrifice, or discarding cards in the same payment (the discard is asked after the cards are chosen only for a payment with no sacrifice).
 */
function mayPaySacrificeIssues(costs: readonly Cost[], path: string, out: AstIssue[]): void {
  const sacrifices = costs.filter((c) => c.kind === 'sacrifice').length;
  for (const [i, c] of costs.entries()) {
    if (c.kind !== 'sacrifice') continue;
    // Canoptek Wraith (CR 701.21a): "you may pay {3} and sacrifice it": the permanent the ability belongs to is the one permanent sacrificed.
    if (
      ('kind' in c.what && c.what.kind !== 'this') ||
      c.countX !== undefined ||
      c.anyNumber !== undefined ||
      c.differentNames !== undefined ||
      c.alongside !== undefined
    ) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'a sacrifice in the payment of a "you may pay" is a number of permanents the payer controls that match a filter: not the permanent itself, a target, X, any number or several different kinds',
      });
    } else if (sacrifices > 1 || costs.some((x) => x.kind === 'discard')) {
      out.push({
        path: `${path}[${i}]`,
        message:
          'a sacrifice in the payment of a "you may pay" is not combined with a second sacrifice or with a discard',
      });
    }
  }
}

/** Whether the filter, or one of its `anyOf` members, compares power or toughness (D-111). */
function filterComparesPt(f: ObjectFilter): boolean {
  return (
    f.power !== undefined || f.toughness !== undefined || (f.anyOf?.some(filterComparesPt) ?? false)
  );
}

/**
 * The permanents the `triggerSubject` of a trigger can be, as a filter: what the trigger names, a
 * land for landfall, any permanent for "whenever you sacrifice a permanent". Null when it is the
 * permanent the ability sits on (`this`, checked against its card) or not a permanent (a spell, a
 * step), where the question does not arise.
 */
function triggerSubjectFilter(t: Trigger): ObjectFilter | null {
  switch (t.kind) {
    case 'entersBattlefield':
    case 'dies':
    case 'destroyedByEffect':
    case 'attacks':
    case 'becomesTapped':
    case 'becomesUntapped':
    case 'becomesMonstrous':
    case 'becomesRenowned':
    case 'transforms':
    case 'mutates':
    case 'finalChapterResolves':
    case 'explores':
    case 'fights':
    case 'connives':
    case 'evolves':
    case 'turnedFaceUp':
    case 'blocks':
    case 'becomesBlocked':
    case 'becomesUnblocked':
    case 'becomesBlockedBy':
    case 'dealsCombatDamage':
    case 'dealsDamage':
    case 'leavesBattlefield':
      return 'kind' in t.what ? null : t.what;
    case 'landfall':
      return { types: ['land'] };
    case 'permanentSacrificed':
      return t.filter ?? {};
    case 'discarded':
      // D-383: the card discarded, as the filter of the trigger says ("a creature card"); with none it could be anything, an Aura card included.
      return t.filter ?? {};
    case 'tapsForMana':
      return t.what;
    default:
      return null;
  }
}

/** Whether the trigger is about the permanent the ability sits on ("when this creature dies"): its `triggerSubject` is that card, checked by `copiesThisIssues`. */
function triggersOnThis(t: Trigger): boolean {
  return 'what' in t && typeof t.what === 'object' && 'kind' in t.what && t.what.kind === 'this';
}

/**
 * The modes of a modal spell or ability (CR 700.2, D-114): each mode is a small spell, walked with its own
 * targets, and the condition that widens how many may be chosen must be one the engine evaluates.
 */
function walkModes(
  modes: readonly SpellMode[],
  choose: ModeChoice | undefined,
  path: string,
  out: AstIssue[],
  subject: ObjectFilter | null = null,
): void {
  if (choose?.maxIf !== undefined) {
    conditionIssues(choose.maxIf.condition, `${path}.chooseModes.maxIf.condition`, out);
  }
  for (const [i, mode] of modes.entries()) {
    walkEffect(
      mode.effect,
      `${path}.modes[${i}].effect`,
      out,
      targetMap(mode.targets),
      { current: null },
      subject,
    );
  }
}

/** `owner` is where the ability sits: a token cannot ask a question as it enters (see below). */
function walkAbility(
  a: Ability,
  path: string,
  out: AstIssue[],
  owner: 'card' | 'token' = 'card',
  /** An Aura token the effect creates attached to a target (`createToken.attachTo`, CR 303.4f): its enchant ability is the one it is attached by. */
  attachedAura = false,
): void {
  if (!SUPPORTED_FEATURES.abilityKinds.includes(a.kind)) {
    out.push({ path, message: `ability kind "${a.kind}" is not implemented by the engine yet` });
    return;
  }
  switch (a.kind) {
    case 'mana':
      if (!SUPPORTED_FEATURES.manaProductionKinds.includes(a.production.kind)) {
        out.push({
          path: `${path}.production`,
          message: `mana production "${a.production.kind}" is not implemented by the engine yet`,
        });
      }
      for (const [i, c] of a.cost.entries()) {
        // CR 118.3: "Discard your hand" is the one discard a mana ability pays (`ability:manaDiscardHand`).
        if (c.kind === 'discard' && c.hand === true) continue;
        // CR 118.3, 701.9: the other discard is of one card of the hand, any card (no filter, name or mana value).
        if (
          c.kind === 'discard' &&
          (c.count !== 1 || Object.keys(c).some((k) => k !== 'kind' && k !== 'count'))
        ) {
          out.push({
            path: `${path}.cost[${i}]`,
            message: 'a mana ability discards one card of the hand, any card',
          });
          continue;
        }
        if (!SUPPORTED_FEATURES.manaAbilityCostKinds.includes(c.kind)) {
          out.push({
            path: `${path}.cost[${i}]`,
            message: `mana ability cost "${c.kind}" is not implemented by the engine yet`,
          });
        } else if (c.kind === 'sacrifice' && !('kind' in c.what) && c.what.zone !== undefined) {
          // CR 701.21a (D-216): the permanent itself, or a permanent of a kind the controller has ("Sacrifice a Spirit"); the filter is read on the battlefield.
          out.push({
            path: `${path}.cost[${i}]`,
            message:
              'a mana ability sacrifices a permanent of the battlefield: no zone in the filter',
          });
        } else if (
          c.kind === 'sacrifice' &&
          (c.alongside !== undefined || c.differentNames !== undefined)
        ) {
          // CR 701.21a: the payment planner of a mana ability sacrifices one permanent; a cost of several different permanents is the cost of an ordinary activated ability.
          out.push({
            path: `${path}.cost[${i}]`,
            message:
              'a mana ability sacrifices one permanent: a sacrifice of several different permanents is not implemented by the engine yet',
          });
        } else if (c.kind === 'payLife' && typeof c.amount !== 'number') {
          // D-135: the life of a mana ability is a number (the payment planner reads it before anything resolves).
          out.push({
            path: `${path}.cost[${i}]`,
            message: 'a mana ability pays a fixed amount of life in this engine',
          });
        } else if (c.kind === 'mana' && !c.symbols.every((s) => PLAIN_COST_SYMBOL.test(s))) {
          // The planner pays an activation cost from generic, colored and hybrid mana: no X,
          // Phyrexian or snow.
          out.push({
            path: `${path}.cost[${i}]`,
            message:
              'a mana ability may cost only generic, single-color or hybrid mana in this engine',
          });
        }
      }
      if (a.activateOnlyIf !== undefined) {
        conditionIssues(a.activateOnlyIf, `${path}.activateOnlyIf`, out);
      }
      for (const [i, e] of (a.also ?? []).entries()) {
        const allowed =
          a.production.kind === 'byEffects'
            ? [
                ...SUPPORTED_FEATURES.manaAbilityAlsoKinds,
                ...SUPPORTED_FEATURES.manaByEffectsAlsoKinds,
              ]
            : SUPPORTED_FEATURES.manaAbilityAlsoKinds;
        if (!allowed.includes(e.kind)) {
          out.push({
            path: `${path}.also[${i}]`,
            message: `effect "${e.kind}" on a mana ability is not implemented by the engine yet`,
          });
        } else if (e.kind === 'conditional') {
          conditionIssues(e.condition, `${path}.also[${i}].condition`, out);
        }
      }
      return;
    case 'static':
      if (!SUPPORTED_FEATURES.staticKinds.includes(a.static.kind)) {
        out.push({
          path: `${path}.static`,
          message: `static effect "${a.static.kind}" is not implemented by the engine yet`,
        });
      } else if (
        'subject' in a.static &&
        !SUPPORTED_FEATURES.staticSubjectKinds.includes(a.static.subject.kind)
      ) {
        out.push({
          path: `${path}.static.subject`,
          message: `static subject "${a.static.subject.kind}" is not implemented by the engine yet`,
        });
      } else if (
        a.static.kind !== 'modifyPt' &&
        // D-133: a restriction is read where the rule acts, after the layers, so its subject may compare power.
        a.static.kind !== 'restriction' &&
        // CR 509.1b, 613.11 (Sidar Kondo of Jamuraa: "can't block creatures with power 2 or less"): a limit on who may block, read where blockers are declared; the subject is
        // matched after the layers that change power, as a restriction's is (`derive-statics.ts`).
        a.static.kind !== 'cantBeBlockedBy' &&
        a.static.kind !== 'mustBeBlockedBy' &&
        a.static.kind !== 'cantBlockCreatures' &&
        // CR 603.2d (Delney, Streetwise Lookout: "a creature you control with power 2 or less"): the doubling is read as the ability triggers, from the source as it is then (or as it
        // last was, CR 603.10a), after every layer (`trigger-doubling.ts`); it changes no characteristic, so CR 613.8 has nothing to settle.
        a.static.kind !== 'doubleTriggers' &&
        'subject' in a.static &&
        a.static.subject.kind === 'filter' &&
        filterComparesPt(a.static.subject.filter)
      ) {
        // D-111: only a "+N/+N" effect (layer 7c) reads power or toughness; a keyword or ability granted in
        // layer 6 would have to decide before the layers that set them, which CR 613.8 settles only
        // case by case.
        out.push({
          path: `${path}.static.subject`,
          message: `a power or toughness comparison in the subject of a "${a.static.kind}" static ability is not implemented by the engine yet (CR 613.8)`,
        });
      } else if (a.static.kind === 'grantAbility') {
        // D-099: the ability a static ability gives is held to the same rules as one of the card.
        walkAbility(a.static.ability, `${path}.static.ability`, out, owner);
      }
      if (a.static.kind === 'restrictionUnless' && a.static.unless !== undefined) {
        // D-145: the condition that lifts the restriction is read where the rule acts, like any condition.
        conditionIssues(a.static.unless, `${path}.static.unless`, out);
      }
      return;
    case 'triggered': {
      if (!SUPPORTED_FEATURES.triggerKinds.includes(a.trigger.kind)) {
        out.push({
          path: `${path}.trigger`,
          message: `trigger "${a.trigger.kind}" is not implemented by the engine yet`,
        });
      } else if (a.trigger.kind === 'chapter' && owner === 'token') {
        // A token has no `finalChapter` to check and no Saga face; only a card is a Saga here.
        out.push({
          path: `${path}.trigger`,
          message: 'a chapter ability on a token is not implemented by the engine yet',
        });
      }
      if (a.interveningIf !== undefined) {
        conditionIssues(a.interveningIf, `${path}.interveningIf`, out);
        // CR 603.10a: these triggers look back in time, and the engine reads the condition on the
        // battlefield as it is after the event, which would miscount what just left.
        if (
          LOOK_BACK_TRIGGER_KINDS.includes(a.trigger.kind) &&
          conditionCountsPermanents(a.interveningIf)
        ) {
          out.push({
            path: `${path}.interveningIf`,
            message: `an intervening "if" that counts permanents on a "${a.trigger.kind}" trigger is not implemented by the engine yet (CR 603.10a)`,
          });
        }
      }
      if (a.triggerCondition !== undefined) {
        conditionIssues(a.triggerCondition, `${path}.triggerCondition`, out);
        if (
          LOOK_BACK_TRIGGER_KINDS.includes(a.trigger.kind) &&
          conditionCountsPermanents(a.triggerCondition)
        ) {
          out.push({
            path: `${path}.triggerCondition`,
            message: `a condition that counts permanents on a "${a.trigger.kind}" trigger is not implemented by the engine yet (CR 603.10a)`,
          });
        }
      }
      if (a.modes !== undefined) {
        walkModes(a.modes, a.chooseModes, path, out, triggerSubjectFilter(a.trigger));
        return;
      }
      // CR 605.1b, 106.1b, 605.3b: the triggered mana ability of "adds an additional one mana of any color": the color is named as the mana ability that triggered it is activated
      // (`Action.extraColors`), so it is the one `addMana` of a choice the engine runs (the shape is checked in `validate.ts`).
      // Barbflare Gremlin (CR 605.4a): the mana of the triggered mana ability may be followed by damage to the player who tapped the permanent (the shape is checked in `validate.ts`).
      const triggeredMana =
        a.effect.kind === 'sequence' && a.effect.effects[0]?.kind === 'addMana'
          ? a.effect.effects[0]
          : a.effect;
      if (
        a.trigger.kind === 'tappedForMana' &&
        triggeredMana.kind === 'addMana' &&
        ((triggeredMana.mana.kind === 'anyColor' && (triggeredMana.mana.count ?? 1) === 1) ||
          // CR 106.1b, 605.3b: "two mana in any combination of colors", named as the mana ability that triggered it is activated.
          (triggeredMana.mana.kind === 'anyCombination' &&
            triggeredMana.mana.distinct === undefined &&
            triggeredMana.mana.colors === undefined) ||
          triggeredMana.mana.kind === 'producedType' ||
          // CR 106.1b, 607.2d (Utopia Sprawl): one mana of the color the permanent chose as it entered, nothing to ask.
          (triggeredMana.mana.kind === 'chosenColor' &&
            triggeredMana.mana.count === undefined &&
            triggeredMana.mana.or === undefined))
      ) {
        return;
      }
      walkEffect(
        a.effect,
        `${path}.effect`,
        out,
        targetMap(a.targets),
        { current: null },
        // CR 707.2, 603.10a: "create a token that's a copy of it" in "when this creature dies": the subject is the card itself, which is known.
        triggerSubjectFilter(a.trigger) ?? (triggersOnThis(a.trigger) ? {} : null),
      );
      return;
    }
    case 'activated':
      activationCostIssues(a.cost, `${path}.cost`, out, undefined, true, true);
      if (a.costReducedIf !== undefined) {
        conditionIssues(a.costReducedIf.condition, `${path}.costReducedIf.condition`, out);
      }
      if (a.activateOnlyIf !== undefined) {
        conditionIssues(a.activateOnlyIf, `${path}.activateOnlyIf`, out);
      }
      if (a.modes !== undefined) {
        walkModes(a.modes, a.chooseModes, path, out);
        return;
      }
      walkEffect(a.effect, `${path}.effect`, out, targetMap(a.targets));
      return;
    case 'keyword':
      if (!SUPPORTED_FEATURES.keywordKinds.includes(a.keyword.kind)) {
        out.push({
          path: `${path}.keyword`,
          message: `keyword "${a.keyword.kind}" is not implemented by the engine yet`,
        });
      } else if (a.keyword.kind === 'cycling') {
        // CR 702.29a: the cost is paid like any activation cost; mana, life and a sacrifice ("Cycling—Sacrifice a land") are run. Issue 81 (Shark Typhoon): its {X} is announced as the cycling ability is activated
        // (CR 107.3, 602.2b), and "When you cycle this card" reads it (`triggerCycleX`).
        activationCostIssues(
          a.keyword.cost,
          `${path}.keyword.cost`,
          out,
          ['mana', 'payLife', 'sacrifice'],
          true,
        );
      } else if (
        a.keyword.kind === 'equip' ||
        a.keyword.kind === 'fortify' ||
        a.keyword.kind === 'reconfigure' ||
        a.keyword.kind === 'levelUp'
      ) {
        // CR 702.6a, 702.151a: paid like any activation cost; only mana and life are run (as for Cycling).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana', 'payLife']);
        if (a.keyword.kind === 'equip' && a.keyword.orCost !== undefined) {
          activationCostIssues(a.keyword.orCost, `${path}.keyword.orCost`, out, ['removeCounters']);
        }
        // "Reconfigure—Pay {2} or {E}{E}{E}." (CR 702.151a, 601.2b, 107.14): the other way to pay, mana, life or energy counters.
        if (a.keyword.kind === 'reconfigure' && a.keyword.orCost !== undefined) {
          activationCostIssues(a.keyword.orCost, `${path}.keyword.orCost`, out, [
            'mana',
            'payLife',
            'energy',
          ]);
        }
        if (a.keyword.kind === 'equip' && a.keyword.costReducedIf !== undefined) {
          conditionIssues(
            a.keyword.costReducedIf.condition,
            `${path}.keyword.costReducedIf.condition`,
            out,
          );
        }
      } else if (a.keyword.kind === 'ward') {
        // CR 702.21a: paid when the ward ability resolves (rules/pay-unless.ts): mana, life and
        // discarding cards (D-095), no X; D-407 (CR 701.68a): or a blight, alone.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, [
          'mana',
          'payLife',
          'discard',
          'blight',
          'sacrifice',
          'waterbend',
        ]);
        unlessSacrificeIssues(a.keyword.cost, `${path}.keyword.cost`, out);
      } else if (a.keyword.kind === 'kicker' || a.keyword.kind === 'multikicker') {
        // CR 702.33a, 702.33c: an additional cost; mana and life are paid by the cast (rules/cast.ts). "Kicker {X}. X can't be 0.": the X is announced as the spell is kicked (CR 107.3a).
        activationCostIssues(
          a.keyword.cost,
          `${path}.keyword.cost`,
          out,
          // CR 702.33a, 118.8, 701.21a: a plain kicker may sacrifice one permanent ("Kicker—Sacrifice a creature."), chosen as the cost is paid.
          // CR 702.33a, 118.3, 701.26a: or tap an untapped permanent ("Kicker—Tap an untapped Vampire you control.").
          a.keyword.kind === 'kicker'
            ? ['mana', 'payLife', 'sacrifice', 'tapPermanents']
            : ['mana', 'payLife'],
          a.keyword.kind === 'kicker' && a.keyword.xNotZero === true,
        );
      } else if (a.keyword.kind === 'kickerAndOr') {
        // CR 702.33b: each of the two kicker costs is mana, paid by the cast (rules/cast-cost.ts).
        a.keyword.costs.forEach((cost, i) => {
          activationCostIssues(cost, `${path}.keyword.costs[${i}]`, out, ['mana']);
        });
      } else if (a.keyword.kind === 'outlast') {
        // CR 702.107a: the mana part of the cost; the {T} is the engine's own.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'reinforce') {
        // CR 702.77a: paid like any activation cost; only mana and life are run, as for Cycling.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana', 'payLife']);
      } else if (a.keyword.kind === 'typecycling' || a.keyword.kind === 'transmute') {
        // CR 702.29e, 702.53a: paid like any activation cost, as for Cycling.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana', 'payLife']);
      } else if (a.keyword.kind === 'flashback') {
        // CR 702.34a: an alternative cost; mana, life, the sacrifice of N permanents and the exile of X cards of the graveyard ("Flashback—{1}{U}, Pay 3 life.", "Flashback—Sacrifice three creatures", "Flashback—{3}{U}{R}, Exile X cards from your graveyard"; rules/cast-cost.ts, rules/cast.ts).
        activationCostIssues(
          a.keyword.cost,
          `${path}.keyword.cost`,
          out,
          [
            'mana',
            'payLife',
            'sacrifice',
            'exileFromGraveyard',
            // CR 118.3, 118.9 (Battle Screech): "Flashback—Tap three untapped white creatures you control" (rules/cast-cost.ts `flashbackTapCost`).
            'tapPermanents',
            // CR 702.196 (Beam me up): "returning a creature you control to its owner's hand" (rules/cast-cost.ts `flashbackReturn`).
            'returnToHand',
            // CR 701.9, 118.9 (Twinned Vision, "Flashback—{1}{U/R}{U/R}, Discard a card."): cards of the hand, discarded as the cast's discard (rules/cast-cost.ts).
            'discard',
          ],
          // CR 107.3a (Devil's Play, "Flashback {X}{R}{R}{R}"): the {X} of the flashback cost is announced as the spell is cast (rules/x-value.ts).
          true,
        );
      } else if (a.keyword.kind === 'ninjutsu') {
        // CR 702.49a (unverified): paid like any activation cost; only mana is run (rules/derive-keywords.ts adds the return of an unblocked attacker).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'echo') {
        // CR 702.30a: paid as the echo trigger resolves (rules/pay-unless.ts); mana only, no X (D-127).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'cumulativeUpkeep') {
        // CR 702.24a: the cost for each age counter is paid as `unlessPays` pays (rules/pay-unless.ts): mana, life
        // and discarding cards; "sacrifice a creature" and the like are not run (D-127).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, [
          'mana',
          'payLife',
          'discard',
        ]);
      } else if (a.keyword.kind === 'escalate' || a.keyword.kind === 'replicate') {
        // CR 702.120a: an additional cost paid as the spell is cast (rules/cast.ts); mana, no X (D-145), or tapped permanents (Collective Effort: `casting.extra.tap`, rules/cast-additional.ts). CR 702.56a: the same for the replicate cost (D-129; Psionic Ritual taps permanents).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, [
          'mana',
          'tapPermanents',
        ]);
      } else if (a.keyword.kind === 'offspring') {
        // CR 702.175a: the offspring cost, an additional cost paid as the spell is cast; mana only, no X.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'squad') {
        // CR 702.157a: the squad cost, an additional cost paid any number of times as the spell is cast; mana (no X), a discard or an exile from the graveyard.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, [
          'mana',
          'discard',
          'exileFromGraveyard',
        ]);
      } else if (
        a.keyword.kind === 'buyback' ||
        a.keyword.kind === 'entwine' ||
        a.keyword.kind === 'splice'
      ) {
        // CR 702.27a: the buyback cost, an additional cost paid as the spell is cast; mana with no X (Galadriel group 3), and for buyback a sacrifice (Constant Mists).
        activationCostIssues(
          a.keyword.cost,
          `${path}.keyword.cost`,
          out,
          a.keyword.kind === 'buyback' ? ['mana', 'sacrifice'] : ['mana'],
        );
      } else if (a.keyword.kind === 'recover') {
        // CR 702.59a: paid as the trigger resolves ("you may pay"), mana only.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'suspend') {
        // CR 702.62a: paid as the special action is taken (rules/special-actions.ts); mana only (D-128). CR 107.3d: "Suspend X" announces the {X} then.
        activationCostIssues(
          a.keyword.cost,
          `${path}.keyword.cost`,
          out,
          ['mana'],
          a.keyword.count === 'X',
        );
      } else if (a.keyword.kind === 'encore') {
        // CR 702.141a: paid like any activation cost from the graveyard; mana only (D-185).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'scavenge') {
        // CR 702.97a: paid like any activation cost from the graveyard; mana only.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'eternalize') {
        // CR 702.129a: paid like any activation cost from the graveyard; mana only (D-384).
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'embalm') {
        // CR 702.128a: paid like any activation cost from the graveyard; mana only.
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana']);
      } else if (a.keyword.kind === 'unearth') {
        // CR 702.84a: paid like any activation cost from the graveyard; mana (D-124) or energy counters (CR 107.14, "Unearth—Pay eight {E}.").
        activationCostIssues(a.keyword.cost, `${path}.keyword.cost`, out, ['mana', 'energy']);
      } else if (a.keyword.kind === 'enchant' && owner === 'token' && !attachedAura) {
        // An Aura token would enter the battlefield with no spell to say what it enchants (CR 303.4f): only `createToken.attachTo` names it.
        out.push({
          path: `${path}.keyword`,
          message: 'an Aura token is not implemented by the engine yet',
        });
      }
      return;
    case 'replacement':
      if (!SUPPORTED_FEATURES.replacementKinds.includes(a.replacement.kind)) {
        out.push({
          path: `${path}.replacement`,
          message: `replacement "${a.replacement.kind}" is not implemented by the engine yet`,
        });
      }
      if (a.replacement.kind === 'entersTapped' && a.replacement.unless !== undefined) {
        conditionIssues(a.replacement.unless, `${path}.replacement.unless`, out);
      }
      if (a.replacement.kind === 'entersWithCounters' && a.replacement.onlyIf !== undefined) {
        conditionIssues(a.replacement.onlyIf, `${path}.replacement.onlyIf`, out);
      }
      if (a.replacement.kind === 'entersTappedUnlessReveals' && a.replacement.orIf !== undefined) {
        conditionIssues(a.replacement.orIf, `${path}.replacement.orIf`, out);
      }
      if (
        (a.replacement.kind === 'entersTappedUnlessPays' ||
          a.replacement.kind === 'entersTappedMayGainRad' ||
          a.replacement.kind === 'entersTappedUnlessReveals') &&
        owner === 'token'
      ) {
        // The question is asked while a card moves to the battlefield; creating a token has no such step.
        out.push({
          path: `${path}.replacement`,
          message: 'a token that asks to pay as it enters is not implemented by the engine yet',
        });
      }
      return;
    case 'level':
    case 'solved':
    case 'stationLevel':
    case 'levelBand':
      // CR 716.2a (D-235), 721.2a, 711.2: the abilities of a class level bar or a station symbol are held to the same rules as any other.
      for (const [i, inner] of a.abilities.entries()) {
        walkAbility(inner, `${path}.abilities[${i}]`, out, owner);
      }
      return;
    default:
      return;
  }
}

/** Whether the effect creates a token that is a copy of `this` permanent, at any depth. */
function copiesThis(effect: Effect, subjectIsThis: boolean): boolean {
  switch (effect.kind) {
    case 'createToken':
      return (
        effect.token.kind === 'copyOf' &&
        (effect.token.object.kind === 'this' ||
          (subjectIsThis && effect.token.object.kind === 'triggerSubject'))
      );
    case 'repeatable':
      return copiesThis(effect.effect, subjectIsThis);
    case 'sequence':
      return effect.effects.some((e) => copiesThis(e, subjectIsThis));
    case 'conditional':
      return (
        copiesThis(effect.effect, subjectIsThis) ||
        (effect.else !== undefined && copiesThis(effect.else, subjectIsThis))
      );
    default:
      return false;
  }
}

/**
 * "Create a token that's a copy of this" on a land or an Aura: the copy would enter without the
 * question the original asks (see `copySourceIssues`).
 */
function copiesThisIssues(face: CardFace, base: string, out: AstIssue[]): void {
  const copies = face.abilities.some(
    (a) =>
      (a.kind === 'triggered' && copiesThis(a.effect, triggersOnThis(a.trigger))) ||
      (a.kind === 'activated' && copiesThis(a.effect, false)) ||
      // D-384: Eternalize (CR 702.129a) makes a token copy of this card.
      (a.kind === 'keyword' && (a.keyword.kind === 'eternalize' || a.keyword.kind === 'embalm')),
  );
  const asks =
    face.types.includes('land') ||
    face.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'enchant');
  if (copies && asks) {
    out.push({
      path: `${base}.abilities`,
      message:
        'a token copy of a land or an Aura is not implemented by the engine yet (CR 303.4f, 614.12)',
    });
  }
}

/**
 * The additional costs and the alternative cost of a face (D-095): each cost kind must be one the
 * engine pays (`costKinds`, narrowed by `ADDITIONAL_COST_KINDS` in the structural check), the
 * alternative must be in `castAlternatives`, and its condition must be one the engine evaluates.
 */
function additionalCostIssues(face: CardFace, base: string, out: AstIssue[]): void {
  for (const [i, c] of (face.additionalCosts ?? []).entries()) {
    if (
      (!SUPPORTED_FEATURES.costKinds.includes(c.kind) && c.kind !== 'behold') ||
      c.kind === 'putLinkedExileInGraveyard' ||
      c.kind === 'exilePermanent' ||
      c.kind === 'putOpponentExileInGraveyard'
    ) {
      out.push({
        path: `${base}.additionalCosts[${i}]`,
        message: `cost "${c.kind}" is not implemented by the engine yet`,
      });
    } else if (c.kind === 'payLife' && typeof c.amount !== 'number') {
      out.push({
        path: `${base}.additionalCosts[${i}]`,
        message: 'life paid by an amount is run only as the cost of an activated ability',
      });
    }
  }
  // D-181: the costs of each way of a choice are held to the same rules.
  for (const [w, way] of (face.additionalCostChoice ?? []).entries()) {
    for (const [i, c] of way.entries()) {
      if (
        (!SUPPORTED_FEATURES.costKinds.includes(c.kind) && c.kind !== 'behold') ||
        c.kind === 'exileFromGraveyard' ||
        c.kind === 'exilePermanent' ||
        c.kind === 'putLinkedExileInGraveyard' ||
        c.kind === 'putOpponentExileInGraveyard' ||
        c.kind === 'exileFromHand' ||
        c.kind === 'exileHandCards' ||
        c.kind === 'exileAnyFromGraveyard'
      ) {
        out.push({
          path: `${base}.additionalCostChoice[${w}][${i}]`,
          message: `cost "${c.kind}" is not implemented by the engine yet`,
        });
      } else if (c.kind === 'payLife' && typeof c.amount !== 'number') {
        out.push({
          path: `${base}.additionalCostChoice[${w}][${i}]`,
          message: 'life paid by an amount is run only as the cost of an activated ability',
        });
      }
    }
  }
  for (const [i, alt] of (face.alternativeCosts ?? []).entries()) {
    if (!SUPPORTED_FEATURES.castAlternatives.includes(alt.kind)) {
      out.push({
        path: `${base}.alternativeCosts[${i}]`,
        message: `alternative cost "${alt.kind}" is not implemented by the engine yet`,
      });
    } else {
      if (alt.condition !== undefined) {
        conditionIssues(alt.condition, `${base}.alternativeCosts[${i}].condition`, out);
      }
      // D-121, CR 702.96a: overload changes the spell's text; the engine must be able to make the change.
      const refused = alt.kind === 'overload' ? overloadIssue(face.spell) : null;
      if (refused !== null) out.push({ path: `${base}.alternativeCosts[${i}]`, message: refused });
    }
  }
}

/** Issues for features outside SUPPORTED_FEATURES. Empty when the engine can execute the card. */
export function unsupportedFeatureIssues(def: CardDefinition): AstIssue[] {
  const out: AstIssue[] = [];
  if (!SUPPORTED_FEATURES.layouts.includes(def.layout)) {
    out.push({ path: 'layout', message: `layout "${def.layout}" is not implemented yet` });
  } else {
    out.push(...layoutSupportIssues(def));
  }
  for (const [f, face] of def.faces.entries()) {
    const base = `faces[${f}]`;
    for (const t of face.types) {
      if (!SUPPORTED_FEATURES.cardTypes.includes(t)) {
        out.push({ path: `${base}.types`, message: `card type "${t}" is not implemented yet` });
      }
    }
    // CR 208.2a, 604.3 (D-115): a printed '*' is run when a characteristic-defining ability defines it
    // (`validateCard` checks the pairing); a star nothing defines is not.
    for (const key of ['power', 'toughness'] as const) {
      const defined = face.abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'characteristicPt' &&
          a.static[key] !== undefined,
      );
      if (face[key] === '*' && !defined && !becomesAsEnters(face.abilities)) {
        out.push({
          path: `${base}.${key}`,
          message: `a printed '*' ${key} with no characteristic-defining ability is not implemented by the engine`,
        });
      }
    }
    for (const [i, a] of face.abilities.entries()) walkAbility(a, `${base}.abilities[${i}]`, out);
    copiesThisIssues(face, base, out);
    additionalCostIssues(face, base, out);
    // CR 702.5c: every instance of enchant applies; the Aura's one target slot reads only one.
    if (
      face.abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'enchant').length > 1
    ) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one enchant ability is not implemented by the engine yet',
      });
    }
    // CR 702.33b: a second kicker ability is not run, and neither is a kicker with a multikicker (D-110: one
    // question, one cost); "Kicker [A] and/or [B]" is one `kickerAndOr` and not run beside another; a card with two flashback costs would have two alternative costs to choose
    // from (CR 118.9a).
    const kickers = face.abilities.filter(
      (a) =>
        a.kind === 'keyword' &&
        (a.keyword.kind === 'kicker' ||
          a.keyword.kind === 'multikicker' ||
          a.keyword.kind === 'kickerAndOr'),
    );
    if (kickers.length > 1) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one kicker or multikicker ability is not implemented by the engine yet',
      });
    }
    // CR 118.3: one tap of permanents is paid per cast, so a kicker that taps is not run beside another tap cost of the spell.
    const kickerTaps = kickers.some(
      (a) =>
        a.kind === 'keyword' &&
        a.keyword.kind === 'kicker' &&
        a.keyword.cost.some((c) => c.kind === 'tapPermanents'),
    );
    const otherTap = [...(face.additionalCosts ?? []), ...(face.alternativeCosts ?? [])].some(
      (c) => c.kind === 'tapPermanents',
    );
    if (kickerTaps && otherTap) {
      out.push({
        path: `${base}.abilities`,
        message: 'a kicker that taps beside another tap cost of the spell is not implemented yet',
      });
    }
    // CR 702.27a (Galadriel group 3): one buyback question and cost: one instance is run.
    if (
      face.abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'buyback').length > 1
    ) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one buyback ability is not implemented by the engine yet',
      });
    }
    // CR 702.175b: each instance of offspring is paid and triggers separately; the engine asks one question, so one instance is run.
    if (
      face.abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'offspring').length >
      1
    ) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one offspring ability is not implemented by the engine yet',
      });
    }
    // The cards a squad cost discards or exiles are counted with the face's own additional costs of the same kind (`rules/cast-cost.ts`), so the two are not combined.
    const squadAbility = face.abilities.find(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'squad',
    );
    if (squadAbility?.kind === 'keyword' && squadAbility.keyword.kind === 'squad') {
      const squadKinds = new Set(squadAbility.keyword.cost.map((c) => c.kind));
      if (
        (face.additionalCosts ?? []).some(
          (c) =>
            (c.kind === 'discard' && squadKinds.has('discard')) ||
            (c.kind === 'exileFromGraveyard' && squadKinds.has('exileFromGraveyard')),
        )
      ) {
        out.push({
          path: `${base}.abilities`,
          message:
            'a squad cost that discards or exiles from the graveyard together with an additional cost of the same kind is not implemented by the engine yet',
        });
      }
    }
    // CR 702.157a: the engine asks one squad count, so one instance is run.
    if (
      face.abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'squad').length > 1
    ) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one squad ability is not implemented by the engine yet',
      });
    }
    // CR 702.56b (D-129): each instance of replicate is paid and triggers separately; the engine asks one count, so
    // one instance is run.
    if (
      face.abilities.filter((a) => a.kind === 'keyword' && a.keyword.kind === 'replicate').length >
      1
    ) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one replicate ability is not implemented by the engine yet',
      });
    }
    const flashbacks = face.abilities.filter(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'flashback',
    );
    if (flashbacks.length > 1) {
      out.push({
        path: `${base}.abilities`,
        message: 'more than one flashback ability is not implemented by the engine yet',
      });
    }
    // CR 702.148a: the cleaved text is run as the printed one is, so it is checked the same way.
    const cleaved = face.alternativeCosts?.flatMap((alt, i) =>
      alt.kind === 'cleave' ? [{ spell: alt.spell, at: `alternativeCosts[${i}].spell` }] : [],
    );
    for (const { spell, at } of [{ spell: face.spell, at: 'spell' }, ...(cleaved ?? [])]) {
      if (!spell) continue;
      for (const id of kickerOnlyTargets(spell)) {
        out.push({
          path: `${base}.${at}.targets`,
          message: `target "${id}" is used only if the spell was kicked (or only if it was not) but is not declared ifKicked or unlessKicked (CR 702.33g, 601.2c)`,
        });
      }
      if (spell.modes) walkModes(spell.modes, spell.chooseModes, `${base}.${at}`, out);
      if (spell.effect) {
        walkEffect(spell.effect, `${base}.${at}.effect`, out, targetMap(spell.targets));
      }
    }
  }
  return out;
}
