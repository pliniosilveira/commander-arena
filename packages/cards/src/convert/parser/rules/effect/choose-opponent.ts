/**
 * Effect rule of Slithermuse: "choose an opponent." (CR 608.2d, 102.2). The opponent is what "that player" means in the sentences after it.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.choose-an-opponent`: "choose an opponent" (CR 608.2d: the controller of the effect chooses as it resolves; CR 102.2: an opponent is a player of another team, still in the game). The
 * engine's `choosePlayer` among the opponents; with one opponent left nothing is asked. The player is what the sentences after it call "that player" (`chosenPlayer`). Not read: a
 * number of opponents ("two opponents"), a rule for the choice ("an opponent with the most life"), "target opponent", "a player", more words after it.
 */
const ID = 'effect.choose-an-opponent';

export const EFFECT_CHOOSE_AN_OPPONENT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 102.2 (Players)'],
  examples: ['choose an opponent', 'choose an opponent who controls more lands than you'],
  rejects: [
    'choose two opponents',
    'choose an opponent at random',
    'choose an opponent with the most life',
    'choose a player',
    'choose target opponent',
    'choose an opponent and draw a card',
    'choose an opponent who controls more creatures than you',
    'choose an opponent who controls more lands',
    'chooses an opponent',
  ],
  parse: (ctx, pos) => {
    // Boreas Charger (CR 608.2d): "choose an opponent who controls more lands than you": only the opponents with more lands are candidates.
    const more = spanned(
      pattern(/choose an opponent who controls more lands than you(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (more.ok) {
      return {
        ok: true,
        value: [
          makeClause(
            'effect.choose-an-opponent',
            'chooseOpponent',
            { moreThanYou: { kind: 'flag', value: true, span: more.value.span, rule: ID } },
            more.value.span,
          ),
        ],
        pos: more.pos,
      };
    }
    const r = spanned(pattern(/choose an opponent(?![\p{L}\p{N}]| at random| that | who )/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.choose-an-opponent', 'chooseOpponent', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const GIVE_ID = 'effect.an-opponent-gains-control-of-self';

/**
 * `effect.an-opponent-gains-control-of-self`: "An opponent gains control of ~." (Wishclaw Talisman; CR 608.2d: the controller of the effect chooses one of their opponents as it resolves, not
 * a target; CR 613.1b, 611.2a: a control-changing effect with no duration). Read as "choose an opponent. That player gains control of ~.": the engine's `choosePlayer` among the opponents,
 * then `gainControl` of `this` for the chosen player. Akroan Horse says "When ~ enters, an opponent gains control of it.": "it" is read as `noun.it`, which the binding pass
 * finds. Not read: another object, a duration, "each opponent", more words after it.
 */
export const EFFECT_AN_OPPONENT_GAINS_CONTROL_OF_SELF = defineRule<Clauses>({
  id: GIVE_ID,
  family: 'effect',
  leading: ['an'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 102.2 (Players)',
    'CR 613.1b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'an opponent gains control of ~',
    'An opponent gains control of ~',
    'an opponent gains control of it',
  ],
  rejects: [
    'an opponent gains control of target creature',
    'an opponent gains control of ~ until end of turn',
    'each opponent gains control of ~',
    'an opponent gain control of ~',
    'an opponent gains control of ~ and draws a card',
    'an opponent gains control of it until end of turn',
    'an opponent gains control of them',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/an opponent gains control of (~|it)(?![\p{L}\p{N}]| until| and)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const { span } = r.value;
    const it = r.value.value[1]?.toLowerCase() === 'it';
    const who = { start: span.start, end: span.start + 'an opponent'.length };
    const selfAt = span.end - (it ? 2 : 1);
    const player: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      upTo: false,
      plural: false,
      other: false,
      span: who,
      rule: GIVE_ID,
    };
    const objects: IrNoun = {
      kind: 'noun',
      det: it ? 'anaphor' : 'self',
      filter: { raw: it ? 'it' : '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: selfAt, end: span.end },
      rule: GIVE_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(GIVE_ID, 'chooseOpponent', {}, who),
        makeClause(GIVE_ID, 'gainControl', { player, objects }, span),
      ],
      pos: r.pos,
    };
  },
});

export const CHOOSE_OPPONENT_EFFECT_RULES = [
  EFFECT_CHOOSE_AN_OPPONENT,
  EFFECT_AN_OPPONENT_GAINS_CONTROL_OF_SELF,
];
