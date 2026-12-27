/**
 * Effect rules of the Aura that returns the card it enchants (issue 89, Animate Dead; CR 702.5a, 613.1f, 400.7, 303.4, 701.21). The text is one linked pair of triggered abilities: the
 * enters ability changes the enchant ability of the Aura, returns the card and attaches the Aura to it, and the leaves ability makes the creature's controller sacrifice that creature.
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/** `enchant <noun>`, as the quoted ability of an Aura says it: "enchant creature card in a graveyard", "enchant creature put onto the battlefield with ~". */
const enchantWords = (only: readonly string[]) =>
  map(sequence(literal('enchant '), family<IrNoun>('noun', { only })), ([, noun]) => noun);

/**
 * `effect.aura-swaps-enchant`: `it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~."` (CR 702.5a Enchant, 613.1f, 611.2a):
 * the Aura the ability belongs to has one enchant ability and then another. The engine's `replaceEnchant` of `this`, which lasts for as long as the Aura stays on the battlefield. The
 * lost ability is an enchant ability of a permanent or of a card in a graveyard; the gained one is "enchant [type] put onto the battlefield with ~", whose period is the quote's own. Not
 * read: another subject ("enchanted creature loses ..."), a lost or gained ability that is not an enchant ability, a quote with no period, more words after the quote, "gains" first.
 */
export const EFFECT_AURA_SWAPS_ENCHANT = defineRule<Clauses>({
  id: 'effect.aura-swaps-enchant',
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 702.5a (Enchant)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~."',
    'it loses "enchant land card in a graveyard" and gains "enchant permanent put onto the battlefield with ~."',
    'it loses "enchant creature" and gains "enchant creature put onto the battlefield with ~."',
  ],
  rejects: [
    'it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~"',
    'it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~.".',
    'it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with it."',
    'it loses "flying" and gains "enchant creature put onto the battlefield with ~."',
    'it loses "enchant creature card in a graveyard" and gains "flying."',
    'it gains "enchant creature put onto the battlefield with ~." and loses "enchant creature card in a graveyard"',
    'enchanted creature loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~."',
    'it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~." and draw a card',
    'it loses "enchant player" and gains "enchant creature put onto the battlefield with ~."',
  ],
  parse: single(
    'effect.aura-swaps-enchant',
    sequence(
      literal('it loses "'),
      enchantWords(['noun.card-in-a-graveyard', 'noun.bare-permanent']),
      literal('" and gains "'),
      enchantWords(['noun.put-onto-with-self']),
      literal('."'),
      (ctx, pos) =>
        /^(?![\p{L}\p{N}])(?!\s*(?:\.|,|and\b|then\b))/u.test(ctx.text.slice(pos))
          ? { ok: true, value: '', pos }
          : fail(ctx, pos),
    ),
    ([, loses, , gains]) => ({ verb: 'replaceEnchant', args: { loses, gains } }),
  ),
});

const RETURN_ATTACH_ID = 'effect.return-enchanted-card-attach';

/**
 * `effect.return-enchanted-card-attach`: "return enchanted creature card to the battlefield under your control and attach ~ to it" (CR 400.7, 110.2a, 303.4, 701.3): the Aura puts the
 * card it is attached to onto the battlefield under its controller's control, remembers that it did, and attaches itself to the permanent the card became. The engine's `moveToZone` of
 * `attached` with `putWithSource`, then `attach` of `this` to `moved`. Not read: another object ("target creature card"), "under its owner's control", a card that is not a creature, another
 * place to attach, more words after it.
 */
