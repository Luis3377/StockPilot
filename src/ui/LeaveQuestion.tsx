import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { setLeaveGuard, type LeaveTarget } from '../lib/leaveGuard';
import { Button } from './Button';
import { DISCARD_QUESTION, Dialog } from './Dialog';

/**
 * For a page that is a form: while `unsaved` is true, going to another screen first asks
 * "Discard what you’ve typed?", in the dialogs' words (SP-041). "Keep editing" stays on the page
 * with everything as typed; "Discard" goes where the person was going. Render what it returns.
 */
export function useLeaveQuestion(unsaved: boolean): ReactNode {
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState<LeaveTarget | null>(null);

  useEffect(() => {
    if (!unsaved) return;
    setLeaveGuard(setLeaving);
    return () => setLeaveGuard(null);
  }, [unsaved]);

  const discard = () => {
    const target = leaving;
    setLeaving(null);
    // Off first, so the navigation below isn't asked about again.
    setLeaveGuard(null);
    if (!target) return;
    if ('to' in target) navigate(target.to);
    else window.history.go(target.delta);
  };

  return (
    <Dialog
      open={leaving !== null}
      onClose={() => setLeaving(null)}
      title={DISCARD_QUESTION.title}
      size="sm"
      // The question is answered, not typed in.
      confirmDiscard={false}
      testId="leave-confirm"
      footer={
        <>
          <Button variant="danger" onClick={discard} data-testid="discard-yes">
            {DISCARD_QUESTION.discard}
          </Button>
          <Button variant="primary" onClick={() => setLeaving(null)} data-testid="discard-no" data-autofocus>
            {DISCARD_QUESTION.keep}
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-2">{DISCARD_QUESTION.detail}</p>
    </Dialog>
  );
}
