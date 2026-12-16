# M3PM 2026 project rule book

## Registration payments

- Payment information is for signed-in organizers and volunteers. Show the registration fee badge, payment status, payer, receipt references and payment explanations only after the server has authenticated the user.
- Guest cards, pop-ups, schedule tiles, public API responses, static files and offline caches must contain no payment information. Guest views may show programme roles, scheduled presenters and co-author relationships.
- Keep payment records in the private Apps Script project. Never commit a payment export to Git or put it in the GitHub Pages directory. The Apps Script response may include the records after successful team sign-in with an email address.
- Check the published guest page, the public JSON and the authenticated view before releasing any change to registration or payment displays. Confirm that signing out clears the payment display.

## Preparing a payment update

- Read payer names and paper IDs from the registration evidence. Check an original abstract before describing a payer as a co-author. Keep the scheduled presenter distinct from the payer.
- Set the private Apps Script property `M3PM_PRIVATE_PAPER_PAYMENTS` to the Base64-encoded gzip of the approved JSON records keyed by full paper ID. Keep the encoded value private. Deploy the Apps Script version and the matching public-site changes after approval.
- Do not treat a missing record as proof that a fee was unpaid. Use the confirmed status or the verified wording in the registration records.
