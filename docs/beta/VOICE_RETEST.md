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

## Report

Include pass, failure or unavailable for each step. Report any unexpected save, mismatched amount, lost draft or microphone that remains active immediately. Compare time and corrections for one manual purchase and one spoken purchase. No deployment, tester invitations or spending are part of this retest.
