/** A zone the zone viewer opens (`ZoneViewer.tsx`), from a strip or a pile. */
export type ZoneRef =
  | { readonly kind: 'graveyard'; readonly seat: number }
  | { readonly kind: 'command'; readonly seat: number }
  | { readonly kind: 'exile'; readonly seat: number }
  | { readonly kind: 'phased' }
  /** The graveyards that hold a legal target of a pending targets question (#467): one list, each card marked with its owner. */
  | { readonly kind: 'graveyards' }
  /** The cards a pending chooseCards question lists (a library search): not a zone of the board. */
  | { readonly kind: 'cards' };
