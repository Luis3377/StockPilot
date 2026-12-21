/**
 * Creates the two StockPilot private-beta forms in YOUR Google account, plus a response
 * spreadsheet, with responses CLOSED. Nothing is published or shared until you open a form.
 * How to use: docs/beta/FEEDBACK_FORM.md. Run createStockPilotBetaForms once.
 */
function createStockPilotBetaForms() {
  const sheet = SpreadsheetApp.create('StockPilot beta responses');
  const feedback = createFeedbackForm_(sheet);
  const wrapUp = createWrapUpForm_(sheet);
  Logger.log('Responses spreadsheet: ' + sheet.getUrl());
  [feedback, wrapUp].forEach(function (form) {
    Logger.log('\n' + form.getTitle() + '\n  edit (yours): ' + form.getEditUrl() + '\n  tester link: ' + form.getPublishedUrl());
  });
  Logger.log('\nBoth forms are closed to responses. Open them when the beta starts.');
}

var PRIVATE_NOTE = 'Please don’t include customer names, addresses or anything you’d rather keep private.';

function closed_(form) {
  form.setAcceptingResponses(false);
  // Newer Google Forms also have a "published" state: keep it unpublished until you choose.
  if (typeof form.setPublished === 'function') form.setPublished(false);
}

function choice_(form, title, choices, required, help) {
  const item = form.addMultipleChoiceItem().setTitle(title).setChoiceValues(choices).setRequired(Boolean(required));
  if (help) item.setHelpText(help);
  return item;
}

function paragraph_(form, title, required, help) {
  const item = form.addParagraphTextItem().setTitle(title).setRequired(Boolean(required));
  if (help) item.setHelpText(help);
  return item;
}

function createFeedbackForm_(sheet) {
  const form = FormApp.create('StockPilot private beta: feedback & problems');
  form
    .setDescription(
      'Thanks for testing StockPilot! Use this form for problems, figures that look wrong, confusing moments and ideas. It takes about 2 minutes.\n\n' +
        'Tip: in StockPilot, open Settings → Feedback & problems → Copy diagnostics, and paste them below. They include your app version and how many records you have, never names, notes or amounts.\n\n' +
        'Please never attach or paste a backup file unless we ask: it contains all your records.',
    )
    .setCollectEmail(false)
    .setProgressBar(true)
    .setAllowResponseEdits(false)
    .setShowLinkToRespondAgain(true)
    .setConfirmationMessage('Thank you! We read every report. If you said we may contact you, we’ll reply by email.');

  choice_(form, 'What are you reporting?', ['Something went wrong', 'A figure looks wrong (money, counts, profit)', 'I lost data, or think I might have', 'Something was confusing', 'An idea or request', 'General feedback'], true);
  choice_(form, 'How much does it affect you?', ['It stops me using StockPilot', 'It gets in my way, but I can work around it', 'Minor or cosmetic', 'Not a problem, just an idea'], true);
  form
    .addCheckboxItem()
    .setTitle('Which part of StockPilot?')
    .setChoiceValues(['Items', 'Sales & profit', 'Bulk lots', 'Max Bid', 'eBay payouts', 'Sourcing & time', 'Monthly close', 'Year-end', 'Planning & tax set-aside', 'Count check', 'Insights & assistant', 'Learning Center', 'Backup, restore, import & export', 'Settings'])
    .showOtherOption(true);

  form.addPageBreakItem().setTitle('What happened');
  paragraph_(form, 'What were you trying to do?', true, PRIVATE_NOTE);
  paragraph_(form, 'What happened, and what did you expect instead?', true, PRIVATE_NOTE);
  choice_(form, 'Does it happen again if you repeat it?', ['Every time', 'Sometimes', 'Only once', 'Haven’t tried'], false);
  paragraph_(form, 'If you can repeat it: the steps, one per line', false);
  paragraph_(form, 'If a figure looked wrong: which figure, on which screen, what StockPilot showed, and what you expected', false, PRIVATE_NOTE);

  form.addPageBreakItem().setTitle('Your setup');
  choice_(form, 'Device', ['iPhone', 'iPad', 'Android phone', 'Android tablet', 'Windows computer', 'Mac', 'Other'], true);
  choice_(form, 'How do you open StockPilot?', ['Safari', 'Home Screen app (iPhone/iPad)', 'Chrome', 'Edge', 'Firefox', 'Samsung Internet', 'Other'], true);
  choice_(form, 'Which mode?', ['Reseller', 'Collector', 'Small business', 'Not sure'], false);
  paragraph_(form, 'Diagnostics (paste here)', false, 'In StockPilot: Settings → Feedback & problems → Copy diagnostics. Especially helpful for problems.');
  form.addTextItem().setTitle('Screenshot').setHelpText('If a screenshot helps, email it in reply to your beta invitation and write “emailed” here.');

  form.addPageBreakItem().setTitle('Contact');
  choice_(form, 'May we contact you about this report?', ['Yes', 'No'], true);
  form.addTextItem().setTitle('If yes: your email').setHelpText('Only used to reply about this report.');

  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  closed_(form);
  return form;
}

function createWrapUpForm_(sheet) {
  const form = FormApp.create('StockPilot private beta: end-of-beta questions');
  form
    .setDescription('Thanks for taking part in the StockPilot beta. These questions take about 5 minutes and shape what comes next.')
    .setCollectEmail(false)
    .setProgressBar(true)
    .setConfirmationMessage('Thank you for testing StockPilot!');

  choice_(form, 'Which mode did you mostly use?', ['Reseller', 'Collector', 'Small business', 'More than one'], true);
  choice_(form, 'About how many items did you enter?', ['None', '1–10', '11–50', '51–200', 'More than 200'], true);
  paragraph_(form, 'Did any figure ever look wrong? Which one?', false, PRIVATE_NOTE);
  paragraph_(form, 'Did you lose anything, or worry that you might?', false);
  form.addScaleItem().setTitle('How easy was it to get started?').setBounds(1, 5).setLabels('Hard', 'Very easy').setRequired(true);
  paragraph_(form, 'What did you use most? What did you never touch?', false);
  paragraph_(form, 'What’s the one thing that would make you use it every week?', false);
  form.addScaleItem().setTitle('How likely are you to keep using StockPilot?').setBounds(1, 5).setLabels('Not likely', 'Very likely').setRequired(true);
  choice_(form, 'Would you pay for it?', ['No', 'Maybe', 'Yes'], true);
  paragraph_(form, 'What would it need to have, and what price would feel fair?', false);
  paragraph_(form, 'Anything else?', false);

  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  closed_(form);
  return form;
}
