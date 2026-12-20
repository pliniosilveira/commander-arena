/**
 * The player's campaigns (issue 1175): up to 3, active and finished together, each with its status, scenes and running cost.
 * Deleting one asks first, in place, and says that it cannot be undone.
 */
import { useState } from 'react';
import { CAMPAIGN_LIMITS } from '../../../worker/campaigns/rules';
import type { CampaignSummary } from '../../campaign/api';
import { dollars } from '../../campaign/estimate';

export interface CampaignListProps {
  readonly campaigns: readonly CampaignSummary[];
  readonly onOpen: (id: string) => void;
  readonly onNew: () => void;
  readonly onDelete: (id: string) => void;
  readonly busy?: boolean;
}

export function CampaignList({ campaigns, onOpen, onNew, onDelete, busy }: CampaignListProps) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const full = campaigns.length >= CAMPAIGN_LIMITS.perUser;
  return (
    <section className="cmp-list" aria-labelledby="cmp-list-h">
      <h2 id="cmp-list-h">Your campaigns</h2>
      {campaigns.length === 0 ? (
        <p className="cmp-help">
          No campaign yet. Describe the adventure you want, and Claude plans it with you.
        </p>
      ) : (
        <ul className="cmp-cards">
          {campaigns.map((c) => (
            <li key={c.id} className="cmp-card" data-status={c.status}>
              <div className="cmp-card-main">
                <h3>{c.title}</h3>
                <p className="cmp-help">
                  {c.status === 'finished' ? 'Finished story' : 'In progress'} ·{' '}
                  {c.sceneCount === 1 ? '1 scene' : `${c.sceneCount} scenes`} · cost so far{' '}
                  {dollars(c.costCents / 100)}
                </p>
              </div>
              {confirming === c.id ? (
                <div className="cmp-confirm" role="alert">
                  <p>Delete "{c.title}" and its whole story? This cannot be undone.</p>
                  <button
                    type="button"
                    className="scr-btn cmp-danger"
                    disabled={busy}
                    onClick={() => {
                      setConfirming(null);
                      onDelete(c.id);
                    }}
                  >
                    Delete it
                  </button>
                  <button type="button" className="scr-btn" onClick={() => setConfirming(null)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <div className="cmp-card-actions">
                  <button
                    type="button"
                    className="scr-btn scr-btn-primary"
                    disabled={busy}
                    onClick={() => onOpen(c.id)}
                  >
                    {c.status === 'finished' ? 'Read' : 'Continue'}
                  </button>
                  <button
                    type="button"
                    className="scr-btn"
                    disabled={busy}
                    onClick={() => setConfirming(c.id)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="cmp-row">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={full || busy}
          onClick={onNew}
        >
          New campaign
        </button>
        {full && (
          <span className="cmp-help">
            You have {CAMPAIGN_LIMITS.perUser} campaigns, the most an account keeps. Delete one to
            start another.
          </span>
        )}
      </div>
    </section>
  );
}
