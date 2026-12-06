# Plan: Provider Caseloads, the Roster, and table views

Required Minutes move off the shared Students table and onto each Provider's own page, where the Provider has a **Caseload**: the Students **Assigned** to them. The shared table of every Student is renamed the **Roster**. Both tables gain Notion-style views (hide and reorder columns) and a CSV export. This builds on the Folders branch, and the app has real users, so the migration comes first.

## Vocabulary

- **Roster**: every Student in the tool. This was called the Caseload.
- **Caseload**: the Students Assigned to one Provider.
- **Assigned**: a Student a Provider is responsible for serving. Required Minutes and Marked Scheduled exist only for Assigned Students.

People see the new words everywhere. The JSON keys in saved data and files don't change: for example, `includeCaseload` in an Export choice still means the Roster.

## Decisions

1. **Provider page.** Clicking a Provider's card opens `/providers/[id]`, with breadcrumbs `Providers › Name`. It holds the Caseload table, the per week / per month choice, **Assign Students** and **Plan**.
2. **Assignment is stored.** It lives in `Provider.assigned`, a list of Student ids, separate from Sessions.
3. **The Roster loses its Minutes columns.** Required Minutes are entered only on the Provider page. The Roster gains a **Providers** column of colored badges. It was first read-only, then made an editable picker like a Multi-select: picking a Provider Assigns the Student, and removing one asks first when minutes, a mark or Sessions would be affected (ADR 0010).
4. **Booking stays in the Planner.** The Provider page shows Required Minutes, Scheduled Minutes and status, and has a **Plan** button.
5. **The Planner lists the Provider's Caseload only.** A **Show all Students** toggle reaches everyone else. Booking an unassigned Student into a Session, or adding them to one, Assigns them to that Session's Providers. Planning for Everyone lists the whole Roster.
6. **Assigning.** Use a searchable multi-select picker, or **Assign everyone matching** with Conditions. Matching is one-time, not a live rule.
7. **Unassigning** drops that Provider's Required Minutes and Marked Scheduled for the Student. Their Sessions stay, the confirmation names them, and undo covers it.
8. **New Students.** A Student added from a Provider's page is Assigned to that Provider. One added on the Roster or from a Spreadsheet is Assigned to nobody. A new Provider starts with an empty Caseload.
9. **Migration.** Saved data without `assigned` puts every Student on every Provider's Caseload, with minutes and marks kept. A Provider with no Minutes column (`minutesPeriod: null`) becomes per week. `minutesPeriod` is never null after this.
10. **Files.** Export files go to version 2, and each Provider's entry in `minutes` carries `assigned`, a list of Student names. Importing a version 1 file that includes the Caseload Assigns all of that file's Students to each Provider in its `minutes`. A version 1 Backup goes through `migrateData`, which applies decision 9. An imported Provider's Week Assigns its Session Students to that Provider. Backups stay at version 1, because the Backup format itself doesn't change and `migrateData` handles the new field.
11. **The rename.** `/caseload` redirects to `/roster`, and the landing page, nav, dialogs, help and tour all say Roster.
12. **One table component, saved views.** The Roster and each Caseload keep their own hidden columns and column order in `AppData.views`. Views are keyed `roster` or by Provider id, covered by undo and Backups, and not carried in Exports. Name stays pinned first and always visible. Reordering doesn't change the Property order used elsewhere. Clicking any column header opens one menu in Notion's style, holding only what this app needs: a Property's name, icon, type and Show in Sessions, then sorting, hiding the column in this table, and deleting it. It replaced the separate sort arrow and Property popover. Columns move by dragging their headers sideways, by mouse or touch, with a line showing where they'll land; Name stays first. A drag starts only after the pointer moves a few pixels, so a click or tap still opens the menu. From the keyboard, the Columns menu's up and down buttons move columns, and new Properties are added with the + header.
13. **Export CSV** downloads the visible columns in view order, with rows in the current order. Multi-select Options are joined with ", ", a Checkbox is written as "Yes" or left blank, and minutes are plain numbers with the unit in the header. The headers are Property names, so the Spreadsheet import reads the file back.

## Build order

1. **Migration and files, test-first.** Add `assigned` and the per week default in `migrateProviders`, and write `migrate.test.ts` cases for old saved data. Then do the v2 files: `fileMinutes` and `applyMinutes` with `assigned`, the v1 fallback, Provider's Week import, and `transfer.test.ts` and `backup.test.ts` cases.
2. **Domain and store.** Add `assign`/`unassign` helpers in `providers.ts` with tests. Store actions are `assignStudents`, `unassignStudents` and `addStudent(name, assignTo?)`. Auto-Assign runs in `createSession`, `updateSession` and `setSessions` for Sessions whose Students or Providers changed. Remove `addMinutesColumn`/`removeMinutesColumn`, and make `deleteStudent` clean `assigned`.
3. **Roster rename.** Move the route, redirect, update the nav, landing, dialogs, help and tour, and add the Providers column. Remove the Minutes columns.
4. **Provider page.** Add `/providers/[id]`, make the card open it, and add breadcrumbs, the Caseload table with minutes columns, the period choice, the Assign picker and matching, Unassign with confirmation, and Plan.
5. **Planner.** Filter the Student list to the Caseload and add the Show all toggle.
6. **Shared table.** Pull the Roster's table into a component used by both pages. Add `views` with hide/reorder (a column menu, plus drag or move left/right) and Export CSV.
7. **Docs.** Update `CONTEXT.md`, and add ADR 0010 (Caseloads are Assigned, amending 0008) and ADR 0011 (Caseload renamed Roster).
