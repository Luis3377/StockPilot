# Talk to StockPilot | Private beta retest

Use a beta-mode build of the voice branch. Run this in demo mode with made-up data, outside a practice lesson. Keep the existing RC4 upgrade, feedback and recovery checks. The voice changes do not require a new database version, service or API key.

## On a physical iPhone

Try Safari and the Home Screen app separately. Each has its own records. Also try a desktop browser. Record the device, browser, build and whether speech recognition or keyboard dictation was used. Leave out audio, actual transcripts and identifying details.

1. On Overview, tap **Talk to StockPilot**. Opening the dialog must not request microphone access. Where available, tap **Start talking**, deny access and check that typing still works. If recognition is unavailable, try the keyboard microphone in **Your words**.
2. Allow speech on a supported test device. Start and stop listening, then type a few words. Late speech must not replace them. Close the dialog and confirm that listening stops. Try switching apps while listening.
3. Say “I bought five orange test lamps for 100 total at a garage sale yesterday.” Tap **Preview**. Verify the transcript, 5 units at 20 each, source and local date. Review, cancel and discard. Verify that nothing was saved.
4. Repeat with “I bought five orange test lamps for 100”. Choose **Total** when asked. Check that correcting the words invalidates the preview. Review, then explicitly add the item. Confirm the record once.
5. Ask “Find orange test lamps”. Confirm the quantity. Record the current profit for this month. Say “I sold one orange test lamp on eBay for 35 with 5 shipping and 4 fees”. Choose the matching SKU if needed. Before saving, check fees and profit. Confirm the sale once. Check for four left and a profit increase of 6. Ask “How much profit did I make this month?” and compare with Overview for that month.
6. Try a duplicate name, a sale above available stock and a malformed price. Confirm there is no silent selection, quantity change or save. Check that a sale is unavailable in Collector mode with selling disabled.
7. Confirm the paid scanner remains off. Voice entry must not invoke the scanner Worker. Speech can use the browser or keyboard provider. Use only fictional examples.

## Conversation mode on top of voice entry

Use only on a build containing **Voice conversation**. Keep every save in demo mode.

1. Open **Talk to StockPilot** → **Voice conversation**. Confirm that opening it leaves the microphone off. Choose **Start voice** and check the microphone indicator, spoken responses and turn-taking. Without a local English voice, expect text and a paused microphone.
2. Say “I bought five controllers,” “100 dollars,” “total,” and “actually 90 total.” The assistant asks for the missing amount and pricing basis, then shows 5 at 18 each. Ask “what if I sell them for 35 each?” and “what about 25 each with 5 shipping and 4 fees?” Expected profit is 85, then 26. The draft remains a purchase for 90.
3. Say “save it.” The mic should pause after the reply, with nothing saved. Tap **Review item**, check 18 per unit, cancel and discard. Confirm no inventory changes.
4. Find a unique demo item by name. Say “I sold it for 50,” “shipping was 5,” then “fees were 4.” Check the draft and projected profit. Review and cancel. In a fresh conversation ask for this month’s profit, then “what about last month?” Check against the same periods in the app.
5. Tap **Interrupt** during playback. Test “pause,” typing mid-turn, switching apps, starting over and cancelling with a draft. Check the device microphone indicator and confirm the app stays paused after a return. Log any self-echo, truncated answer, repeated permission prompt or turn that needs a tap.
6. Verify denial and keyboard fallback, and test Safari and the Home Screen icon separately. Report real-device results separately from simulated browser tests.

## Cowork regression pass for PR #21

Test on the exact development commit. Use fictional demo inventory. Cancel after review.

1. Buy one lamp for 20. Say “make it 25” and “make that 25” in separate attempts. The original quantity and total stay unchanged. Review stays disabled. Choose Price and check one at 25. Repeat with an in-stock sale of one for 30, then “make it 40.” Verify a single sale for 40.
2. Buy five controllers for 100 total. Say “make it 90”, choose Price and then Total. Verify five at 18. Repeat with three lamps for 45 total and “I bought 50.” Try Keep original and confirm three at 15. Verify “there were four” keeps the total at 45 and shows 11.25 each.
3. Buy two lamps without a price. Say “make it three”, then “quantity”, then “45 total”. Verify three at 15. If you give the price before choosing quantity, confirm the combined proposal before review.
4. Try “I sold 3 shirts at 10 each” and “I bought a dozen shirts for 60 total” in both modes. Check 30 in revenue and 12 units at 5. Check “I sold my Nintendo 64” followed by a price against a matching demo item.
5. For a sale of 60, say “fees were 10 percent.” Confirm 6, then change the total to 75. Cancel the proposed change and check that both original amounts remain. Repeat and accept both to get 75 and 7.50.
6. Check quick previews with VoiceOver or NVDA. Look for a clear explanation when giving euros, 100 cents, or leaving the app while listening. Separate screen-reader and physical phone results from browser simulations.

## Follow-up branch only

1. On a narrow phone in demo mode, say “I bought lamps”, “two”, “40 total”. Ask “What if I sell them for 35 each?” then “What about 100 total?” Verify that the reply projects 60 profit and the pinned purchase still shows two lamps for 40 total. Review should show 20 per unit. Cancel.
2. Continue past ten turns in another conversation. Check VoiceOver announces the latest reply once per turn. Record transcript repetition separately from duplicate speech caused by app playback.
3. Use a demo item with two units. Try selling three, then say “make it two” after the quantity question. Check that it corrects the count and preserves the pricing basis. Outside a count question, “make it two” should ask whether two is a count or amount.
   - With six lamps on hand, say “I sold ten lamps for 100 total”, then “$2”. Review should stay disabled. Reply “2” and verify two lamps for 100 total with Review enabled. Cancel.
4. Check a correction of “12 pounds total” and a date of “tomorrow”. Confirm the draft stays unchanged and the message explains why. Try voice control for the visible Listening button and interrupt playback with another app.
5. SP-048 remains open. With iPhone VoiceOver and speakers, check whether the microphone hears announcements or partial transcripts and whether two voices speak the same response. Pause immediately if speech feeds back. Test Safari and Home Screen separately. No outside invitations until SP-047 through SP-049 are resolved and verified.

## Report

Include pass, failure or unavailable for each step. Report any unexpected save, mismatched amount, lost draft or microphone that remains active immediately. Compare time and corrections for one manual purchase and one spoken purchase. No deployment, tester invitations or spending are part of this retest.
