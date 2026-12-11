/** A zone the zone viewer opens (`ZoneViewer.tsx`), from a strip or a pile. */
export type ZoneRef =
  | { readonly kind: 'graveyard'; readonly seat: number }
  | { readonly kind: 'command'; readonly seat: number }
  /** `also`: cards of other players in exile the viewer may play (an effect lets them), listed with this seat's own. */
  | { readonly kind: 'exile'; readonly seat: number; readonly also?: readonly string[] }
  | { readonly kind: 'phased' }
  /** The graveyards that hold a legal target of a pending targets question (#467): one list, each card marked with its owner. */
  | { readonly kind: 'graveyards' }
  /** The cards a pending chooseCards question lists (a library search): not a zone of the board. */
  | { readonly kind: 'cards' };
