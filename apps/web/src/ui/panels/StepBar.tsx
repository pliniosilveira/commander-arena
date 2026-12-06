/**
 * The steps of the turn, all of them, in one bar above the hand: grouped by phase (CR 500.1: beginning,
 * precombat main, combat, postcombat main, ending), the current step lit. A click on a step that can
 * have a stop adds or removes it, for the side whose turn it is (A18).
 */
import type { StepId } from '@commander-arena/engine';
import { STOP_STEPS } from '../../policy/should-stop';
import { STEP_LABELS } from '../format';
import { useActions, useApp } from '../store-context';
import { useStepBarVisible } from './step-bar-visibility';
import { stopSide, stopSteps } from './TurnTracker';
import './panels.css';

/** The phases of a turn and their steps, in turn order (CR 500.1). A main phase has no steps: it is its own. */
export const TURN_PHASES: readonly { readonly name: string; readonly steps: readonly StepId[] }[] =
  [
    { name: 'Beginning', steps: ['untap', 'upkeep', 'draw'] },
    { name: 'Main', steps: ['precombatMain'] },
    {
      name: 'Combat',
      steps: [
        'beginningOfCombat',
        'declareAttackers',
        'declareBlockers',
        'firstStrikeDamage',
        'combatDamage',
        'endOfCombat',
      ],
    },
    { name: 'Main', steps: ['postcombatMain'] },
    { name: 'Ending', steps: ['end', 'cleanup'] },
  ];

export function StepBar() {
  const view = useApp((s) => s.snapshot?.view ?? null);
  const settings = useApp((s) => s.settings);
  const { toggleStop } = useActions();
  const visible = useStepBarVisible();
  if (view === null || !visible) return null;
  const side = stopSide(view);
  const stops = stopSteps(view, settings);
  const whose =
    side === 'mine' ? 'your' : view.seats.length > 2 ? "an opponent's" : "the opponent's";
  return (
    <nav className="pnl-stepbar" aria-label="Steps of the turn">
      {TURN_PHASES.map((phase, i) => (
        // The two main phases share a name: the position tells them apart.
        // biome-ignore lint/suspicious/noArrayIndexKey: the phases are a fixed list
        <section key={i} className="pnl-phase" aria-label={`${phase.name} phase`}>
          <span className="pnl-phase-name" aria-hidden="true">
            {phase.name}
          </span>
          <ol className="pnl-steps">
            {phase.steps.map((step) => {
              const current = view.step === step;
              const toggleable = STOP_STEPS.includes(step);
              const stopped = toggleable && stops.includes(step);
              const label = STEP_LABELS[step];
              const cls = `pnl-step${current ? ' pnl-step-current' : ''}${stopped ? ' pnl-step-stop' : ''}`;
              return (
                <li
                  key={step}
                  className="pnl-step-item"
                  aria-current={current ? 'step' : undefined}
                >
                  {toggleable ? (
                    <button
                      type="button"
                      className={cls}
                      aria-pressed={stopped}
                      title={`${stopped ? 'Remove the stop at' : 'Stop at'} ${label} on ${whose} turns`}
                      onClick={() => toggleStop(side, step)}
                    >
                      <span className="pnl-step-text">{label}</span>
                    </button>
                  ) : (
                    <span className={`${cls} pnl-step-fixed`} title={label}>
                      <span className="pnl-step-text">{label}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </nav>
  );
}