export const EFFECT_RETURN_ENCHANTED_CARD_ATTACH = defineRule<Clauses>({
  id: 'effect.return-enchanted-card-attach',
  family: 'effect',
  leading: ['return', 'put'],
  cites: ['CR 400.7 (General)', 'CR 110.2a (Permanents)', 'CR 303.4 (Auras)', 'CR 701.3 (Attach)'],
  examples: [
    'return enchanted creature card to the battlefield under your control and attach ~ to it',
    // Dance of the Dead: "put ... onto the battlefield tapped" (CR 110.5b).
    'put enchanted creature card onto the battlefield tapped under your control and attach ~ to it',
  ],
  rejects: [
    'return enchanted creature card to the battlefield under your control',
    "return enchanted creature card to the battlefield under its owner's control and attach ~ to it",
    'return enchanted creature card to the battlefield and attach ~ to it',
    'return target creature card to the battlefield under your control and attach ~ to it',
    'return enchanted card to the battlefield under your control and attach ~ to it',
    'return enchanted creature card to the battlefield under your control and attach ~ to that creature',
    'return enchanted creature card to the battlefield under your control and attach it to ~',
    'return enchanted creature card to the battlefield under your control and attach ~ to it and draw a card',
    'return enchanted creature card to your hand and attach ~ to it',
  ],
  parse: single(
    'effect.return-enchanted-card-attach',
    spanned(
      pattern(
        /(?:return enchanted creature card to the battlefield|put enchanted creature card onto the battlefield( tapped)) under your control and attach ~ to it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    ),
    ({ value, span }) => ({
      verb: 'returnEnchantedCardAttach',
      args:
        value[1] === undefined
          ? {}
          : { tapped: { kind: 'flag', value: true, span, rule: RETURN_ATTACH_ID } },
    }),
  ),
});

/**
 * `effect.controller-sacrifices-linked`: "that creature's controller sacrifices it" (CR 701.21a, 109.4, 603.10a): the controller of the creature that an effect of this permanent put onto the
 * battlefield (`effect.return-enchanted-card-attach`) sacrifices it, whoever controls it by then. The engine's `sacrifice` of `putWithThis` by its controller, which the engine checks only
 * on a face whose other ability puts a permanent onto the battlefield with `putWithSource`. Not read: another subject ("its controller sacrifices it", "you sacrifice it"), another object,
 * another verb, more words after it.
 */
export const EFFECT_CONTROLLER_SACRIFICES_LINKED = defineRule<Clauses>({
  id: 'effect.controller-sacrifices-linked',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 701.21a (Sacrifice)',
    'CR 109.4 (Objects and Players)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    "that creature's controller sacrifices it",
    'that creature’s controller sacrifices it',
  ],
  rejects: [
    "that creature's controller sacrifices",
    "that creature's controller sacrifices them",
    "that creature's controller sacrifices it and draws a card",
    "that permanent's controller sacrifices it",
    "that creature's owner sacrifices it",
    'its controller sacrifices it',
    "that creature's controller destroys it",
    "that creature's controller sacrifices another creature",
  ],
  parse: single(
    'effect.controller-sacrifices-linked',
    pattern(
      /that creature['’]s controller sacrifices it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
    ),
    () => ({ verb: 'sacrificeLinkedCreature', args: {} }),
  ),
});

/**
 * `effect.exile-put-with-self`: "exile the creature put onto the battlefield with ~" (CR 607.2, 400.7, 603.10a, 406.1): the creature that an effect of this permanent put onto the
 * battlefield, whoever controls it, is exiled; the permanent may have left (the ability looks back in time) and the creature may have gone (nothing is exiled). The engine's `exile` of
 * `putWithThis`, which the engine checks only on a face whose other ability puts a permanent onto the battlefield with `putWithSource`. Not read: "a creature", another object, a pronoun,
 * another permanent ("with target Aura"), more words after it.
 */
export const EFFECT_EXILE_PUT_WITH_SELF = defineRule<Clauses>({
  id: 'effect.exile-put-with-self',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 607.2 (Linked Abilities)',
    'CR 400.7 (General)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 406.1 (Exile)',
  ],
  examples: [
    'exile the creature put onto the battlefield with ~',
    'exile the permanent put onto the battlefield with ~',
  ],
  rejects: [
    'exile a creature put onto the battlefield with ~',
    'exile the creatures put onto the battlefield with ~',
    'exile the creature put onto the battlefield with it',
    'exile the creature put onto the battlefield with target Aura',
    'exile the creature put onto the battlefield',
    'exile the instant put onto the battlefield with ~',
    'exile the creature put onto the battlefield with ~ and draw a card',
    'exile creature put onto the battlefield with ~',
  ],
  parse: single(
    'effect.exile-put-with-self',
    pattern(
      /exile the (?:creature|permanent|artifact|enchantment|land|planeswalker) put onto the battlefield with ~(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
    ),
    () => ({ verb: 'exilePutWithSelf', args: {} }),
  ),
});

/**
 * `effect.it-becomes-aura-with-enchant`: `it becomes an Aura with "enchant creature put onto the battlefield with ~."` (CR 303.4, 702.5a Enchant, 613.1d, 613.1f; Necromancy): the permanent the
 * ability belongs to is an Aura, with that enchant ability, from now on. The engine's `becomeAura` of `this`, which lasts for as long as the permanent stays on the battlefield. The enchant
 * ability is "enchant [type] put onto the battlefield with ~", whose period is the quote's own. Or the enchant ability is not quoted and names a kind of permanent: "it becomes an Aura with
 * enchant creature" (Cloudform, Lightform, CR 702.5a). Not read: another subject ("target enchantment becomes ..."), another ability than an enchant ability, an enchant ability of another
 * kind of object, a quote with no period, a duration, more words after the quote or after the unquoted ability.
 */
export const EFFECT_IT_BECOMES_AURA_WITH_ENCHANT = defineRule<Clauses>({
  id: 'effect.it-becomes-aura-with-enchant',
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 303.4 (Enchantments)',
    'CR 702.5a (Enchant)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'it becomes an Aura with "enchant creature put onto the battlefield with ~."',
    'it becomes an Aura with "enchant permanent put onto the battlefield with ~."',
    // Cloudform, Lightform: the enchant ability is not quoted.
    'it becomes an Aura with enchant creature',
  ],
  rejects: [
    'it becomes an Aura with "enchant creature put onto the battlefield with ~"',
    'it becomes an Aura with "enchant creature put onto the battlefield with ~." until end of turn',
    'it becomes an Aura with "enchant creature put onto the battlefield with ~." and draw a card',
    'it becomes an Aura with "enchant creature put onto the battlefield with it."',
    'it becomes an Aura with "flying."',
    'it becomes an Aura with "enchant creature."',
    'it becomes an Aura with "enchant player."',
    'it becomes an Aura',
    'it becomes an Equipment with "enchant creature put onto the battlefield with ~."',
    'target enchantment becomes an Aura with "enchant creature put onto the battlefield with ~."',
    'it becomes an Aura with enchant creature until end of turn',
    'it becomes an Aura with enchant creature and flying',
    'it becomes an Aura with enchant creature, then draw a card',
    'it becomes an Aura with enchant player',
    'it becomes an Aura with enchant creature card in a graveyard',
    'it becomes an Aura with enchant target creature',
    'it becomes an Aura with flying',
  ],
  parse: single(
    'effect.it-becomes-aura-with-enchant',
    choice(
      map(
        sequence(
          pattern(/it becomes an Aura with "/iu),
          enchantWords(['noun.put-onto-with-self']),
          literal('."'),
          (ctx, pos) =>
            /^(?![\p{L}\p{N}])(?!\s*(?:\.|,|and\b|then\b|until\b))/u.test(ctx.text.slice(pos))
              ? { ok: true, value: '', pos }
              : fail(ctx, pos),
        ),
        ([, enchant]) => enchant,
      ),
      // Cloudform (CR 702.5a): "it becomes an Aura with enchant creature", the sentence's end after it.
      map(
        sequence(
          pattern(/it becomes an Aura with /iu),
          enchantWords(['noun.bare-permanent']),
          (ctx, pos) =>
            /^(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b|until\b|or\b))/u.test(ctx.text.slice(pos))
              ? { ok: true, value: '', pos }
              : fail(ctx, pos),
        ),
        ([, enchant]) => enchant,
      ),
    ),
    (enchant) => ({ verb: 'becomeAura', args: { enchant } }),
  ),
});

