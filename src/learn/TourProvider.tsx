// The Learning Center's provider: starts lessons, decides which browser tab runs the active one,
// shows the welcome to new users, and renders the running lesson (TourRunner) in the owning tab.
// Progress lives in Settings.tutorial; practice lessons use the separate practice dataset.

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CirclePlay, GraduationCap, MonitorSmartphone, TriangleAlert } from 'lucide-react';
import { store, useAppState } from '../data/store';
import { scannerEnabled } from '../ai/config';
import { pauseLesson, startLesson, type ActiveLesson } from './progress';
import { lessonById, pathFor, resumeCandidate, stepsFor } from './lessons';
import type { StaticEnv } from './types';
import { ADOPT_AFTER_MS, TAB_ID, claimLesson, hasLocks, holdsLesson, releaseLesson, subscribeOwnership, waitUntilLessonFree } from './session';
import { TourContext, saveProgress, useTour, type StartOptions, type TourApi } from './tourContext';
import { TourRunner } from './TourRunner';
import { Dialog } from '../ui/Dialog';
import { useDialogs } from '../pages/dialogs/DialogHub';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { CrashProbe, ErrorBoundary } from '../ui/ErrorBoundary';

export { useTour } from './tourContext';

const counts = (): ActiveLesson['baseline'] => {
  const d = store.getState().data;
  return { items: d.items.length, sales: d.sales.length, lots: d.lots.length, bidPlans: d.bidPlans.length };
};

