# Schedules sit in colored Folders, with Undo instead of a Trash

Once a Provider has Schedules for every grade, special and lunch period, one grid of cards gets hard to scan. Providers already know Google Drive, so the Schedules page now works like it. Schedules sit in Folders, Folders nest to any depth, and each Folder has a color from the Provider palette. Every Schedule and Folder sits in exactly one Folder or at the top level, with no shortcuts that put one thing in two places. Each Folder has its own page, `/schedules/folder/<id>`, so it can be bookmarked. Breadcrumbs show the path, and cards can be dropped on a breadcrumb to move them up.

**A Folder is only for organizing.** Where a Schedule sits never changes its Audience, Free Time, Conflicts or anything the Planner shows. Folders are only on the Schedules page; Students, Providers and Sessions aren't in them.

**Folders don't travel in an Export.** A teammate's Folders are theirs, so an Export carries Schedules without them, and imported Schedules land in the Folder the Provider has open. A Backup carries Folders, because it's everything in the browser. Saved data from before Folders loads with every Schedule at the top level.

**Deleting a Folder deletes everything inside it, and Undo is the safety net.** This is what Drive users expect. The confirmation counts the Folders and Schedules going and the Students they apply to, because removing a Schedule changes those Students' Free Time.

**Considered options.** Test Parrot (its ADR-0051) pairs Folders with a 30-day Trash. Here every change already goes through Undo, which survives a refresh. A Trash would be a second way to get things back, and deleted Schedules would sit there with no effect on Free Time, which is confusing. Moving the contents up a level, or allowing only empty Folders to be deleted, would also protect work. Neither is what Drive users expect, and Undo protects work just as well.