/**
 * `effect.for-each-attachment-attach-to-creature`: "For each Aura and Equipment you control, you may attach it to a creature you control." (Inventory Management; CR 608.2c, 701.3a,
 * 303.4b, 301.5c): the controller goes through the Auras and Equipment they control as the instruction comes up, one after the other, and may choose a creature they control for each
 * and attach it there (an Aura only to what it could enchant; one that cannot be attached stays). The engine's `forEachObject` of a choice of a creature and an `attach`. Not read: another
 * kind of permanent ("each Equipment"), another controller, "target", another host than a creature you control, no "may", "each Aura and each Equipment", another sentence or a second
 * instruction after it.
 */
export const EFFECT_FOR_EACH_ATTACHMENT_ATTACH_TO_CREATURE = defineRule<Clauses>({
  id: 'effect.for-each-attachment-attach-to-creature',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.3a (Attach)',
    'CR 303.4b (Auras)',
    'CR 301.5c (Artifacts)',
  ],
  examples: [
    'for each Aura and Equipment you control, you may attach it to a creature you control',
  ],
  rejects: [
    'for each Equipment you control, you may attach it to a creature you control',
    'for each Aura you control, you may attach it to a creature you control',
    'for each Aura and Equipment you control, attach it to a creature you control',
    'for each Aura and Equipment you control, you may attach it to target creature you control',
    'for each Aura and Equipment you control, you may attach it to a creature',
    'for each Aura and Equipment you control, you may attach it to a creature an opponent controls',
    'for each Aura and Equipment, you may attach it to a creature you control',
    'for each Aura and Equipment you control, you may attach it to a creature you control and draw a card',
    'you may attach it to a creature you control',
  ],
  parse: single(
    'effect.for-each-attachment-attach-to-creature',
    pattern(
      /for each Aura and Equipment you control, you may attach it to a creature you control(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
    ),
    () => ({ verb: 'forEachAttachmentAttach', args: {} }),
  ),
});