export function TourProvider({ children }: { children: ReactNode }) {
  const settings = useAppState((s) => s.settings);
  const toast = useToast();
  const navigate = useNavigate();
  const progress = settings.tutorial;
  const staticEnv: StaticEnv = useMemo(() => ({ settings, scannerEnabled }), [settings]);
  const held = useSyncExternalStore(subscribeOwnership, holdsLesson, holdsLesson);
  const resumed = useRef<string | null>(null);

  const start = useCallback(
    async (lessonId: string, opts: StartOptions = {}) => {
      const lesson = lessonById(lessonId);
      if (!lesson) return;
      const reason = lesson.unavailable?.({ settings: store.getState().settings, scannerEnabled });
      if (reason) {
        toast.error(reason);
        return;
      }
      // Starting or continuing here takes the lesson over from any other StockPilot tab.
      await claimLesson(true);
      let p = store.getState().settings.tutorial;
      if (p.active && p.active.lessonId !== lessonId) p = pauseLesson(p);
      const resuming = Boolean(opts.resume && (lessonId in p.resume || p.active?.lessonId === lessonId));
      // Opening at a particular step (a help topic's lesson link): only where the lesson can be
      // started there — a look-only lesson, or a practice lesson that knows how to set that up.
      const jumpTo =
        !resuming && opts.atStep && (!lesson.practice || lesson.jumpSetup)
          ? stepsFor(lesson, { settings: store.getState().settings, scannerEnabled }).findIndex((x) => x.id === opts.atStep)
          : -1;
      const from = resuming ? (p.active?.lessonId === lessonId ? p.active.step : p.resume[lessonId]) : Math.max(0, jumpTo);
      if (lesson.practice) {
        // A fresh start empties the practice records, so replaying never piles up duplicates. Resuming,
        // or going straight on from another practice lesson, keeps them (e.g. the product you just added).
        await store.enterPractice(!resuming && !opts.keepPractice);
        const setup = jumpTo > 0 ? lesson.jumpSetup : lesson.setup;
        if (setup && store.getState().dataset === 'practice') store.update(setup);
      } else if (store.getState().dataset === 'practice') {
        await store.exitPractice();
      }
      resumed.current = resuming ? lessonId : null;
      saveProgress(startLesson(p, lessonId, counts(), from, TAB_ID));
    },
    [toast],
  );

  const api: TourApi = useMemo(
    () => ({
      progress,
      start,
      showWelcome: () => {
        saveProgress({ ...store.getState().settings.tutorial, welcome: 'pending' });
        navigate('/');
      },
      takeResumed: (lessonId) => {
        const was = resumed.current === lessonId;
        resumed.current = null;
        return was;
      },
    }),
    [progress, start, navigate],
  );

  // In a tab that isn't running the lesson, the practice records are read-only: a form left open
  // here can't save into them and move the lesson on in the other tab (N1).
  useEffect(() => {
    store.setPracticeWriteGuard(() => {
      const a = store.getState().settings.tutorial.active;
      return a && a.owner !== TAB_ID && !holdsLesson() ? OTHER_TAB_WRITE : null;
    });
    return () => store.setPracticeWriteGuard(null);
  }, []);

  const active = progress.active;
  const lesson = active ? lessonById(active.lessonId) : undefined;
  const mine = Boolean(active && active.owner === TAB_ID && held);

  // Which tab runs the lesson (see session.ts): hold the lock while it's ours, give it up when it
  // isn't, and adopt a lesson whose tab has gone away (closed, not just refreshing).
  const owner = active?.owner;
  const activeId = active?.lessonId;
  useEffect(() => {
    if (!activeId) {
      releaseLesson();
      return;
    }
    if (owner === TAB_ID) {
      // Ours (e.g. after a refresh of this tab): take the lock back, retrying briefly in case
      // another tab is just checking whether it's free.
      let stop = false;
      void (async () => {
        for (let i = 0; i < 8 && !stop && !(await claimLesson(false)); i++) await new Promise((r) => setTimeout(r, 150));
      })();
      return () => {
        stop = true;
      };
    }
    releaseLesson();
    if (!hasLocks()) return; // Without Web Locks: the notice offers "Continue here".
    const ctrl = new AbortController();
    void (async () => {
      for (;;) {
        await waitUntilLessonFree(ctrl.signal);
        if (ctrl.signal.aborted) return;
        // A tab that's refreshing takes its lesson straight back; one that closed doesn't.
        await new Promise((r) => setTimeout(r, ADOPT_AFTER_MS));
        if (ctrl.signal.aborted) return;
        if (!(await claimLesson(false))) continue;
        const p = store.getState().settings.tutorial;
        if (p.active && p.active.lessonId === activeId && p.active.owner !== TAB_ID) {
          saveProgress({ ...p, active: { ...p.active, owner: TAB_ID } });
        } else {
          releaseLesson();
        }
        return;
      }
    })();
    return () => ctrl.abort();
  }, [activeId, owner]);

  return (
    <TourContext.Provider value={api}>
      {children}
      {active && lesson ? (
        mine ? (
          <ErrorBoundary area="lesson" resetKey={lesson.id} fallback={(_, reset) => <LessonError practice={lesson.practice} reset={reset} />}>
            <CrashProbe area="lesson" />
            <TourRunner key={lesson.id} lesson={lesson} active={active} staticEnv={staticEnv} />
          </ErrorBoundary>
        ) : active.owner === TAB_ID ? null /* this tab's lesson, taking its lock back (e.g. after a refresh) */ : (
          <OtherTabNotice title={lesson.title} practice={lesson.practice} onContinue={() => void start(lesson.id, { resume: true })} />
        )
      ) : (
        progress.welcome === 'pending' && <Welcome staticEnv={staticEnv} />
      )}
    </TourContext.Provider>
  );
}

/**
 * Shown if a lesson's box fails to render. A lesson that can't continue mustn't leave you stuck in
 * Practice Mode (which locks backup, restore and import), so this offers to pause it.
 */
function LessonError({ practice, reset }: { practice: boolean; reset: () => void }) {
  const toast = useToast();
  const pause = async () => {
    const p = store.getState().settings.tutorial;
    if (p.active) saveProgress(pauseLesson(p));
    if (practice && store.getState().dataset === 'practice') await store.exitPractice();
    reset();
    toast.info('Lesson paused. You’re back in your own records.');
  };
  return (
    <div
      role="alert"
      className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm text-ink shadow-pop lg:bottom-4"
      data-testid="lesson-error"
    >
      <TriangleAlert className="size-4 shrink-0 text-warn-text" aria-hidden />
      <span className="min-w-0 flex-1">This lesson ran into a problem and can’t continue right now. Your own records aren’t affected.</span>
      <Button size="sm" variant="primary" onClick={() => void pause()}>
        Pause the lesson
      </Button>
    </div>
  );
}

