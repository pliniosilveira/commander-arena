/**
 * "Its controller looks at the top card of that opponent's library and exiles it face down. They may play that card for as long as it remains exiled. Mana of any type can be spent to
 * cast a spell this way." (Gonti, Night Minister; CR 401.2, 406.3, 609.4b): of a trigger about a creature that damaged an opponent, one instruction its controller does (`splitSentences`
 * keeps the three sentences together). Not read: another number of cards, "you" as the actor, the permission without the mana rider.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_CONTROLLER_LOOK_EXILE_MAY_PLAY = defineRule<Clauses>({
  id: 'effect.controller-look-exile-may-play',
  family: 'effect',
  leading: ['its'],
  cites: ['CR 401.2 (Library)', 'CR 406.3 (Exile)', 'CR 609.4b (Effects)'],
  examples: [
    "its controller looks at the top card of that opponent's library and exiles it face down. they may play that card for as long as it remains exiled. mana of any type can be spent to cast a spell this way",
  ],
  rejects: [
    "its controller looks at the top card of that opponent's library and exiles it face down",
    "its controller looks at the top card of that opponent's library and exiles it face down. they may play that card for as long as it remains exiled",
    "its controller looks at the top two cards of that opponent's library and exiles them face down. they may play those cards for as long as they remain exiled. mana of any type can be spent to cast a spell this way",
    'its controller looks at the top card of their library and exiles it face down. they may play that card for as long as it remains exiled. mana of any type can be spent to cast a spell this way',
  ],
  parse: single(
    'effect.controller-look-exile-may-play',
    pattern(
      new RegExp(
        `its controller looks at the top card of that opponent['’]s library and exiles it face down\\. they may play that card for as long as it remains exiled\\. mana of any type can be spent to cast a spell this way${BOUNDARY}`,
        'iu',
      ),
    ),
    () => ({ verb: 'controllerLookExilePlay', args: {} }),
  ),
});

export const CONTROLLER_LOOK_EXILE_EFFECT_RULES = [EFFECT_CONTROLLER_LOOK_EXILE_MAY_PLAY];
