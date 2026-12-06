# Windows are now Blocks, and a Block can be Normal

Providers wanted to lay out a Student's whole day on a Schedule, including time that doesn't keep anyone from being seen, such as Lunch shown for context. Every Window was either Busy or Non-preferred, so there was no way to do that. A Window also didn't match how providers talk: they call each thing drawn on a Schedule a "block". So two things change:

- **A Window is now a Block.** People see "Block" everywhere: the editor, the Schedule cards and the help text. CONTEXT.md made "block" a word to avoid when ADR 0007 gave Windows their own kind. It's now the name, and "Window" is the word to avoid. Like the Roster rename (ADR 0011), the change is in the words only. Saved data and files keep `windows` and `tier`, so nothing migrates and old files read the same.
- **A Block's Kind is Busy, Non-preferred or Normal.** A Normal Block is stored as `tier: 'normal'`. It is for context only. It never takes time out of Free Time or Common Free Time, never counts in the Planner's shading, and never makes a Conflict. The Planner outlines the selected Students' Normal Blocks, and a legend checkbox hides them. They stay off the Calendar File, which shows a Provider's Sessions.

**Considered options.** We could have called the third Kind "Free" or "Reference". "Free" says what the time is for scheduling but reads oddly beside Free Time. "Reference" describes the purpose but not the Block. "Normal" pairs with Busy and Non-preferred as the everyday case. We also considered a Provider's own time, such as their own lunch, which isn't tied to any Students. That needs time that belongs to a Provider rather than to an Audience, so it's left for later.

**Editing.** A Block is edited in a floating panel beside it, like a Session: its Label, days, times, Kind and color, and Delete. With several Blocks selected, the panel offers only Kind, color and Delete. This replaces editing in the right-click menu, which now offers the same span actions as a Session's: detach a day, split, and delete a day.

**Printing (added later).** Normal Blocks first stayed off the Printout too. Once printing gained a Full layout with a page for each day, there was room for them, and context like Lunch is what providers wanted on paper. A Full Printout's day page now shows the day's Normal Blocks that apply to a Student in that day's printed Sessions, as dashed rows naming only those Students. The Condensed week page still leaves them out, and the Planner's Normal Blocks checkbox hides them in print as well.

This amends ADR 0007, which gave each Window its own Busy or Non-preferred kind and color.