const OTHER_TAB_WRITE =
  'A Learning Center lesson is running in another StockPilot tab, so the practice records can’t be changed here. Use “Continue it here” to move the lesson to this tab.';

/** Shown in every other StockPilot tab while a lesson runs in one of them. */
function OtherTabNotice({ title, practice, onContinue }: { title: string; practice: boolean; onContinue: () => void }) {
  const dialogs = useDialogs();
  // A practice form left open here belongs to the lesson in the other tab: close it, so it can't be
  // saved later by mistake (saving would be refused anyway).
  useEffect(() => {
    if (practice) dialogs.closeAll();
  }, [practice, dialogs]);
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm text-ink shadow-pop lg:bottom-4"
      data-testid="tour-other-tab"
    >
      <MonitorSmartphone className="size-4 shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        The lesson <strong>“{title}”</strong> is running in another StockPilot tab. It stays where it is there.
      </span>
      <Button size="sm" onClick={onContinue} data-testid="tour-continue-here">
        Continue it here
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Welcome
// ---------------------------------------------------------------------------------------------

function Welcome({ staticEnv }: { staticEnv: StaticEnv }) {
  const { start, progress } = useTour();
  const toast = useToast();
  const first = pathFor(staticEnv)[0];
  // Shown again with an unfinished lesson: offer to pick it up (only one that can run here).
  const resumeLesson = resumeCandidate(staticEnv, progress);
  const collector = staticEnv.settings.mode === 'collector';
  const skip = () => {
    saveProgress({ ...store.getState().settings.tutorial, welcome: 'skipped' });
    toast.info('You can start a lesson any time from the Learning Center.');
  };
  return (
    <Dialog
      open
      onClose={skip}
      title="Welcome to StockPilot!"
      description={
        collector
          ? 'Let’s show you how to catalog your collection, keep track of what you paid and what it may be worth, and record sales if you make them.'
          : 'Let’s show you how to manage inventory, track sales, and understand your business’s profits.'
      }
      testId="tour-welcome"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <Button onClick={skip} data-testid="tour-welcome-skip">
            Explore on my own
          </Button>
          <Button
            variant={resumeLesson ? 'secondary' : 'primary'}
            icon={<GraduationCap className="size-4" />}
            onClick={() => {
              saveProgress({ ...store.getState().settings.tutorial, welcome: 'started' });
              if (first) void start(first.id);
            }}
            data-testid="tour-welcome-start"
            data-autofocus={resumeLesson ? undefined : true}
          >
            Start guided tour
          </Button>
          {resumeLesson && (
            <Button
              variant="primary"
              icon={<CirclePlay className="size-4" />}
              onClick={() => {
                saveProgress({ ...store.getState().settings.tutorial, welcome: 'started' });
                void start(resumeLesson.id, { resume: true });
              }}
              data-testid="tour-welcome-resume"
              data-autofocus
            >
              Resume tour
            </Button>
          )}
        </div>
      }
    >
      {resumeLesson && (
        <p className="mb-2 text-sm text-ink" data-testid="tour-welcome-unfinished">
          You have an unfinished lesson: <strong>{resumeLesson.title}</strong>. Resume tour picks it up where you stopped.
        </p>
      )}
      <p className="text-sm text-ink-2">
        The tour points at the real buttons and fields, one step at a time. Practice steps use sample records, so your own {collector ? 'collection is' : 'data is'} never changed.
        You can leave whenever you like (Esc or Exit) and pick up later from the Learning Center.
      </p>
    </Dialog>
  );
}
