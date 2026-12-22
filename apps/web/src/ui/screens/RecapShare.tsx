/** The two ways to take a recap along (issue 1222): a picture to save and a text to paste. Both are made in the browser. */
import type { GameView } from '@commander-arena/engine';
import { useRef, useState } from 'react';
import type { Snapshot } from '../../game/protocol';
import type { GameRecap } from '../../game/recap-types';
import { seatTone } from '../board/seat-tone';
import { copyText } from '../import/download';
import { recapPicture } from './recap-picture';
import { shareRecap, shareText } from './recap-share';

interface RecapShareProps {
  readonly recap: GameRecap;
  readonly view: GameView;
  readonly playOn?: Snapshot['playOn'];
}

export function RecapShare({ recap, view, playOn }: RecapShareProps) {
  const [message, setMessage] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const share = () => shareRecap(recap, view, playOn);

  const save = async () => {
    const picture =
      box.current === null
        ? null
        : await recapPicture(
            {
              share: share(),
              recap,
              reader: { viewer: view.viewer, seatCount: view.seats.length },
              toneOf: (seat) => seatTone(view, seat),
            },
            box.current,
          ).catch(() => null);
    if (picture === null) {
      setMessage('This browser could not make the picture.');
      return;
    }
    const url = URL.createObjectURL(picture);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'commander-arena-recap.png';
    link.click();
    // The browser reads the address after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMessage('The picture was saved.');
  };

  const copy = async () => {
    const ok = await copyText(shareText(share()));
    setMessage(ok ? 'The summary was copied.' : 'The clipboard is not available here.');
  };

  return (
    <div className="recap-share" ref={box}>
      <button type="button" className="scr-btn" onClick={() => void save()}>
        Save picture
      </button>
      <button type="button" className="scr-btn" onClick={() => void copy()}>
        Copy as text
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
