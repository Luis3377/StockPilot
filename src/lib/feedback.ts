// What the beta's welcome note tells testers about feedback. Without a linked form there's nowhere
// in the app to send it, so it doesn't send them looking for one (QA, 2026-12-25).

export function feedbackHelp(feedbackUrl: string | null): string {
  return feedbackUrl
    ? 'To share feedback or report a problem, go to Settings → Feedback & problems.'
    : 'To share feedback or report a problem, reply to your beta invitation. Settings → Feedback & problems can copy diagnostics to paste into your message.';
}
