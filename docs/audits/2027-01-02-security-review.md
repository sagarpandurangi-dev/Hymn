# Security review — 2 Jan 2027

Owner's ask: "Be mischievous. Be devious. Be malicious. Try everything to break the perimeter and enter."

Two testers ran:

1. **Live attack on the server.** Started, then stopped early by Anthropic's automatic cyber-safety filter,
   which sometimes stops legitimate security work. It had only reached sign-up checks: new accounts get the
   trial as expected, and nothing was broken. It left one throwaway account, `hymn.sec.2d97e0bb@example.com`,
   with no data. Delete it from the admin page (People → delete). Its other accounts were deleted.
2. **Code review of the whole backend.** Finished. It wrote proof tests and ran them offline; it sent
   nothing to the live server.

## The headline

**No way in to anyone else's data was found.** Every route that takes an id was tried as a second user:
all 404. No hidden fields (plan, premium, admin) can be set by users. No database injection. Login tokens,
admin checks, payment and WhatsApp webhooks all held.

The holes were about **cost, freezing the server, and small leaks**. The serious ones are fixed in this
change, and each fix has a test that fails if the fix is removed.

## Findings and what was done

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | High | One statement upload of a 2,000-page blank PDF made 500 AI calls (the daily cap counted it once). Repeated, one account could spend the month's AI budget, which switches AI off for everyone | **Fixed**: 40-page limit; each 4-page part counts against the daily cap |
| 2 | High | "Weekly patterns" AI call had no daily cap | **Fixed**: daily cap |
| 3 | High | A brain dump the AI couldn't sort could be re-sorted forever, each an AI call | **Fixed**: daily cap + at most 3 re-sorts per dump |
| 4 | High | Seller reports: asking "within 61 days" then "within 60 days" differed by one plan, and the exact average budget and budget count gave away that person's exact budget and date | **Fixed**: sellers get only the most common budget range (when 20+ gave one), form shares to the nearest 10%, and fixed time windows (30 / 100 / 183 / 366 days). Report text now says "Most budgets are in the ₹50 L–₹1 Cr range" instead of an average |
| 5 | Medium-High | Password hashing ran on the server's only thread: 12 sign-ups at once froze the app for 5.7 s for everyone | **Fixed**: hashing and PDF work moved off it (now 0.01 s); sign-ups limited to 10 an hour per address |
| 6 | Medium-High | Password reset needs only the security-question answer; someone who guesses the owner's answer gets the admin page | **Reduced**: after a reset by security question, the admin page stays closed for 3 days. Real fix: email codes before public launch (already on the roadmap) |
| 7 | Medium | 30 food photos sent at the same moment all got past the monthly allowance (same for lab reports) | **Fixed**: counted before the AI call, atomically |
| 8 | Medium | No email check at sign-up: whoever signs up first with an address on an email list (admin, premium, alias grants, template preview) gets that privilege | **Open, no action needed today**: only matters for listed addresses nobody has signed up with yet. Keep the lists to people already on Hymn. Fix: email verification before launch |
| 9 | Medium | Anyone can lock the owner out of logging in for 15 minutes with 10 wrong passwords | **Open** (annoyance, not a way in). Fix with email codes |
| 10 | Medium | Three new throwaway accounts could hide any Purpose group, even ones Hymn checked | **Fixed**: reports from accounts under 7 days old don't hide; curated groups are never hidden by reports |
| 11 | Medium | Family net worth: for someone who shares only their total, the family totals still let others work out their assets and loans | **Fixed**: only their net worth reaches the family totals |
| 12 | Low-Medium | Family invites had no limit, so they could be used to look up first names by Hymn ID | **Fixed**: 20 tries a day |
| 13 | Low-Medium | Sign-up and reset tell you whether an email has an account | **Partly fixed** (login timing now the same). Open: the sign-up message; fix with email verification |
| 14 | Low | Made-up web addresses were stored as "features" in the usage counts | **Fixed**: counted as "unknown" |
| 15 | Low | Old-style sessions skip the pause/sign-out checks | Open, unconfirmed (only if old sessions still exist) |
| 16 | Low | Someone who knows a person's phone push token could take over their notifications | Open (needs the token) |
| 17 | Low | Some free-form fields have no size limit per person | Open |
| 18 | Info | Original statement PDFs are kept (the app offers "download original") | Open: owner's call whether to keep the download or delete files after reading |

## Still to do before public launch

- Email verification and email codes for password reset (fixes 6, 8, 9, 13).
- A live attack test by a person or firm (the automatic one was stopped by the safety filter).
