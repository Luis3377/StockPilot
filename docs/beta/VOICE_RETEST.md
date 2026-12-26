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

## Report

Include pass, failure or unavailable for each step. Report any unexpected save, mismatched amount, lost draft or microphone that remains active immediately. Compare time and corrections for one manual purchase and one spoken purchase. No deployment, tester invitations or spending are part of this retest.
