/**
 * `effect.flicker`: "Exile target creature, then return it to the battlefield under its owner's
 * control." (CR 400.7: a zone change makes a new object; CR 400.7j: later parts of the effect can
 * find the object it moved; CR 110.2: under whose control it enters).
 *
 * The pronoun is read here, against the one noun this rule exiles, and nowhere else: "it" or "that
 * card" after an exile means the object the exile moved to exile, a new object (CR 400.7), which the
 * engine names `moved`. That is not what the binding pass would say for it (the target the spell
 * chose, which no longer exists), so the pronoun never reaches the binder: the clause has the
 * exiled noun and the destination, and its lowering is `exile` then `moveToZone` of `moved`. The
 * same words after any other verb are not read, and a return at another time ("at the beginning of
 * the next end step") is a delayed triggered ability (CR 603.7): since stage P48 (D-205) `effect.return-delayed` reads it.
 */
import { fail, literal, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, GRAVEYARD_OPERANDS, makeClause, UNDER_CONTROL } from './operands';

const RULE = 'effect.flicker';

/**
 * ", then return it to the battlefield under its owner's control", read as one piece: "it" or
 * "that card" (the object the exile moved, CR 400.7j; singular like its noun), the battlefield, an
 * optional "tapped", and whose control (CR 110.2a: without one the object would enter under the
 * control of whoever puts it there, which is not what any of these cards say, so it is not read).
 * One pattern, so a near miss fails where `effect.return` would, and its diagnostics are unchanged.
 */
