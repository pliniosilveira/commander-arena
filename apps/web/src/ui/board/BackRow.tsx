/**
 * The back line of a battlefield, each part in an outlined zone with its name: every permanent that
 * is not a creature or a land (artifacts, enchantments, planeswalkers...), then the lands. The
 * creatures have the line of their own. Each zone is as wide as its cards; a line of the mat too
 * narrow for both wraps. An empty zone is not shown, nor the line when both are empty.
 */
import { BattlefieldRow } from './Row';
import type { RowProps } from './row-shape';
import { Zone } from './Zone';

type Props = Pick<RowProps, 'roles' | 'attachments'> & {
  readonly lands: RowProps['objects'];
  readonly others: RowProps['objects'];
};

export function BackRow({ lands, others, roles, attachments }: Props) {
  if (lands.length === 0 && others.length === 0) return null;
  return (
    <div className="board-row board-row-back" data-row="back">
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
