# Plan: Blocks, a Block panel and Normal Blocks

What's drawn on a Schedule becomes a **Block** (it was a Window). A Block gets a floating panel like a Session's for its fields, and a third Kind, **Normal**, for time shown for context only, such as Lunch.

## Decisions

1. **Block.** One stretch of time on a Schedule, shared across its Linked Days, with an optional Label and a color. Its **Kind** is:
   - **Busy:** its Students can't be seen then.
   - **Non-preferred:** they could be, but would rather not.
   - **Normal:** for context only. Its time stays Free Time, and it never makes a Conflict.
2. **Rename only where people see it.** Every visible "Window" becomes "Block". Stored keys (`windows`, `tier`) stay, so nothing migrates. A Normal Block is stored as `tier: 'normal'`.
3. **Normal changes nothing about scheduling.** It doesn't touch Free Time, Common Free Time, Conflicts, blockers or the Planner's shading counts.
4. **Block panel.** It replaces editing in the right-click menu. Right-click keeps the menu, now with only the day actions a Session has (detach a day, split all days, delete a day), since they have no other home; decided after the build. It holds:
   - the Label as the title field, with the Schedule's name as placeholder
   - From/To days and Start/End times
   - Kind and color
   - Delete Block

   With several Blocks selected, it says "N Blocks" and shows only Kind, color and Delete. Drawing a Block opens it with focus on the Label. A new Block takes the Kind and color last used in that Schedule.
5. **Looks.** Busy keeps its stripes and Non-preferred its solid fill. Normal is a light tint of its color with a dashed border and no Kind icon, in the editor, the Schedule card thumbnails and the minimap.
6. **Planner.** Normal Blocks that apply to at least one selected Student show as labeled outlines in their color, with no shading. Hovering one names those Students. A **Normal Blocks** checkbox in the legend shows or hides them.
7. **Out of scope.** Normal Blocks on the Printout and in the Calendar File. A Provider's own time not tied to any Students.

## Build order

1. **Domain (test-first).** Add `'normal'` to `Tier`. Check Free Time, Common Free Time, Conflicts, blockers and `plannerLayers` ignore Normal Blocks. Add `normalBlocksFor(students, schedules)`, which lists each Normal Block that applies to some of the Students, with those Students. Make imports and Backups accept `'normal'`.
2. **Block panel.** Add a `BlockPanel` in a `FloatingPanel`, modeled on `SessionPanel`, wired into the Schedule editor in place of its right-click menu.
3. **Looks.** Draw Normal in `TimeGrid`, `ScheduleThumbnail` and `MiniMap`.
4. **Planner.** Add the Normal Block outlines, their hover tip and the legend checkbox (kept in `plannerUi`).
5. **Rename and docs.** Change visible "Window" text to "Block". In `CONTEXT.md`, Window becomes Block with Busy, Non-preferred and Normal as its Kind. Add an ADR that amends 0007.
