/**
 * Static rule of the creatures that are safe from some damage sources: "Prevent all damage that would be dealt to ~ by creatures." (Champion Lancer, Argothian Pixies).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.prevent-damage-to-self-by-sources';

/**
 * `static.prevent-damage-to-self-by-sources`: "Prevent all damage that would be dealt to ~ by creatures.", "... by artifact creatures.", "... by Deserts.", "... by creatures with
 * first strike." (CR 615.1, 615.6, 609.7, 604.1): the engine's `preventDamageToThis` with the `sources` the damage must come from, a plural phrase of permanents read as the source
 * is when the damage would be dealt. Not read: a source relative to another object ("creatures it's blocking"), "sources" as a noun ("artifact sources"),
 * a color chosen earlier, and any source the player controls ("by creatures you control" is the plain phrase too, but of the controller).
 */
export const STATIC_PREVENT_DAMAGE_TO_SELF_BY_SOURCES = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['prevent'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.6 (Prevention Effects)',
    'CR 609.7 (Sources of Damage)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Prevent all damage that would be dealt to ~ by creatures.',
    'Prevent all damage that would be dealt to ~ by artifact creatures.',
    'Prevent all damage that would be dealt to ~ by Deserts.',
    'Prevent all damage that would be dealt to ~ by creatures with first strike.',
    'Prevent all combat damage that would be dealt to ~ by creatures.',
    // CR 303.4: a creature with an Aura attached is "enchanted" in the plain permanent phrase (Wall of Putrid Flesh).
    'Prevent all damage that would be dealt to ~ by enchanted creatures.',
  ],
  rejects: [
    'Prevent all damage that would be dealt to ~ by creatures',
    'Prevent all damage that would be dealt to ~ by creatures it’s blocking.',
    'Prevent all damage that would be dealt to ~ by artifact sources.',
    'Prevent all damage that would be dealt to ~.',
    'Prevent all damage that would be dealt to ~ by creatures and draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/prevent all (combat |noncombat )?damage that would be dealt to /iu),
      spanned(literal('~')),
      literal(' by '),
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, self, , sources] = r.value;
    if (sources.det === 'self' || sources.filter.controller === 'you') return fail(ctx, pos);
    const word = (head[1] ?? '').trim().toLowerCase();
    const scope = word === 'combat' ? 'combat' : word === 'noncombat' ? 'noncombat' : 'all';
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', self.span, ID),
        [{ kind: 'preventDamageToThis', scope, sources: sources.filter }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PREVENT_BY_SOURCE_STATIC_RULES = [quietly(STATIC_PREVENT_DAMAGE_TO_SELF_BY_SOURCES)];
