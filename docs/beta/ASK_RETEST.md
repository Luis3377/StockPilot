# Ask StockPilot · private beta review

Test the same candidate commit in a beta build. Use fictional data. Record the commit,
build ID, browser, device and pass, fail or unavailable for each step. Keep transcripts,
contact details, credentials and financial records out of public reports.

## Scope

Ask uses the existing local rules and conversation parser. It holds at most 30 exchanges
in memory, including while you visit other tabs. Leaving Ask stops dictation.
Reloading the app, switching or replacing the dataset, changing mode or currency,
or starting a new chat clears the conversation, unsaved draft and unsent text.
The microphone fills editable text. A browser or keyboard provider may process speech.
No paid AI calls, live AI button, invoice parsing, PDF upload or automatic inventory changes.
The separate owner trial and existing Talk to StockPilot entry point are unchanged.

## Desktop and phone

1. On a normal build, verify Ask is absent and the direct hash route `#/ask` is unavailable.
   On the beta, open Ask from the sidebar or bottom tabs. Check light and dark themes.
   On phones open More, then visit Insights, Count and Settings. Verify feedback is reachable.
   Start a Learning Center lesson. Its original navigation remains available.
2. In demo mode, choose Add a purchase. Complete the message as “I bought five test
   lamps for 100 total”. Check that sending produces an unsaved draft. Try “save it”.
   The app must wait for Review item. Open it, check cost per item is 20, then cancel and
   discard. Confirm that inventory is unchanged. Repeat, then explicitly add the item once.
3. Say or type “I sold one test lamp for 35 with 5 shipping and 4 fees”. Check the item,
   expenses and projected profit in Review sale. Save once. Ask “Find test lamps”, then
   “How much profit did I make this month?” Expect four left and a $6 increase against
   the prior month-to-date value. Verify the total against Overview for the same period.
4. Try a duplicate name, an unavailable quantity and a total versus each correction.
   Confirm the SKU picker stays reachable, pending corrections block review, and the app
   never silently selects among duplicates. Check a collector with selling disabled cannot sell.
5. Use + to preview a sample inventory CSV. Cancel first, then import once. Use + to select
   that item, attach a fictional photo in the form, save and reopen. Check a purchase draft
   can hand off to the same photo form without starting a second item. An unrelated import
   must wait while a draft is active.
6. Switch from demo to personal records with an unsaved demo draft. The draft, transcript
   and microphone must clear. Do not add the demo item to personal records.
7. Confirm no assistant service requests while typing, submitting, reviewing and importing.
   Check the existing backup and recovery steps on disposable test data.
8. Create a $40 purchase draft and type “actually 36 total” without sending. Visit
   Inventory and Settings, then return. Check both the draft and the unsent message.
   Send the correction and verify $36. Check inventory is unchanged. Reload to clear.
   Repeat with a mode or currency change while away, even if you switch back.
9. Ask two questions, then tap the message field. Check that the newest answer stays
   in view. Dismiss the keyboard and check that the tabs return. With a duplicate
   item picker focused, resize or rotate and verify that the picker stays in place.

## Physical iPhone

Repeat in Safari and the Home Screen app separately. Use a keyboard, then VoiceOver
with the speaker on. Scroll a long conversation, open a picker and rotate the phone.
Check that the reply, draft, controls and review action are reachable with the keyboard open.
Check that the speech privacy note remains readable.

For SP-061, use demo mode. Send two questions, tap the message field and type
three lines. Pan the screen and rotate with the keyboard open. The newest short
answer, typed words and Send should remain visible together. Dismiss and reopen
the keyboard. Check that the header and tabs return and the page has no scroll
gap. Repeat in Talk to StockPilot with Your words, then in Voice conversation
with Your reply. Focus an item picker and check that it stays in view.

For SP-059, draft a sale of two units with two on hand. Sell one from Inventory.
Return to Ask, confirm Review is blocked, then reply “1”. Verify the revised
quantity and total before opening Review. Cancel without saving another sale.

Confirm the microphone stays off until tapped. Test permission denial, keyboard fallback,
editing dictated text, cancellation, app switching and leaving Ask. A late result must
never overwrite an edit or send a message. Confirm replies are announced once.

Also run [the separate voice retest](VOICE_RETEST.md) and [iPhone checks](../MANUAL_TESTS_IOS.md).
Stop for wrong totals, duplicate saves, data loss, access problems or a microphone that stays on.
Report to Luis before any release decision. This review does not authorize deployment, paid
trials, access changes or invitations.
