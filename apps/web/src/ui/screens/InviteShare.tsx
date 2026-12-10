/**
 * The invite link of a multiplayer table (SPEC 4.5, issue 753 step 3): the link to read, a button that copies it, and on browsers
 * that can share (most phones) a button that opens the system's share sheet (Web Share API), to send it by any chat app.
 */
import { useEffect, useRef, useState } from 'react';

/** The members of `navigator` this needs; a test passes its own. */
export interface ShareNavigator {
  readonly clipboard?: { writeText(text: string): Promise<void> };
  share?(data: { title?: string; text?: string; url?: string }): Promise<void>;
  canShare?(data: { url?: string }): boolean;
}

export function canShareLink(nav: ShareNavigator | undefined, url: string): boolean {
  if (nav?.share === undefined) return false;
  try {
    return nav.canShare === undefined || nav.canShare({ url });
  } catch {
    return false;
  }
}

export function InviteShare({
  link,
  hostName,
  nav = typeof navigator === 'undefined' ? undefined : (navigator as ShareNavigator),
}: {
  link: string;
  hostName: string;
  nav?: ShareNavigator | undefined;
}) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  function show(result: 'yes' | 'failed') {
    setCopied(result);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2500);
  }

  async function copy() {
    try {
      if (nav?.clipboard === undefined) throw new Error('no clipboard');
      await nav.clipboard.writeText(link);
      show('yes');
    } catch {
      // No clipboard (an old browser, or a page not allowed to write it): select the link so the player can copy it by hand.
      input.current?.select();
      show('failed');
    }
  }

  async function share() {
    try {
      await nav?.share?.({
        title: 'Commander Arena',
        text: `${hostName} invites you to a game of Commander.`,
        url: link,
      });
    } catch {
      // The player closed the share sheet: nothing to do.
    }
  }

  return (
    <div className="lobby-invite">
      <input
        ref={input}
        className="scr-input lobby-invite-link"
        readOnly
        value={link}
        aria-label="Invite link"
        data-testid="invite-link"
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className="lobby-invite-actions">
        <button type="button" className="scr-btn scr-btn-primary" onClick={() => void copy()}>
          {copied === 'yes' ? 'Copied!' : 'Copy link'}
        </button>
        {canShareLink(nav, link) && (
          <button type="button" className="scr-btn" onClick={() => void share()}>
            Share…
          </button>
        )}
      </div>
      {copied === 'failed' && (
        <p className="scr-help" role="status">
          This browser would not copy it: the link is selected, copy it by hand.
        </p>
      )}
    </div>
  );
}
