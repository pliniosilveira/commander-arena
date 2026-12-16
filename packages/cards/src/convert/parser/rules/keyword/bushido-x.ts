/**
 * Keyword rule of Fumiko the Lowblood: "~ has bushido X, where X is the number of attacking creatures." (CR 702.45a, 107.3c). A printed keyword with a variable number, the line
 * defining X as it says it; the engine reads the number as the bushido trigger resolves, so the lowering keeps only the amount it runs.
 */
import { literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrAmount, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const WHERE_X = family<IrAmount>('amount', { only: ['amount.where-x'] });

/**
 * `keyword.self-has-bushido-x`: "~ has bushido X, where X is ...", the card's own line (CR 702.45a: "Bushido N" means "Whenever this creature blocks or becomes blocked, it gets +N/+N
 * until end of turn", 107.3c: the text says what X is). The amount is the sentence's definition of X; the lowering refuses any amount the engine's bushido does not read. Not read:
 * another subject, a number instead of X, a line that goes on, other words than bushido.
 */
export const KEYWORD_SELF_HAS_BUSHIDO_X = defineRule<readonly IrKeyword[]>({
  id: 'keyword.self-has-bushido-x',
  family: 'keyword',
  leading: ['~'],
  cites: ['CR 702.45a (Bushido)', 'CR 107.3c (Numbers and Symbols)', 'CR 506.4 (Combat)'],
  examples: [
    '~ has bushido X, where X is the number of attacking creatures.',
    '~ has bushido X, where X is the number of creatures you control.',
    '~ has bushido X, where X is the number of attacking creatures',
  ],
  rejects: [
    '~ has bushido 2, where X is the number of attacking creatures.',
    '~ has bushido X.',
    '~ has bushido X, where X is the number of attacking creatures. Flying',
    '~ has bushido X where X is the number of attacking creatures.',
    '~ has flanking X, where X is the number of attacking creatures.',
    'Other creatures you control have bushido X, where X is the number of attacking creatures.',
    '~ has bushido X, where X is',
    'Bushido X, where X is the number of attacking creatures.',
  ],
  parse: map(
    node<IrAmount, IrKeyword>(
      'keyword.self-has-bushido-x',
      map(
        sequence(
          pattern(/~ has bushido x(?![\p{L}\p{N}])/iu),
          literal(', '),
          WHERE_X,
          optional(literal('.'), null),
        ),
        ([, , amount]) => amount,
      ),
      (amount) => ({ kind: 'keyword', name: 'bushido', params: [amount] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const BUSHIDO_X_KEYWORD_RULES = [KEYWORD_SELF_HAS_BUSHIDO_X];
