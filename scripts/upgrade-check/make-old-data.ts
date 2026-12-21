// Realistic data in the old version's format, made by the old version's own code.
// Run by run.sh with tsx from inside the old checkout (OLD_SRC points at its src/).
const src = process.env.OLD_SRC!;
const { buildDemoData } = await import(`${src}/data/demo.ts`);
const { createBackup } = await import(`${src}/data/backup.ts`);
const { defaultSettings } = await import(`${src}/domain/types.ts`);
const data = buildDemoData('2026-11-20');
const settings = { ...defaultSettings(), onboarded: true, mode: 'business' };
// Older versions' createBackup took (settings, data, photos); newer ones (dataset, settings, data, photos).
const backup = createBackup.length >= 4 ? createBackup('real', settings, data, []) : createBackup(settings, data, []);
console.log(JSON.stringify({ data, settings, backup }));
