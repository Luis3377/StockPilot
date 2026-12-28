import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from './cn';
import { Button, IconButton, type ButtonVariant } from './Button';
import { FOCUSABLE, problemSnapshot, revealFirstProblem } from './revealProblem';

let openCount = 0;

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Shown above the footer buttons, always in view (e.g. a running total). */
  footerTop?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Fade keeps controls in place when switching between steps of a form. */
  entrance?: 'slide' | 'fade';
  /** Set false for forms where an accidental outside tap would lose typing. */
  dismissOnBackdrop?: boolean;
  /**
   * Once something has been typed or changed in the dialog, closing it (Esc, ✕, the backdrop or a
   * <DialogCancel> button) first asks "Discard what you’ve typed?" (SP-023). An untouched dialog
   * closes at once. On by default; off for dialogs whose fields aren't work to lose (Confirm).
   */
  confirmDiscard?: boolean;
  /** A draft can arrive via dictation without any keyboard or change events. */
  hasDraft?: boolean;
  /** Pause live input even when closing still needs discard confirmation. */
  onRequestClose?: () => void;
  testId?: string;
  overlayRef?: Ref<HTMLDivElement>;
}

const DialogContext = createContext<{ requestClose: () => void } | null>(null);

/** The question before typing is thrown away: dialogs (SP-023) and form pages (SP-041) ask it in the same words. */
export const DISCARD_QUESTION = {
  title: 'Discard what you’ve typed?',
  detail: 'Nothing in this form has been saved yet.',
  discard: 'Discard',
  keep: 'Keep editing',
} as const;

/**
 * The dialog's Cancel button: asks before discarding typing, like Esc and ✕. Use it in a footer in
 * place of a Button that calls onClose.
 */
export function DialogCancel({ children = 'Cancel', variant, onClick, ...rest }: { children?: ReactNode; variant?: ButtonVariant; onClick?: () => void; disabled?: boolean; 'data-testid'?: string; className?: string }) {
  const ctx = useContext(DialogContext);
  return (
    <Button variant={variant} onClick={ctx?.requestClose ?? onClick} {...rest}>
      {children}
    </Button>
  );
}

const widths = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };

/** What a person can change in a form: typed fields, lists, ticks and switch choices. */
const FIELD = 'input:not([type="hidden"]), select, textarea, [role="radio"], [role="checkbox"], [role="switch"], [aria-pressed]';

function fieldValue(el: Element): string {
  if (el instanceof HTMLInputElement) return el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.type === 'file' ? String(el.files?.length ?? 0) : el.value;
  if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return el.value;
  return el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? '';
}

function fieldValues(root: Element | null | undefined): Map<Element, string> {
  return new Map([...(root?.querySelectorAll(FIELD) ?? [])].map((el) => [el, fieldValue(el)]));
}


