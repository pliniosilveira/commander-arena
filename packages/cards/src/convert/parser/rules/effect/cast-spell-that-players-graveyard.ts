import { pattern } from '../../combinators';
import type { IrFlag, IrNoun, Span } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

function flag(rule: string, value: boolean, span: Span): IrFlag {
  return { kind: 'flag', value, span, rule };
}

const ID = 'effect.cast-spell-from-that-players-graveyard-any-color';

/**
 * `effect.cast-spell-from-that-players-graveyard-any-color`: "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any
 * color to cast that spell" (Whispersteel Dagger; CR 601.2, 611.2a, 108.3, 609.4b), in an ability about a player (a combat damage trigger). One spell, chosen as it is cast and not a
 * target, from the graveyard of the player the event is about, until end of turn, paid with mana of any color. The engine's `mayCastSpells` with `graveyardOf`, `anyManaColor` and `once`. "You may"
 * is the permission's own: nobody has to cast. Not read: another graveyard, "this turn" missing, another length, "any type", several spells, another thing said of the spell, a trailing instruction.
 */
export const EFFECT_CAST_SPELL_FROM_THAT_PLAYERS_GRAVEYARD_ANY_COLOR = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
    'CR 108.3 (Owner)',
    'CR 609.4b (Effects)',
  ],
  examples: [
    "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell",
    "cast an artifact spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell",
    'you may cast a creature spell from that player’s graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell',
  ],
  rejects: [
    "you may cast a creature spell from that player's graveyard this turn",
    "you may cast a creature spell from that player's graveyard, and you may spend mana as though it were mana of any color to cast that spell",
    'you may cast a creature spell from your graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell',
    "you may cast a creature spell from an opponent's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell",
    "you may cast creature spells from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast those spells",
    "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any type to cast that spell",
    "you may cast a creature spell from that player's graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell and draw a card",
    "you may cast a creature spell from that player's graveyard until end of turn, and you may spend mana as though it were mana of any color to cast that spell",
  ],
  parse: single(
    ID,
    (ctx, pos) => {
      const head = pattern(/(?:you may )?cast an? /iu)(ctx, pos);
      if (!head.ok) return head;
      const phrase = spanned(spellPhrase(false))(ctx, head.pos);
      if (!phrase.ok) return phrase;
      const tail = pattern(
        /(?: from that player['’]s graveyard this turn, and you may spend mana as though it were mana of any color to cast that spell)(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      )(ctx, phrase.pos);
      if (!tail.ok) return tail;
      const { stackKind: _kind, zone: _zone, ...rest } = phrase.value.value;
      void _kind;
      void _zone;
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: rest,
        upTo: false,
        plural: false,
        other: false,
        span: phrase.value.span,
        rule: ID,
      };
      return { ok: true, value: objects, pos: tail.pos };
    },
    (objects) => ({
      verb: 'mayCastSpellFromThatPlayersGraveyard',
      args: { objects, anyColor: flag(ID, true, objects.span) },
    }),
  ),
});
