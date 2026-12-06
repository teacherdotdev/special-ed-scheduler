---
status: accepted
---

# Protected Time is removed, and Busy or Non-preferred and colour belong to each Window

Once Non-preferred existed, the SLP we work with found Protected Time more confusing than useful: time that should stay open can just be left unmarked, and time students would rather keep can be Non-preferred. So Protected Time is gone, which supersedes ADR 0006. Busy and Non-preferred move from the Schedule to each Window, so one Schedule like "Specials" can hold a Busy PE and a Non-preferred Library. We had briefly made the kind belong to the whole Schedule, mainly because a per-Window tier didn't fit with Protected Time. Without Protected Time, that reason no longer holds. Colour moves to the Window too, because people asked to colour-code individual Windows (e.g. every Art block purple). A Window's colour is independent of its Label.

## Consequences

Existing Protected Time Schedules, whether in saved data, Exports or Backups, are deleted when loaded or imported, and a one-time notice names each one. Nothing else means the same thing, so converting them would quietly change Free Time. Busy and Non-preferred Schedules become Schedules whose Windows are all Busy or all Non-preferred, so nobody's Free Time changes. Each existing Window takes its Schedule's stored colour. The old editor drew by kind (red or yellow) and never showed that colour, so existing Schedules change colour after the upgrade, but each Schedule's Windows stay one colour.

(Amended by ADR 0012: a Window is now called a Block, and its kind can also be Normal, which marks time for context without changing Free Time.)