const MAY_PAY_UNTAP_ID = 'effect.that-player-may-pay-untap';

/**
 * `effect.that-player-may-pay-untap`: "that player may pay {1}{B}. If the player does, untap that creature" (Dance of the Dead; CR 118.3, 608.2d): the player of the trigger, the controller of
 * the enchanted creature, is asked and pays; "that creature" is the enchanted one. Plain mana only. The two sentences are kept together by the segmenter.
 */
export const EFFECT_THAT_PLAYER_MAY_PAY_UNTAP = defineRule<Clauses>({
  id: MAY_PAY_UNTAP_ID,
  family: 'effect',
  leading: ['that'],
  cites: ['CR 118.3 (Costs)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['that player may pay {1}{B}. If the player does, untap that creature'],
  rejects: [
    'that player may pay {1}{B}',
    'that player may pay {X}. If the player does, untap that creature',
    'you may pay {1}{B}. If you do, untap that creature',
    'that player may pay {1}{B}. If the player does, untap it',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('that player may pay '),
      spanned(family<IrCost>('cost', { only: ['cost.mana'] })),
      pattern(
        /\. if the player does, untap that creature(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, cost] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          MAY_PAY_UNTAP_ID,
          'thatPlayerMayPayUntap',
          {
            cost: {
              kind: 'costList',
              costs: [cost.value],
              span: cost.span,
              rule: MAY_PAY_UNTAP_ID,
            },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const AURA_GRAVEYARD_EFFECT_RULES = [
  EFFECT_THAT_PLAYER_MAY_PAY_UNTAP,
  EFFECT_IT_BECOMES_AURA_WITH_ENCHANT,
  EFFECT_AURA_SWAPS_ENCHANT,
  EFFECT_RETURN_ENCHANTED_CARD_ATTACH,
  EFFECT_CONTROLLER_SACRIFICES_LINKED,
  EFFECT_EXILE_PUT_WITH_SELF,
  EFFECT_FOR_EACH_ATTACHMENT_ATTACH_TO_CREATURE,
].map(quietly);