const RETURN_BACK = spanned(
  pattern(
    /, then return (it|that card|him|her|those cards) to the battlefield( tapped)?( transformed)? under (its owner['’]s|his owner['’]s|her owner['’]s|their owner['’]s|their owners['’]|your) control(?! at the beginning of the next end step)( with a \+1\/\+1 counter on it)?/i,
  ),
);

/**
 * CR 712.14a, 400.7j, 110.2 (rules text unchecked): "return him to the battlefield transformed under his owner's control" is read for the permanent a double-faced card is, back
 * with its back face up; the pronoun and the owner word agree ("it ... its", "him ... his", "her ... her"), and only "transformed" lets "him" or "her" stand: any other return
 * is as before ("it" or "that card", "its owner's" or "your", tapped or not).
 */
function returnBackReads(
  pronoun: string,
  tapped: boolean,
  transformed: boolean,
  whose: string,
): boolean {
  const p = pronoun.toLowerCase();
  const w = whose.toLowerCase().replace(/[’]/g, "'");
  // Ghostly Flicker, Brago, King Eternal (CR 400.7j, 110.2a): "those cards" are the group the exile moved, back under their owners' control or the controller's; the group is never
  // transformed (a double-faced card comes back front face up, CR 712.14a) and "their owner's" agrees with it.
  if (p === 'those cards') {
    return !transformed && (w === "their owner's" || w === "their owners'" || w === 'your');
  }
  if (w === "their owner's" || w === "their owners'") return false;
  if (!transformed)
    return (p === 'it' || p === 'that card') && (w === "its owner's" || w === 'your');
  if (tapped || p === 'that card') return false;
  // Michiko's Reign of Truth (CR 712.14a, 110.2): "Exile this Saga, then return it to the battlefield transformed under your control": "it" may come back under its controller's.
  if (p === 'it' && w === 'your') return true;
  return w === (p === 'it' ? "its owner's" : p === 'him' ? "his owner's" : "her owner's");
}

export const EFFECT_FLICKER = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 400.7 (General)',
    'CR 400.7j (General)',
    'CR 110.2 (Permanents)',
    'CR 603.6a (Handling Triggered Abilities)',
  ],
  examples: [
    "exile target creature, then return it to the battlefield under its owner's control",
    'exile target creature, then return it to the battlefield under its owner’s control',
    'exile target creature, then return it to the battlefield under your control',
    "exile target creature you control, then return it to the battlefield under its owner's control",
    'exile target creature you control, then return that card to the battlefield under your control',
    "exile target nonland permanent you control, then return it to the battlefield under its owner's control",
    'exile another target permanent you own, then return it to the battlefield under your control',
    "exile target creature, then return it to the battlefield tapped under its owner's control",
    "exile ~, then return it to the battlefield tapped under its owner's control",
    "exile ~, then return it to the battlefield under its owner's control",
    "exile ~, then return him to the battlefield transformed under his owner's control",
    "exile ~, then return her to the battlefield transformed under her owner's control",
    // Ghostly Flicker, Eerie Interlude's kin, Brago, King Eternal (CR 400.7j, 110.2a): a group of targets, all back at once.
    'exile two target artifacts, creatures, and/or lands you control, then return those cards to the battlefield under your control',
    "exile any number of target nonland permanents you control, then return those cards to the battlefield under their owner's control",
    "exile two target creatures, then return those cards to the battlefield under their owners' control",
    "exile any number of target creatures you control, then return those cards to the battlefield tapped under their owner's control",
    "exile ~, then return it to the battlefield transformed under its owner's control",
    // Michiko's Reign of Truth (CR 712.14a, 110.2): back under the controller's control.
    'exile ~, then return it to the battlefield transformed under your control',
    "exile her, then return her to the battlefield transformed under her owner's control",
    "exile him, then return him to the battlefield transformed under his owner's control",
    // Lilysplash Mentor (CR 122.6): the object returns with a +1/+1 counter.
    "exile another target creature you control, then return it to the battlefield under its owner's control with a +1/+1 counter on it",
  ],
  rejects: [
    "exile two target creatures, then return those cards to the battlefield under their owners' control with a +1/+1 counter on it",
    "exile ~, then return it to the battlefield transformed under its owner's control with a +1/+1 counter on it",
    "exile her, then return her to the battlefield under her owner's control",
    "exile her, then return him to the battlefield transformed under his owner's control",
    'exile him, then return him to the battlefield transformed under your control',
    "exile her, then return her to the battlefield tapped transformed under her owner's control",
    "exile her then return her to the battlefield transformed under her owner's control",
    'exile her, then return it to your hand',
    "exile target creature, then return it to the battlefield under its owner's control at the beginning of the next end step",
    'exile target creature, then return it to the battlefield',
    'exile target creature, then return it to your hand',
    "exile target creature, then return them to the battlefield under their owners' control",
    "exile target creature, then return that creature to the battlefield under its owner's control",
    "exile target creature then return it to the battlefield under its owner's control",
    "exile target creature, then return it to the battlefield under his owner's control",
    "exile each creature you control, then return it to the battlefield under its owner's control",
    // The pronoun agrees with the noun in number, and "their owner's" goes with "those cards".
    "exile target creature, then return those cards to the battlefield under its owner's control",
    "exile target creature, then return those cards to the battlefield under their owner's control",
    "exile two target creatures, then return it to the battlefield under its owner's control",
    "exile two target creatures, then return them to the battlefield under their owners' control",
    "exile two target creatures, then return those cards to the battlefield under its owner's control",
    "exile two target creatures, then return those cards to the battlefield transformed under their owners' control",
    "exile each creature you control, then return those cards to the battlefield under their owners' control",
    "exile two target creatures, then return those cards to the battlefield under their owner's control at the beginning of the next end step",
    'exile ~ and two target creatures, then return those cards to the battlefield under your control',
    "exile target creature. return it to the battlefield under its owner's control",
    "exile target creature, return it to the battlefield under its owner's control",
    "exile target card from a graveyard, then return it to the battlefield under its owner's control",
    'exile ~, then return it to your hand',
    "exile ~, then return him to the battlefield under his owner's control",
    "exile ~, then return her to the battlefield transformed under his owner's control",
    'exile ~, then return that card to the battlefield transformed under your control',
    "exile ~, then return it to the battlefield tapped transformed under its owner's control",
    "exile ~, then return him to the battlefield transformed under his owner's control at the beginning of the next end step",
    "exile ~ and target creature, then return them to the battlefield under their owners' control",
  ],
  parse: (ctx, pos) => {
    // Chandra, Fire of Kaladesh (CR 712.14a, unchecked): "exile her, then return her to the battlefield transformed under her owner's control": the permanent itself, named by the
    // pronoun of its gender where the card's own name stands elsewhere, and only with the same pronoun in the return, which must be transformed.
    const own = sequence(pattern(/exile (him|her)(?=,)/i), RETURN_BACK)(ctx, pos);
    if (own.ok) {
      const [exiled, back] = own.value;
      const [, pronoun = '', tappedWord, transformedWord, whose = '', counterWords] = back.value;
      if (
        counterWords !== undefined ||
        exiled[1]?.toLowerCase() !== pronoun.toLowerCase() ||
        tappedWord !== undefined ||
        transformedWord === undefined ||
        !returnBackReads(pronoun, false, true, whose)
      ) {
        return fail(ctx, pos);
      }
      const self: IrNoun = {
        kind: 'noun',
        det: 'self',
        filter: { raw: '~' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos + 'exile '.length, end: pos + 'exile '.length + pronoun.length },
        rule: RULE,
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: 'owner',
        transformed: true,
        span: back.span,
        rule: RULE,
      };
      const clause = makeClause(
        RULE,
        'flicker',
        { objects: self, to },
        { start: pos, end: own.pos },
      );
      return { ok: true, value: [clause], pos: own.pos };
    }
    const r = sequence(
      literal('exile '),
      // One noun that is one object. The graveyard nouns are tried first, as `effect.exile` does,
      // so a diagnostic about a noun this rule refuses is the same one; a graveyard card, "each"
      // and "two target creatures" (whose "those cards" is plural) are not read.
      // Hylda group 3 (Ojutai Exemplars): "Exile ~, then return it to the battlefield tapped under its owner's control." names the permanent with the ability.
      satisfy(
        family<IrNoun>('noun', {
          only: [
            ...GRAVEYARD_OPERANDS,
            'noun.target-permanent',
            // Aminatou, the Fateshifter (CR 108.3, 115.1): "another target permanent you own", whoever controls it.
            'noun.target-permanent-you-own',
            'noun.self',
            // Eerie Interlude, Brago, King Eternal (CR 115.1, 601.2c): "any number of target nonland permanents you control".
            'noun.any-number-targets',
            // Gossip's Talent (CR 603.2, 400.7): "exile it" of a trigger, the permanent the event is about, which the binding pass names.
            'noun.it',
          ],
        }),
        (n) =>
          (n.rule === 'noun.target-permanent' ||
            n.rule === 'noun.target-permanent-you-own' ||
            n.rule === 'noun.self' ||
            n.rule === 'noun.any-number-targets' ||
            n.rule === 'noun.it') &&
          !(n.rule === 'noun.self' && n.plural),
      ),
      RETURN_BACK,
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects, back] = r.value;
    const [, pronoun = '', tappedWord, transformedWord, whose = '', counterWords] = back.value;
    const tapped = tappedWord !== undefined;
    const transformed = transformedWord !== undefined;
    if (!returnBackReads(pronoun, tapped, transformed, whose)) return fail(ctx, pos);
    // Lilysplash Mentor (CR 122.6, 614.1c): "with a +1/+1 counter on it": the object it returns enters with the counter; one object, not transformed.
    const counter = counterWords !== undefined;
    if (counter && (transformed || pronoun.toLowerCase() === 'those cards')) return fail(ctx, pos);
    // "it" and "that card" are one object, "those cards" the group of a plural slot of targets (CR 400.7j): the pronoun agrees with the noun in number.
    if ((pronoun.toLowerCase() === 'those cards') !== objects.plural) return fail(ctx, pos);
    const to: IrZoneSpec = {
      kind: 'zoneSpec',
      zone: 'battlefield',
      whose: /^your/i.test(whose.trim()) ? 'you' : 'owner',
      ...(tapped ? { tapped: true } : {}),
      ...(transformed ? { transformed: true } : {}),
      ...(counter ? { counters: { counter: '+1/+1', count: 1 } } : {}),
      span: back.span,
      rule: RULE,
    };
    const clause = makeClause(RULE, 'flicker', { objects, to }, { start: pos, end: r.pos });
    return { ok: true, value: [clause], pos: r.pos };
  },
});