/** Accessible modal: a centered dialog on larger screens, a bottom sheet on phones. */
export function Dialog({ open, onClose, title, description, children, footer, footerTop, size = 'md', entrance = 'slide', dismissOnBackdrop = true, confirmDiscard = true, hasDraft = false, onRequestClose, testId, overlayRef }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const askId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Typed or changed since it opened (input and change events from any field in the panel).
  const dirtyRef = useRef(false);
  // Each changed field's value from before it was first changed (taken when it got focus, or just
  // before a click in the form changed it: a + button, a switch), so a form put back as it was closes
  // without asking (RC2 retest: typing and then deleting it all still asked).
  const initialRef = useRef(new Map<Element, string>());
  const touchedRef = useRef(new Set<Element>());
  const unknownChangeRef = useRef(false);
  const stillChanged = () =>
    unknownChangeRef.current || [...touchedRef.current].some((el) => !el.isConnected || fieldValue(el) !== initialRef.current.get(el));
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(false);
  askingRef.current = asking;
  const resumeFocusRef = useRef<HTMLElement | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const requestClose = useCallback(() => {
    onRequestClose?.();
    if (confirmDiscard && (hasDraft || (dirtyRef.current && stillChanged()))) {
      resumeFocusRef.current = document.activeElement as HTMLElement | null;
      setAsking(true);
    } else onCloseRef.current();
  }, [confirmDiscard, hasDraft, onRequestClose]);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  const keepEditing = useCallback(() => {
    setAsking(false);
    const back = resumeFocusRef.current;
    // After React has made the form interactive again.
    requestAnimationFrame(() => (back && back.isConnected ? back : panelRef.current)?.focus());
  }, []);
  const keepEditingRef = useRef(keepEditing);
  keepEditingRef.current = keepEditing;

  // Each opening starts untouched, without the question (reset on close, so the form is never
  // inert when it next opens and takes focus).
  useEffect(() => {
    if (!open) return;
    const reset = () => {
      dirtyRef.current = false;
      initialRef.current = new Map();
      touchedRef.current = new Set();
      unknownChangeRef.current = false;
    };
    reset();
    return () => {
      reset();
      setAsking(false);
    };
  }, [open]);

  useEffect(() => {
    if (asking) keepRef.current?.focus();
  }, [asking]);

  const markDirty = (e: { target: EventTarget | null }) => {
    dirtyRef.current = true;
    const el = e.target;
    if (!(el instanceof Element) || !el.matches(FIELD)) return;
    touchedRef.current.add(el);
    // Changed without having had focus first (a file picked, a value set by a script): can't tell.
    if (!initialRef.current.has(el)) unknownChangeRef.current = true;
  };
  const noteFocus = (e: { target: EventTarget | null }) => {
    const el = e.target;
    if (el instanceof Element && el.matches(FIELD) && !initialRef.current.has(el)) initialRef.current.set(el, fieldValue(el));
  };
  // A click in the form (not its footer buttons) that changes a field: a quantity's − / +, a switch.
  const noteClickChanges = (e: { target: EventTarget | null }) => {
    if (!(e.target instanceof Element) || e.target.closest('[data-dialog-footer]')) return;
    const body = panelRef.current?.querySelector('[data-dialog-body]');
    const before = fieldValues(body);
    requestAnimationFrame(() => {
      for (const [el, value] of fieldValues(body)) {
        const was = before.get(el);
        if (was === undefined || was === value) continue;
        if (!initialRef.current.has(el)) initialRef.current.set(el, was);
        touchedRef.current.add(el);
        dirtyRef.current = true;
      }
    });
  };

  // A save button (in the footer, or a form's submit) that leaves the dialog open with problems
  // showing: show the first one (SP-034). Once React has drawn the messages; skipped when the dialog
  // closed, asks "Discard?", or another dialog took focus (a confirmation).
  const revealAfterSave = (e: { target: EventTarget | null; type: string }) => {
    if (e.type === 'click' && !(e.target instanceof Element && e.target.closest('[data-dialog-footer] button'))) return;
    const before = problemSnapshot(panelRef.current?.querySelector('[data-dialog-body]') ?? null);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const panel = panelRef.current;
        if (!panel?.isConnected || askingRef.current) return;
        const active = document.activeElement;
        if (active && active !== document.body && !panel.contains(active)) return;
        revealFirstProblem(panel.querySelector('[data-dialog-body]'), before);
      }),
    );
  };

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    openCount++;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    // The first field or control in the dialog's content, then its buttons; ✕ only when there's
    // nothing else (QA: Record sale and Review differences started on ✕).
    const first =
      panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>(`[data-dialog-body] :is(${FOCUSABLE})`) ??
      panel?.querySelector<HTMLElement>(`[data-dialog-footer] :is(${FOCUSABLE})`) ??
      panel?.querySelector<HTMLElement>(FOCUSABLE);
    // Don't pop the keyboard open on phones just because a sheet opened.
    if (first && !(window.matchMedia('(pointer: coarse)').matches && first.matches('input,textarea,select'))) first.focus();
    else panel?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        // Esc on the "Discard?" question means keep editing.
        if (askingRef.current) keepEditingRef.current();
        else requestCloseRef.current();
      } else if (e.key === 'Tab' && panel) {
        // A running Learning Center lesson's controls stay reachable from the keyboard while a dialog is open.
        const tour = askingRef.current ? null : document.querySelector<HTMLElement>('[data-tour-popover]');
        const els = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE), ...(tour ? tour.querySelectorAll<HTMLElement>(FOCUSABLE) : [])].filter((el) => el.offsetParent !== null && !el.closest('[inert]'));
        if (!els.length) return;
        const firstEl = els[0];
        const lastEl = els[els.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    panel?.addEventListener('keydown', onKey);
    return () => {
      panel?.removeEventListener('keydown', onKey);
      openCount--;
      if (openCount === 0) document.body.style.overflow = '';
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        className="animate-fade-in absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={dismissOnBackdrop ? requestClose : undefined}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        data-testid={testId}
        onInputCapture={markDirty}
        onChangeCapture={markDirty}
        onFocusCapture={noteFocus}
        onClickCapture={(e) => {
          noteClickChanges(e);
          revealAfterSave(e);
        }}
        onSubmitCapture={revealAfterSave}
        className={cn(
          entrance === 'fade' ? 'animate-fade-in' : 'animate-sheet-in',
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-pop outline-none sm:max-h-[86vh] sm:rounded-3xl',
          widths[size],
        )}
      >
        <DialogContext.Provider value={{ requestClose }}>
          {/* While the "Discard?" question is shown, the form behind it can't be reached. */}
          <div inert={asking} className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 pt-4 pb-3 sm:px-6">
              <div className="min-w-0 pt-1">
                <h2 id={titleId} className="text-lg font-semibold text-ink">
                  {title}
                </h2>
                {description && (
                  <p id={descId} className="mt-0.5 text-sm text-ink-2">
                    {description}
                  </p>
                )}
              </div>
              <IconButton label="Close" onClick={requestClose} className="-mr-2">
                <X className="size-5" />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6" data-dialog-body>
              {children}
            </div>
            {footer && (
              // At least the normal padding below the buttons, more above a phone's home indicator. The
              // shared .pb-safe class set it to 0 on computers, so the buttons touched the edge (SP-027).
              <div className="border-t border-line bg-surface px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6" data-dialog-footer>
                {footerTop}
                <div className="flex flex-col-reverse gap-2 pb-1 sm:flex-row sm:justify-end sm:pb-0">{footer}</div>
              </div>
            )}
          </div>
        </DialogContext.Provider>
        {asking && (
          <div className="animate-fade-in absolute inset-0 z-10 flex items-end justify-center bg-black/30 p-4 sm:items-center">
            <div role="alertdialog" aria-modal="true" aria-labelledby={askId} aria-describedby={`${askId}-d`} className="w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-pop" data-testid="discard-confirm">
              <h3 id={askId} className="text-base font-semibold text-ink">
                {DISCARD_QUESTION.title}
              </h3>
              <p id={`${askId}-d`} className="mt-1 text-sm text-ink-2">
                {DISCARD_QUESTION.detail}
              </p>
              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="danger" onClick={() => onCloseRef.current()} data-testid="discard-yes">
                  {DISCARD_QUESTION.discard}
                </Button>
                <Button ref={keepRef} variant="primary" onClick={keepEditing} data-testid="discard-no">
                  {DISCARD_QUESTION.keep}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
