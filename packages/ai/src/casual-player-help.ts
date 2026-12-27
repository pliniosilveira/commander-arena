/**
 * "Target player draws two cards", "Target player gains 3 life": an effect that helps the player it targets. The target
 * scoring in `casual-choices.ts` ranks an opponent first for every player slot, which suits damage, discard and life
 * loss and hands the opponent the cards or the life of a helpful one (the AI pilot games, Deep Analysis aimed at the
 * opponent twice). As in `casual-helpful.ts` the view carries only rules text, so "helps" is read from the sentence of
 * the slot: the one that names "target player" (in the slot's own mode, for a modal spell), whose verb is a helping one
 * (draws, gains life, creates, scries, investigates, puts a card into their hand) and with none of the words that hurt
 * (discards, loses, sacrifices, mills, damage, exile, can't). A sentence the agent cannot read stays hostile, the old
 * behaviour: a sentence that both helps and hurts ("draws two cards and loses 2 life") is read as hostile.
 */
import type {
  ChosenTarget,
  GameView,
  ObjectView,
  TargetChoiceSpec,
  TargetsDecision,
} from '@commander-arena/engine';
import { findObject, withoutReminder } from './casual-view';

const SUBJECT = /\btarget player\b/i;
const HELPS =
  /\btarget player (?:may )?(?:draws?|gains? (?:\d+|X|that much) life|creates?|scry|scries|investigates?|puts? [^.]* into (?:their|his or her) hand|searches their library for a card, then shuffles and puts that card on top)\b|creatures target player controls get \+/i;
const HURTS = /\b(?:discards?|loses?|sacrifices?|mills?|damage|exiles?|can't|cannot)\b/i;

/** The text of the slot: its mode's text for a modal spell (the view's `modeTexts`), else the whole rules text. */
function slotText(source: ObjectView, spec: TargetChoiceSpec): string {
  const mode = spec.mode === undefined ? undefined : source.modeTexts?.[spec.mode];
  return mode ?? source.oracleText;
}

/** Whether the first sentence of `text` that names "target player" helps that player (see the module comment). */
export function helpsTargetPlayer(text: string): boolean {
  for (const sentence of withoutReminder(text).split(/(?<=\.)\s+|\n/)) {
    if (SUBJECT.test(sentence)) return HELPS.test(sentence) && !HURTS.test(sentence);
  }
  return false;
}

/**
 * The player target of a slot whose effect helps its target, or null when the slot is not read as helpful (the
 * caller then ranks the targets as it did). Only slots that list the agent itself as a legal target are read.
 */
export function helpedPlayer(
  view: GameView,
  d: TargetsDecision,
  spec: TargetChoiceSpec,
): ChosenTarget | null {
  const self = spec.legal.find((t) => t.kind === 'player' && t.seat === view.viewer);
  if (self === undefined) return null;
  const source = findObject(view, d.source);
  if (source === undefined) return null;
  return helpsTargetPlayer(slotText(source, spec)) ? self : null;
}

/** "Choose two target players. Each of them searches their library for a card ...": the agent and, since two are needed, the first opponent the slot offers. */
const TUTOR_PAIR = /choose two target players\. each of them searches their library/i;

export function tutorPair(view: GameView, d: TargetsDecision): ChosenTarget[] | null {
  const [spec] = d.specs;
  if (spec === undefined || d.specs.length !== 1) return null;
  if (!TUTOR_PAIR.test(findObject(view, d.source)?.oracleText ?? '')) return null;
  const self = spec.legal.find((t) => t.kind === 'player' && t.seat === view.viewer);
  const other = spec.legal.find((t) => t.kind === 'player' && t.seat !== view.viewer);
  return self === undefined || other === undefined ? null : [self, other];
}