/**
 * `effect.flicker-if-you-do`: "exile ~. If you do, return it to the battlefield under its owner's control" (Estrid's Invocation, CR 400.7j, 110.2, 608.2c): the two sentences are one
 * flicker (the sentence reader joins them), the same clause as ", then return it ..." of `effect.flicker`, which the engine runs as the exile and the return of the object it moved.
 * Read for one permanent only (the card itself or a target), with "it" or "that card", the battlefield, an optional "tapped" and "its owner's" or "your" control. Not read: a group,
 * a graveyard card, transformed, another place, another sentence between them.
 */
export const EFFECT_FLICKER_IF_YOU_DO = quietly(
  defineRule<Clauses>({
    id: 'effect.flicker-if-you-do',
    family: 'effect',
    leading: ['exile'],
    cites: [
      'CR 400.7j (General)',
      'CR 110.2 (Permanents)',
      'CR 608.2c (Resolving Spells and Abilities)',
    ],
    examples: [
      "exile ~. If you do, return it to the battlefield under its owner's control",
      'exile ~. If you do, return it to the battlefield under its owner’s control',
      "exile target creature you control. If you do, return it to the battlefield under its owner's control",
      "exile ~. If you do, return it to the battlefield tapped under its owner's control",
      'exile target creature you control. If you do, return that card to the battlefield under your control',
    ],
    rejects: [
      "exile ~. If you do, return it to the battlefield under his owner's control",
      "exile ~. If you do, return it to the battlefield transformed under its owner's control",
      "exile ~. If you do, return them to the battlefield under their owners' control",
      'exile ~. If you do, return it to your hand',
      "exile ~. If you do, return it to the battlefield under its owner's control at the beginning of the next end step",
      'exile ~. If you do, return it to the battlefield',
      "exile ~. Return it to the battlefield under its owner's control",
      "exile each creature you control. If you do, return it to the battlefield under its owner's control",
      "exile target card from a graveyard. If you do, return it to the battlefield under its owner's control",
      "exile two target creatures. If you do, return it to the battlefield under its owner's control",
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('exile '),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.target-permanent', 'noun.self'] }),
          (n) => !n.plural,
        ),
        pattern(
          /\. if you do, return (it|that card) to the battlefield( tapped)? under (its owner['’]s|your) control(?! at the beginning)/i,
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects, back] = r.value;
      const [, pronoun = '', tappedWord, whose = ''] = back;
      const tapped = tappedWord !== undefined;
      if (!returnBackReads(pronoun, tapped, false, whose)) return fail(ctx, pos);
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: /^your/i.test(whose.trim()) ? 'you' : 'owner',
        ...(tapped ? { tapped: true } : {}),
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.flicker-if-you-do',
      };
      const clause = makeClause(
        'effect.flicker-if-you-do',
        'flicker',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * `effect.return-delayed`: "return it to the battlefield under its owner's control at the beginning of the next end step" (stage P48, D-205, CR 603.7,
 * 603.7c, 400.7j, 110.2): the card the instruction before exiled ("Exile up to one target creature or land you control. If you do, return it ..."),
 * brought back by a delayed triggered ability the instruction creates. "It" is read here against the one noun the clause names; the lowering reads
 * it as the object an exile of the same text moved and refuses it after anything else. The control is stated ("under its owner's control" or "under your
 * control", CR 110.2a) and the time is the next end step, whoever's turn it is: no other step is read.
 */
export const EFFECT_RETURN_DELAYED = quietly(
  defineRule<Clauses>({
    id: 'effect.return-delayed',
    family: 'effect',
    leading: ['return'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7j (General)',
      'CR 110.2 (Permanents)',
    ],
    examples: [
      "return it to the battlefield under its owner's control at the beginning of the next end step",
      'return it to the battlefield under its owner’s control at the beginning of the next end step',
      'return it to the battlefield under your control at the beginning of the next end step',
      "return it to the battlefield tapped under its owner's control at the beginning of the next end step",
      // Galepowder Mage ("Exile another target creature. Return that card to ..."): "that card" is the object the exile moved, as "it" is.
      "return that card to the battlefield under its owner's control at the beginning of the next end step",
      // Parting Gust (CR 122.6): the card returns with a +1/+1 counter.
      "return that card to the battlefield under its owner's control with a +1/+1 counter on it at the beginning of the next end step",
      // The Eternal Wanderer: "that player" is the owner of the card.
      "return that card to the battlefield under its owner's control at the beginning of that player's next end step",
    ],
    rejects: [
      "return that card to the battlefield under your control at the beginning of that player's next end step",
      "return it to the battlefield under its owner's control at the beginning of that player's next upkeep",
      'return that card to the battlefield under your control at the beginning of the next end step',
      "return it to the battlefield under its owner's control",
      "return it to the battlefield under its owner's control at the beginning of your next end step",
      "return it to the battlefield under its owner's control at the beginning of the next upkeep",
      "return it to the battlefield under its owner's control at the beginning of the next end step and draw a card",
      'return it to the battlefield at the beginning of the next end step',
      "return it to its owner's hand at the beginning of the next end step",
      "return them to the battlefield under their owners' control at the beginning of the next end step",
      "return target creature card to the battlefield under its owner's control at the beginning of the next end step",
      "return it to the battlefield under his owner's control at the beginning of the next end step",
      "return it to the battlefield under its owner's control at the beginning of the next combat",
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('return '),
        family<IrNoun>('noun', { only: ['noun.it', 'noun.that-card'] }),
        literal(' to the battlefield'),
        optional(literal(' tapped'), null),
        UNDER_CONTROL,
        optional(literal(' with a +1/+1 counter on it'), null),
        pattern(/ at the beginning of (the|that player['’]s) next end step(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects, , tapped, whose, counter, when] = r.value;
      // CR 603.7 (The Eternal Wanderer): "that player" is the owner of the card, so the end step is its owner's: read only with "under its owner's control".
      const ownersStep = (when[1] ?? '').toLowerCase() !== 'the';
      if (ownersStep && whose !== 'owner') return fail(ctx, pos);
      // "that card ... under your control" is `effect.return-to-battlefield-delayed` (the card of a creature that died): "that card" is read here only with "its owner's control".
      if (objects.rule === 'noun.that-card' && whose === 'you') return fail(ctx, pos);
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose,
        ...(tapped === null ? {} : { tapped: true }),
        ...(counter === null ? {} : { counters: { counter: '+1/+1', count: 1 } }),
        ...(ownersStep ? { endStepOf: 'owner' as const } : {}),
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.return-delayed',
      };
      const clause = makeClause(
        'effect.return-delayed',
        'delayedReturn',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * `effect.return-this-card-delayed`: "return this card to the battlefield at the beginning of the next end step" (CR 603.7, 603.7c, 400.7, 303.4f; D-657, Ghoulish Impetus): the card
 * of the Aura that has the ability, brought back by a delayed triggered ability the instruction creates after "When enchanted creature dies". The lowering refuses it anywhere
 * but there (the Aura has gone to the graveyard with the creature). Not read: "it", "that card", "from your graveyard", another step, "tapped", control words.
 */
export const EFFECT_RETURN_THIS_CARD_DELAYED = quietly(
  defineRule<Clauses>({
    id: 'effect.return-this-card-delayed',
    family: 'effect',
    leading: ['return'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7 (General)',
      'CR 303.4f (Auras)',
    ],
    examples: ['return this card to the battlefield at the beginning of the next end step'],
    rejects: [
      'return this card to the battlefield',
      'return it to the battlefield at the beginning of the next end step',
      'return that card to the battlefield at the beginning of the next end step',
      'return this card from your graveyard to the battlefield at the beginning of the next end step',
      'return this card to the battlefield tapped at the beginning of the next end step',
      'return this card to the battlefield at the beginning of your next end step',
      'return this card to the battlefield at the beginning of the next upkeep',
      "return this card to its owner's hand at the beginning of the next end step",
      'return this card to the battlefield at the beginning of the next end step and draw a card',
    ],
    parse: (ctx, pos) => {
      const r = pattern(
        /return this card to the battlefield at the beginning of the next end step(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const clause = makeClause(
        'effect.return-this-card-delayed',
        'delayedReturnThisCard',
        {},
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * `effect.return-this-card-attached-delayed`: "return this card to the battlefield attached to that creature at the beginning of the next end step" (CR 603.7, 603.7c, 400.7, 303.4f;
 * issue 89, Gift of Immortality): the card of the Aura that has the ability, brought back by a delayed triggered ability the instruction creates after "When enchanted creature dies,
 * return that card to the battlefield under its owner's control", attached to the creature that returned. The lowering refuses it anywhere but right after that return. Not read:
 * "it", "that card", "from your graveyard", another host, another step, "tapped", control words.
 */
export const EFFECT_RETURN_THIS_CARD_ATTACHED_DELAYED = quietly(
  defineRule<Clauses>({
    id: 'effect.return-this-card-attached-delayed',
    family: 'effect',
    leading: ['return'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7 (General)',
      'CR 303.4f (Auras)',
    ],
    examples: [
      'return this card to the battlefield attached to that creature at the beginning of the next end step',
    ],
    rejects: [
      'return this card to the battlefield attached to that creature',
      'return this card to the battlefield at the beginning of the next end step',
      'return it to the battlefield attached to that creature at the beginning of the next end step',
      'return that card to the battlefield attached to that creature at the beginning of the next end step',
      'return this card from your graveyard to the battlefield attached to that creature at the beginning of the next end step',
      'return this card to the battlefield attached to target creature at the beginning of the next end step',
      'return this card to the battlefield attached to that land at the beginning of the next end step',
      'return this card to the battlefield tapped attached to that creature at the beginning of the next end step',
      'return this card to the battlefield attached to that creature at the beginning of your next end step',
      'return this card to the battlefield attached to that creature at the beginning of the next end step and draw a card',
    ],
    parse: (ctx, pos) => {
      const r = pattern(
        /return this card to the battlefield attached to that creature at the beginning of the next end step(?![\p{L}\p{N}])(?!\s+and(?![\p{L}\p{N}]))/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      const clause = makeClause(
        'effect.return-this-card-attached-delayed',
        'delayedReturnThisCardAttached',
        {},
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * `effect.return-at-upkeep`: "return it to the battlefield under its owner's control at the beginning of your next upkeep" (D-284, CR 603.7, 603.7c, 400.7, 110.2): the card
 * a creature became when it died, brought back by a delayed triggered ability the instruction creates. "It" is read here against the one noun the clause names; the lowering
 * reads it as the card of a creature that died (a trigger of `~` dying) and refuses it anywhere else. The control is stated ("under its owner's control" or "under your
 * control", CR 110.2a) and the time is the controller's next upkeep: no other step, no "the next upkeep" (whoever's), no "tapped" is read.
 */
export const EFFECT_RETURN_AT_UPKEEP = quietly(
  defineRule<Clauses>({
    id: 'effect.return-at-upkeep',
    family: 'effect',
    leading: ['return'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7 (General)',
      'CR 110.2 (Permanents)',
    ],
    examples: [
      "return it to the battlefield under its owner's control at the beginning of your next upkeep",
      'return it to the battlefield under its owner’s control at the beginning of your next upkeep',
      'return it to the battlefield under your control at the beginning of your next upkeep',
    ],
    rejects: [
      "return it to the battlefield under its owner's control",
      "return it to the battlefield under its owner's control at the beginning of the next upkeep",
      "return it to the battlefield under its owner's control at the beginning of the next end step",
      "return it to the battlefield under its owner's control at the beginning of your upkeep",
      "return it to the battlefield under its owner's control at the beginning of your next end step",
      "return it to the battlefield under its owner's control at the beginning of your next upkeep and draw a card",
      "return it to the battlefield tapped under its owner's control at the beginning of your next upkeep",
      'return it to the battlefield at the beginning of your next upkeep',
      "return it to its owner's hand at the beginning of your next upkeep",
      "return them to the battlefield under their owners' control at the beginning of your next upkeep",
      "return that card to the battlefield under its owner's control at the beginning of your next upkeep",
      "return target creature card to the battlefield under its owner's control at the beginning of your next upkeep",
      "return it to the battlefield under his owner's control at the beginning of your next upkeep",
      "return it to the battlefield under its owner's control at the beginning of your next turn",
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('return '),
        family<IrNoun>('noun', { only: ['noun.it'] }),
        literal(' to the battlefield'),
        UNDER_CONTROL,
        pattern(/ at the beginning of your next upkeep(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects, , whose] = r.value;
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose,
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.return-at-upkeep',
      };
      const clause = makeClause(
        'effect.return-at-upkeep',
        'delayedReturnAtUpkeep',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * "Return that card to its owner's hand at the beginning of the next end step" / "return it to its owner's hand at the beginning of the next end step" in a dies trigger
 * (D-599; CR 603.7, 603.7c, 400.7, 603.10a). "It" is the card the dying creature became; the lowering refuses it outside a dies trigger.
 */
export const EFFECT_RETURN_TO_HAND_DELAYED = quietly(
  defineRule<Clauses>({
    id: 'effect.return-to-hand-delayed',
    family: 'effect',
    leading: ['return'],
    cites: ['CR 603.7 (Handling Triggered Abilities)', 'CR 400.7 (General)'],
    examples: [
      "return that card to its owner's hand at the beginning of the next end step",
      'return that card to its owner’s hand at the beginning of the next end step',
      "return it to its owner's hand at the beginning of the next end step",
      'return it to its owner’s hand at the beginning of the next end step',
    ],
    rejects: [
      "return that card to its owner's hand",
      "return that card to its owner's hand at the beginning of your next end step",
      "return that card to its owner's hand at the beginning of the next upkeep",
      "return it to its owner's hand at the beginning of the next upkeep",
      "return it to its owner's hand at the beginning of your next end step",
      "return it to its owner's hand at the beginning of the next end step and draw a card",
      "return them to their owner's hand at the beginning of the next end step",
      "return that card to its owner's graveyard at the beginning of the next end step",
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('return '),
        family<IrNoun>('noun', { only: ['noun.that-card', 'noun.it'] }),
        pattern(/ to its owner['’]s hand at the beginning of the next end step(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects] = r.value;
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'hand',
        whose: 'owner',
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.return-to-hand-delayed',
      };
      const clause = makeClause(
        'effect.return-to-hand-delayed',
        'delayedReturnToHand',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

/**
 * `effect.return-to-battlefield-delayed` (issue 81, Avacyn, Angel of Horror): "return that card to the battlefield under your control at the beginning of the next end step" in the effect
 * of a "dies" trigger (CR 603.7, 603.7c, 603.10a, 400.7): the card that died, put onto the battlefield under the control of the controller of the ability at the next end step. "It" is
 * the card the dying permanent became (`it` is `effect.return-delayed`); the lowering refuses it outside a dies trigger. "Under your control" may be left out (Daretti, Scrap Savant's emblem). Not read: another time, another control, "tapped", a group of cards.
 */
export const EFFECT_RETURN_TO_BATTLEFIELD_DELAYED = quietly(
  defineRule<Clauses>({
    id: 'effect.return-to-battlefield-delayed',
    family: 'effect',
    leading: ['return'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.10a (Handling Triggered Abilities)',
      'CR 400.7 (General)',
    ],
    examples: [
      'return that card to the battlefield under your control at the beginning of the next end step',
      // Daretti, Scrap Savant's emblem: without control words the card enters under the control of the player who controls the ability (CR 110.2a), the same player here.
      'return that card to the battlefield at the beginning of the next end step',
    ],
    rejects: [
      'return it to the battlefield under your control at the beginning of the next end step',
      'return that card to the battlefield at the beginning of your next end step',
      'return that card to the battlefield tapped at the beginning of the next end step',
      'return that card to the battlefield under your control',
      "return that card to the battlefield under its owner's control at the beginning of the next end step",
      'return that card to the battlefield under your control at the beginning of your next end step',
      'return that card to the battlefield under your control at the beginning of the next upkeep',
      'return that card to the battlefield tapped under your control at the beginning of the next end step',
      'return them to the battlefield under your control at the beginning of the next end step',
      'return that card to the battlefield under your control at the beginning of the next end step and draw a card',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('return '),
        family<IrNoun>('noun', { only: ['noun.that-card'] }),
        pattern(
          / to the battlefield(?: under your control)? at the beginning of the next end step(?![\p{L}\p{N}])/iu,
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects] = r.value;
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: 'you',
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.return-to-battlefield-delayed',
      };
      const clause = makeClause(
        'effect.return-to-battlefield-delayed',
        'delayedReturnToBattlefield',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

export const FLICKER_RULES = [
  EFFECT_FLICKER,
  EFFECT_FLICKER_IF_YOU_DO,
  EFFECT_RETURN_DELAYED,
  EFFECT_RETURN_THIS_CARD_DELAYED,
  EFFECT_RETURN_THIS_CARD_ATTACHED_DELAYED,
  EFFECT_RETURN_AT_UPKEEP,
  EFFECT_RETURN_TO_HAND_DELAYED,
  EFFECT_RETURN_TO_BATTLEFIELD_DELAYED,
];
