/**
 * The back of a battlefield, each part in an outlined zone with its name: every permanent that is not
 * a creature or a land (artifacts, enchantments, planeswalkers...), then, toward the outer edge of
 * the mat, the lands. The zones stand one under the other, below the creatures, all as wide as the
 * widest of them (`.board-field-track`). An empty zone is not shown, nor the back when both are empty.
 */
import { BattlefieldRow } from './Row';
import type { RowProps } from './row-shape';
import { Zone } from './Zone';

type Props = Pick<RowProps, 'roles' | 'attachments'> & {
  readonly lands: RowProps['objects'];
  readonly others: RowProps['objects'];
  /** The back is above the creatures (a mat on the far side): the lands come first, at the outer edge. */
  readonly above?: boolean;
};

export function BackRow({ lands, others, roles, attachments, above = false }: Props) {
  if (lands.length === 0 && others.length === 0) return null;
  return (
    <div className={`board-row board-row-back${above ? ' is-above' : ''}`} data-row="back">
      {others.length > 0 && (
        <Zone name="Artifacts and enchantments" className="board-back-others">
          <BattlefieldRow kind="other" objects={others} roles={roles} attachments={attachments} />
        </Zone>
      )}
      {lands.length > 0 && (
        <Zone name="Lands" className="board-back-lands">
          <BattlefieldRow kind="land" objects={lands} roles={roles} attachments={attachments} />
        </Zone>
      )}
    </div>
  );
}
