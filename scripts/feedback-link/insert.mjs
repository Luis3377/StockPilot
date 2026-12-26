// Puts the beta feedback form's tester link into a built beta (dist-beta), just before upload.
//
// Why here and not at build time: the repository is public, and so are its Actions logs and,
// to any signed-in GitHub user, its build artifacts. A link given to the build would be printed
// in the build log and baked into the uploaded artifact, where a stranger could find it and send
// junk responses once the form opens. So the build job builds with a stand-in link (PLACEHOLDER),
// and the deploy job, which runs only after the owner's approval, swaps in the real one from the
// secret BETA_FEEDBACK_URL. The real link never appears in a log or an artifact. Once deployed,
// it's visible to signed-in testers only (the beta is behind Cloudflare Access), as intended.
//
// With no link set, the stand-in is removed: the app then has no "Send feedback" button and its
// welcome note asks testers to reply to their invitation, as before.
//
// Usage: BETA_FEEDBACK_URL=… node scripts/feedback-link/insert.mjs dist-beta
// Prints counts only, never the link.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Never a real address (`.invalid` can't resolve): what the build job gives VITE_FEEDBACK_URL. */
export const PLACEHOLDER = 'https://feedback.invalid/stockpilot-beta-form';

const TEXT_FILES = new Set(['.js', '.mjs', '.html', '.css', '.json', '.webmanifest', '.txt', '.map']);
// A Google Forms tester link, nothing else: it's written into JavaScript, so no quotes, spaces or
// other characters that could change the code around it.
const GOOGLE_FORM = /^https:\/\/(docs\.google\.com\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform|forms\.gle\/[A-Za-z0-9_-]+)(\?[A-Za-z0-9_=&.%-]*)?$/;

/** The link to insert ('' when none is set), or why it can't be used. */
export function checkLink(value) {
  const link = (value ?? '').trim();
  if (link === '' || GOOGLE_FORM.test(link)) return { ok: true, link };
  return { ok: false, problem: 'BETA_FEEDBACK_URL must be the Google Form’s tester link: https://docs.google.com/forms/d/e/…/viewform or https://forms.gle/…' };
}

function textFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return textFiles(path);
    return TEXT_FILES.has(extname(path)) ? [path] : [];
  });
}

/** Replaces the stand-in everywhere in `dir`. Throws (changing nothing) if the link is unusable or the build has no stand-in. */
export function insertFeedbackLink(dir, value) {
  const checked = checkLink(value);
  if (!checked.ok) throw new Error(checked.problem);
  const found = textFiles(dir)
    .map((path) => ({ path, text: readFileSync(path, 'utf8') }))
    .filter((f) => f.text.includes(PLACEHOLDER));
  if (!found.length) throw new Error(`No feedback-link stand-in in ${dir}: build it with VITE_FEEDBACK_URL=${PLACEHOLDER}.`);
  let places = 0;
  for (const f of found) {
    const parts = f.text.split(PLACEHOLDER);
    places += parts.length - 1;
    writeFileSync(f.path, parts.join(checked.link));
  }
  if (textFiles(dir).some((path) => readFileSync(path, 'utf8').includes(PLACEHOLDER))) throw new Error('The stand-in is still there after replacing it.');
  return { files: found.length, places, linked: checked.link !== '' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: BETA_FEEDBACK_URL=… node scripts/feedback-link/insert.mjs <built folder>');
    process.exit(2);
  }
  try {
    const r = insertFeedbackLink(dir, process.env.BETA_FEEDBACK_URL);
    console.log(
      r.linked
        ? `Feedback link inserted (${r.places} place(s) in ${r.files} file(s)).`
        : `No feedback link set: stand-in removed (${r.places} place(s) in ${r.files} file(s)); the beta has no Send feedback button.`,
    );
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}
