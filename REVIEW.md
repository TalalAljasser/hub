# What to check in a review

Report a problem only with a concrete case: this input or state gives this wrong result.

1. **Days and times.** A stored day, a full time and a local time are different things; convert before comparing or formatting. Check midnight, events that run past it, a change of time zone, month ends, and an app left open overnight.
2. **Every state of a connection.** A screen must work before a service is connected, once real data arrives, and when the service is slow, fails or sends a missing or odd value. One bad value must not take the screen down.
3. **Undo and going backwards.** Anything that can be added, counted or moved must also survive being reduced, deleted, undone or edited later, down to zero and back past the start.
4. **Repeats.** Moving, ending, skipping or cancelling one occurrence must not shift, duplicate or revive the others, or let the pattern drift.
5. **Reading what people type.** If text might not be a date, time or amount, leave it as written. A form the app doesn't support must stay whole, never be half understood.
6. **Money and imports.** Check column meaning, sign, currency, and decimal and thousands marks. Nothing may be counted twice or silently left out of a total.
7. **Whose data it is.** Registrations, tokens, caches and pending work belong to one account. Check signing out, a second person on the same device, and that the server checks ownership itself.
8. **Doing it twice, or at the same time.** A retry must not send or save twice. Work that reads, waits and then writes must not overwrite a change made meanwhile.
9. **Outside text and links.** Treat emails, calendar files, web addresses and AI input as hostile: check every redirect, limit sizes, and keep secrets out of addresses and logs. AI for other people runs only on their own key.
10. **Arabic as well as English.** Matching, comparing, cutting and number entry must work with Arabic letters and digits, and new text needs its Arabic.
