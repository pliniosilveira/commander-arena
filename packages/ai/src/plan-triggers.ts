/**
 * The replan triggers of `PlannedAgent` (issue 624). Each is one simple rule, checked at a priority decision while
 * a plan is in force. A hard trigger is a certain fact (the plan cannot go on as written) and goes straight to the
 * planner. A soft trigger is a change the plan may or may not have allowed for; the checker model is asked first
 * whether the plan still holds, and a "holds" answer keeps it (the agent then takes the change as its new baseline,
 * so the same change does not ask twice).
 *
 * Hard:
 * - `step-illegal`: in the seat's own main phase with an empty stack, the next step matches no legal action.
 * - `object-gone`: a step not yet taken, a response or a block names an object that is in no zone of the view
 *   (it changed zones, so it is a new object, CR 400.7). An attacker the plan casts first is not gone.
 *
 * Soft:
 * - `opponent-spell`: on top of the stack is an opponent's spell that no response of the plan answers, or an
 *   opponent's spell or ability that targets the seat or one of its permanents; once for each stack object.
 * - `creature-died`: a creature the seat controlled when the plan was made is no longer on the battlefield.
 * - `life-drop`: the seat lost at least 5 life, or a quarter of its life, since the plan was made.
 * - `new-threat`: an opponent's creature with power 3 or more, or a planeswalker, entered since the plan was made.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { responseFires } from './plan-match';
import type { Plan, PlanStep } from './plan-types';

export type TriggerRule =
  | 'step-illegal'
  | 'object-gone'
  | 'opponent-spell'
  | 'creature-died'
  | 'life-drop'
  | 'new-threat';

export interface Trigger {
  readonly rule: TriggerRule;
  readonly hard: boolean;
  /** What changed, in words: sent to the checker and the planner, and written in the log. */
  readonly text: string;
}

/** What the board was when the plan was made (or when the checker last said it holds). */
export interface Baseline {
  readonly battlefield: ReadonlySet<string>;
  readonly myCreatures: ReadonlySet<string>;
  readonly life: number;
}

export const LIFE_DROP_MIN = 5;

const isCreature = (o: ObjectView) => o.types.includes('creature');

export function baselineOf(view: GameView): Baseline {
  const me = view.viewer;
  return {
    battlefield: new Set(view.battlefield.map((o) => o.id)),
    myCreatures: new Set(
      view.battlefield.filter((o) => o.controller === me && isCreature(o)).map((o) => o.id),
    ),
    life: view.seats.find((s) => s.id === me)?.life ?? 0,
  };
}

function idsInView(view: GameView): Set<string> {
  return new Set(
    [
      ...view.battlefield,
      ...view.stack,
      ...view.exile,
      ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
    ].map((o) => o.id),
  );
}

/** The ids the rest of the plan still needs, except attackers the plan casts first. */
function neededIds(plan: Plan, rest: readonly PlanStep[], castNames: ReadonlyMap<string, unknown>) {
  const ids: string[] = [];
  for (const s of rest) {
    if (s.object !== null) ids.push(s.object);
    for (const t of s.targets) if (t.object !== null && t.object !== 'trigger') ids.push(t.object);
    for (const a of s.attacks) if (!castNames.has(a.attacker)) ids.push(a.attacker);
  }
  for (const r of plan.responses) ids.push(r.object);
  for (const b of plan.blocks) ids.push(b.blocker);
  return ids;
}

export interface TriggerInput {
  readonly view: GameView;
  readonly plan: Plan;
  /** The steps not taken yet. */
  readonly rest: readonly PlanStep[];
  readonly baseline: Baseline;
  readonly castNames: ReadonlyMap<string, unknown>;
  /** True when the next step is a play that matches no legal action now (the agent checks it). */
  readonly stepIllegal: boolean;
  /** Stack objects a trigger already looked at. */
  readonly seenStack: ReadonlySet<string>;
}

/** The first trigger that fires, hard ones first, or null. */
export function replanTrigger(input: TriggerInput): Trigger | null {
  const { view, plan, rest, baseline } = input;
  const me = view.viewer;
  if (input.stepIllegal) {
    return { rule: 'step-illegal', hard: true, text: 'the next step of the plan is not legal now' };
  }
  const present = idsInView(view);
  const gone = neededIds(plan, rest, input.castNames).find((id) => !present.has(id));
  if (gone !== undefined) {
    return { rule: 'object-gone', hard: true, text: `${gone}, which the plan uses, is gone` };
  }
  const top = view.stack[view.stack.length - 1];
  if (top !== undefined && top.controller !== me && !input.seenStack.has(top.id)) {
    const aimed = top.targets.some(
      (t) =>
        (t.kind === 'player' && t.seat === me) ||
        (t.kind === 'object' && view.battlefield.some((o) => o.id === t.id && o.controller === me)),
    );
    const answered = plan.responses.some((r) => responseFires(r, top, view));
    if (!answered && (aimed || top.abilitySource === undefined)) {
      return {
        rule: 'opponent-spell',
        hard: false,
        text: `seat ${top.controller} put ${top.name} (${top.id}) on the stack${aimed ? ', aimed at you or your permanent' : ''}, and no response of the plan answers it`,
      };
    }
  }
  const died = [...baseline.myCreatures].find((id) => !view.battlefield.some((o) => o.id === id));
  if (died !== undefined) {
    return {
      rule: 'creature-died',
      hard: false,
      text: `your creature ${died} left the battlefield`,
    };
  }
  const life = view.seats.find((s) => s.id === me)?.life ?? 0;
  const lost = baseline.life - life;
  if (lost >= Math.max(LIFE_DROP_MIN, Math.ceil(baseline.life / 4))) {
    return { rule: 'life-drop', hard: false, text: `you lost ${lost} life (now ${life})` };
  }
  const threat = view.battlefield.find(
    (o) =>
      o.controller !== me &&
      !baseline.battlefield.has(o.id) &&
      (o.types.includes('planeswalker') || (isCreature(o) && (o.power ?? 0) >= 3)),
  );
  if (threat !== undefined) {
    return {
      rule: 'new-threat',
      hard: false,
      text: `seat ${threat.controller}'s ${threat.name} (${threat.id}) entered the battlefield`,
    };
  }
  return null;
}
