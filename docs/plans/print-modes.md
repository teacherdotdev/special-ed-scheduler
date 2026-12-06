# Plan: Condensed and Full print

The Printout's week-at-a-glance shrinks crowded Sessions and hides Students behind "+N more". The details were printed after it, as a separate agenda table, but people read the picture. Printing now offers two layouts, and Full never cuts anything off.

## Decisions

1. **Two layouts, picked from the Print button.** Print opens a menu with **Condensed** and **Full**, and remembers the last choice. The Calendar File button is unchanged.
2. **Condensed** is the one-page landscape week-at-a-glance, as today, still with "+N more" when a Session is crowded.
3. **Full** is the same week page, then one landscape page for each day that has Sessions. A day with no Sessions gets no page. The old agenda table goes away; Full replaces it.
4. **A Full day page** has a time column on the left, and each Session is a card in time order. Overlapping Sessions sit side by side in one row. Rows grow to fit what they hold, so time isn't drawn to scale and nothing is ever cut off. A card shows the Session's title, time, Providers (color and icon), every Student with their Show-in-Sessions Properties, and its Notes.
5. **Normal Blocks print only on Full day pages**, as dashed rows in the time column with their Label and the Students they apply to. Only Normal Blocks that apply to a Student in that day's printed Sessions are shown, and only those Students are named. The Planner's Normal Blocks checkbox hides them in print too.
6. **Page orientation.** Every page is landscape Letter. Day pages were portrait at first, but mixing orientations in one print job trips up print software, so they changed after review.

## Build order

1. **Domain, test-first** (`src/lib/domain/printDay.ts`): the Sessions on a day, grouped into rows of overlapping Sessions; the Normal Blocks to print for a day; and the day's agenda, merging both in time order.
2. **Printout** (`PrintSessions.svelte`): a mode prop; Condensed prints the week page only; Full adds the day pages; remove the agenda table.
3. **Planner:** the Print menu and `plannerUi.printMode`, and passing what the day pages need.
4. **Docs:** amend ADR 0012 (Normal Blocks now print on Full day pages) and the Printout entry in `CONTEXT.md`.
5. **Check** with PDFs of the demo Backup, Condensed and Full, for Ms. Rivera.
