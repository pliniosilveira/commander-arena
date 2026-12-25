/**
 * Agreeing on the plan (issue 1175): the conversation with the DM, the plan on the table (its public part only: the secret notes
 * are never shown), the cost estimate for its scenes, a box to ask for changes, and Accept.
 */
import { useState } from 'react';
import { dollars } from '../../campaign/estimate';
import type { CampaignPlan, CampaignState } from '../../campaign/schema';
import { Paragraphs } from './Paragraphs';

export interface PlanViewProps {
  readonly state: CampaignState;
  /** The estimated cost of the plan's scenes, in dollars. */
  readonly estimate: (scenes: number) => number;
  readonly onAsk: (message: string) => void;
  readonly onAccept: () => void;
  readonly busy?: boolean;
}

function PlanCard({ plan }: { plan: CampaignPlan }) {
  return (
    <article className="cmp-plan" aria-label="The plan">
      <h3>{plan.title}</h3>
      <Paragraphs text={plan.pitch} />
      <dl className="cmp-plan-facts">
        <dt>Setting</dt>
        <dd>{plan.setting}</dd>
        <dt>Tone</dt>
        <dd>{plan.tone}</dd>
        <dt>Difficulty</dt>
        <dd>{plan.difficulty}</dd>
        <dt>Length</dt>
        <dd>
          {plan.battles === 1 ? '1 battle' : `${plan.battles} battles`} in about {plan.scenes}{' '}
          scenes
        </dd>
      </dl>
    </article>
  );
}

export function PlanView({ state, estimate, onAsk, onAccept, busy }: PlanViewProps) {
  const [message, setMessage] = useState('');
  const plan = state.plan;
  const send = () => {
    if (message.trim() === '') return;
    onAsk(message.trim());
    setMessage('');
  };
  return (
    <section className="cmp-planning" aria-labelledby="cmp-plan-h">
      <h2 id="cmp-plan-h">
        {state.chapter > 1 ? `Chapter ${state.chapter}: the plan` : 'The plan'}
      </h2>
      <div className="cmp-talk" aria-live="polite">
        {state.talk.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the conversation only grows
          <div key={i} className={`cmp-talk-line cmp-from-${line.from}`}>
            <strong>{line.from === 'dm' ? 'Claude' : 'You'}: </strong>
            {line.text}
          </div>
        ))}
        {busy && <p className="cmp-help">Claude is writing the plan…</p>}
      </div>
      {plan !== null && (
        <>
          <PlanCard plan={plan} />
          <p className="cmp-help cmp-estimate">
            Estimated cost of the story: about {dollars(estimate(plan.scenes))} for {plan.scenes}{' '}
            scenes, a rough guess until real campaigns are measured. Not included: building{' '}
            {plan.battles === 1 ? 'the enemy deck' : `${plan.battles} enemy decks`}, one per battle,
            and letting Claude play a boss.
          </p>
        </>
      )}
      <label className="cmp-field">
        <span>{plan === null ? 'Your request' : 'Anything to change?'}</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={message}
          disabled={busy}
          placeholder="Make it darker, more battles, a dragon as the villain…"
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
          }}
        />
      </label>
      <div className="cmp-row">
        <button
          type="button"
          className="scr-btn"
          disabled={busy || message.trim() === ''}
          onClick={send}
        >
          Ask for changes
        </button>
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={busy || plan === null}
          onClick={onAccept}
        >
          Accept this plan and begin
        </button>
      </div>
    </section>
  );
}
