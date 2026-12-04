/**
 * The back line of a battlefield: the lands and, a small gap apart, every other permanent
 * (artifacts, enchantments, planeswalkers...). The creatures have the line of their own. Each part
 * is as wide as its cards on one line; a line of the mat narrower than that wraps it.
 */
import { BattlefieldRow } from './Row';
import type { RowProps } from './row-shape';

type Props = Pick<RowProps, 'roles' | 'attachments'> & {
  readonly lands: RowProps['objects'];
  readonly others: RowProps['objects'];
};

export function BackRow({ lands, others, roles, attachments }: Props) {
  const both = lands.length > 0 && others.length > 0;
  return (
    <div className={`board-row board-row-back${both ? ' has-both' : ''}`} data-row="back">
      {lands.length > 0 && (
        <div className="board-back-lands">
          <BattlefieldRow kind="land" objects={lands} roles={roles} attachments={attachments} />
        </div>
      )}
      {others.length > 0 && (
        <div className="board-back-others">
          <BattlefieldRow kind="other" objects={others} roles={roles} attachments={attachments} />
        </div>
      )}
    </div>
  );
}
