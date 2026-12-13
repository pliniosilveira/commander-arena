/**
 * Also the lowering of "If an Equipment is put onto the battlefield this way, you may attach it to a creature you control." (Vault 101: Birthday Party), which reads what the
 * instruction before it put onto the battlefield.
 *
 * Lowering of "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it." (Virtue and Valor deck, issue 139, Liberated
 * Livestock; CR 608.2c, 400.7j, 303.4f, 303.4g): the sentence reads the tokens the instruction before it made, so it is refused after anything else.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

interface Step {
  readonly effects: Effects;
}

/** The effect `lowerAuraPerToken` makes of the sentence, or null when it is no such sentence. */
export function lowerAuraPerToken(
  sentence: IrSentence,
  previous: Step | undefined,
  refuse: (sentence: IrSentence) => LowerFailure,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb === 'putAuraFromHandAttached') {
    // Holy Avenger (CR 303.4f, 608.2d): an optional Aura card of the hand put onto the battlefield attached to the permanent the source is attached to.
    // "you may" is the flag when the text says it here; in the body of a triggered ability it is the ability's own (it is asked before the Aura is chosen), so the choice is then not optional.
    const may = clause.args.may;
    if (more.length > 0 || sentence.condition !== undefined) return refuse(sentence);
    if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
    const needs = missingFeatures(['selector:attached']);
    if (needs.length > 0) return { ...refuse(sentence), needs };
    const put: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
        ...(may?.kind === 'flag' && may.value ? { optional: true as const } : {}),
      },
      to: 'battlefield',
      controller: 'you',
      attachTo: { kind: 'attached' },
    };
    return { ok: true, value: [put], rule: clause.rule };
  }
  if (clause?.verb === 'attachEquipmentPutThisWay') {
    // Vault 101: Birthday Party (CR 608.2c, 400.7j, 301.5, 701.3): "If an Equipment is put onto the battlefield this way, you may attach it to a creature you control." The card is
    // what the instruction before it put onto the battlefield (`moved`), which can only be a `moveToZone` of a card to the battlefield; the creature is chosen as the effect resolves
    // (none: the Equipment stays unattached), and only for an Equipment.
    if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
      return refuse(sentence);
    }
    if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
    const before = previous?.effects ?? [];
    const [put, ...rest] = before;
    if (
      put?.kind !== 'moveToZone' ||
      put.to !== 'battlefield' ||
      rest.length > 0 ||
      put.objects.kind !== 'choose'
    ) {
      return refuse(sentence);
    }
    const needs = missingFeatures([
      'effect:chooseObjects',
      'effect:attach',
      'effect:conditional',
      'selector:moved',
      'selector:chosen',
    ]);
    if (needs.length > 0) return { ...refuse(sentence), needs };
    const id = 'attach1';
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: { kind: 'moved' },
            filter: { subtypes: ['Equipment'] },
          },
          effect: {
            kind: 'sequence',
            effects: [
              {
                kind: 'chooseObjects',
                id,
                filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
                count: 1,
              },
              { kind: 'attach', object: { kind: 'moved' }, to: { kind: 'chosen', id } },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  }
  if (clause?.verb === 'forEachAttackerCopyAura') {
    // Three Dog (CR 707.2, 303.4f, 608.2c): a copy of the Aura sacrificed earlier in the ability, one for each other attacking creature, attached to it. The engine's validator
    // refuses a copy of "the sacrificed object" in an ability that sacrificed nothing before it.
    if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
      return refuse(sentence);
    }
    if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
    const needs = missingFeatures(['selector:tokenAttachToEach']);
    if (needs.length > 0) return { ...refuse(sentence), needs };
    const copies: Effect = {
      kind: 'createToken',
      token: { kind: 'copyOf', object: { kind: 'sacrificed' } },
      count: 1,
      attachToEach: {
        kind: 'each',
        filter: { types: ['creature'], other: true, controller: 'you', attacking: true },
      },
    };
    return { ok: true, value: [copies], rule: clause.rule };
  }
  if (clause?.verb !== 'forEachTokenPutAura' && clause?.verb !== 'forEachTokenAttachEquipment') {
    return null;
  }
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  // The tokens are the ones the instruction before it created, and nothing else.
  const before = previous?.effects ?? [];
  // Goldwardens' Gambit: what the made tokens gain ("They gain haste until end of turn.") may come between (the engine checks that a `createToken` is before it in the sequence).
  const equipment = clause.verb === 'forEachTokenAttachEquipment';
  const fits = (e: Effects[number]): boolean =>
    e.kind === 'createToken' ||
    (equipment && e.kind === 'grantKeyword' && e.objects.kind === 'moved');
  if (before.length === 0 || before.some((e) => !fits(e))) return refuse(sentence);
  if (clause.verb === 'forEachTokenAttachEquipment') {
    // CR 701.3a, 608.2d: the controller may choose an Equipment they control for each token and attach it to that token; with none to choose nothing happens.
    const needs = missingFeatures([
      'effect:forEachCreatedToken',
      'effect:chooseObjects',
      'effect:attach',
      'selector:chosen',
      'selector:moved',
    ]);
    if (needs.length > 0) return { ...refuse(sentence), needs };
    const attach: Effect = {
      kind: 'forEachCreatedToken',
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'chooseObjects',
            id: 'equipment',
            filter: { zone: 'battlefield', subtypes: ['Equipment'], controller: 'you' },
            count: 1,
          },
          { kind: 'attach', object: { kind: 'chosen', id: 'equipment' }, to: { kind: 'moved' } },
        ],
      },
    };
    return { ok: true, value: [attach], rule: clause.rule };
  }
  const blocked = missingFeatures([
    'effect:forEachCreatedToken',
    'ability:attachedCardChoice',
    'selector:moved',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const effect: Effect = {
    kind: 'forEachCreatedToken',
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
        optional: true,
        alsoGraveyard: true,
      },
      to: 'battlefield',
      controller: 'you',
      attachTo: { kind: 'moved' },
    },
  };
  return { ok: true, value: [effect], rule: clause.rule };
}
