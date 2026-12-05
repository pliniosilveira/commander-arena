/** The props every battlefield row takes. */
import type { ObjectId, ObjectView } from '@commander-arena/engine';
import type { CombatRole, RowKind } from './resolve';

export interface RowProps {
  readonly kind: RowKind;
  readonly objects: readonly ObjectView[];
  readonly roles: ReadonlyMap<string, CombatRole>;
  /** Auras and Equipment by the host they hang under (`splitAttachments`). */
  readonly attachments: ReadonlyMap<ObjectId, readonly ObjectView[]>;
}
