/**
 * `static.attached-becomes-vehicle`: "Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types." (Swift Reconfiguration; CR 613.1d, 613.1f, 205.1a,
 * 205.3g, 702.122a): what an Aura gives the permanent it is attached to, in the order of the layers: its card types are replaced by artifact and its other subtypes go with the
 * types it loses (layer 4: the subtype Vehicle is the one it has now), and it has the Crew ability (layer 6). It is no creature until it is crewed (CR 301.7). Not read: another
 * card type or subtype, a number in words, "loses all abilities", a subject that is not the attached permanent, a full stop missing.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'static.attached-becomes-vehicle';

export const STATIC_ATTACHED_BECOMES_VEHICLE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 301.7 (Artifacts)',
    'CR 702.122a (Crew)',
  ],
  examples: [
    'Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types.',
    'Enchanted permanent is a Vehicle artifact with crew 3 and it loses all other card types.',
    'Enchanted creature is a Vehicle artifact with crew 2 and it loses all other card types.',
  ],
  rejects: [
    'Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types',
    'Enchanted permanent is a Vehicle artifact with crew five and it loses all other card types.',
    'Enchanted permanent is a Vehicle artifact with crew 0 and it loses all other card types.',
    'Enchanted permanent is a Vehicle artifact with crew 5 and loses all other card types.',
    'Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other abilities.',
    'Enchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types and abilities.',
    'Enchanted permanent is a Vehicle enchantment with crew 5 and it loses all other card types.',
    'Enchanted permanent is an artifact with crew 5 and it loses all other card types.',
    'Enchanted permanent is a Treasure artifact with crew 5 and it loses all other card types.',
    'Enchanted permanent is a Vehicle artifact with crew 5.',
    '~ is a Vehicle artifact with crew 5 and it loses all other card types.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.attached-permanent'] }),
      literal(' is a Vehicle artifact with '),
      pattern(/crew ([1-9]\d*)(?![\p{L}\p{N}])/u),
      literal(' and it loses all other card types.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , crew] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          { kind: 'replaceTypes', cardTypes: ['artifact'], subtypes: ['Vehicle'] },
          { kind: 'grantCrew', power: Number(crew[1]) },
        ],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
