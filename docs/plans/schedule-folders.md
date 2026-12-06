# Plan: Schedules in colored Folders

The Schedules page becomes a Drive-style home for Schedules. Schedules sit in Folders that nest and each have a color, like Google Drive. It follows test-parrot's ADR-0051, with two differences: it covers Schedules only, and it has no Trash, because deletes already go through undo. Caseload, Providers and Planner don't change.

## Decisions

1. **What Folders hold.** A Folder holds Schedules and other Folders. Folders nest to any depth. Every Schedule and Folder sits in exactly one Folder or at the top level. There are no shortcuts.
2. **Folders are only for organizing.** Where a Schedule sits never changes its Audience, Free Time, Conflicts or the Planner. A Schedule's Windows apply the same in any Folder.
3. **Color.** Each Folder has one color, picked from `PALETTE` with the existing `ColorPicker`. The color shows on the Folder's card, as its icon fill and left border like Schedule cards, and in the breadcrumb. A new Folder gets the next unused palette color. The color is only for telling Folders apart, like a Window's color. Schedule cards keep their Window-color swatch.
4. **URLs.** The top level stays at `/schedules`. Each Folder gets its own bookmarkable URL, `/schedules/folder/[id]`, so it doesn't clash with `/schedules/[id]`. Breadcrumbs show the Folder path, for example `Schedules › Specials › 4th grade`. A Schedule's own page shows the path too, so you can get back to its Folder.
5. **Creating.** The **New Schedule** button becomes a **New** menu with **Schedule** and **Folder**. Whatever you create lands in the Folder you're in. A new Folder opens an inline name field.
6. **Moving.** Two ways to move a card. You can drag a card onto a Folder card, or onto a breadcrumb to move it up. Each card's `…` menu also gets **Move to…**, a Folder tree picker you can use from the keyboard. A Folder can't be moved into itself or into a Folder inside it.
7. **Deleting a Folder** deletes everything inside it, as Drive does. The confirmation counts what's going: "3 Folders and 7 Schedules, which apply to 41 Students". **Undo** restores it all. There's no Trash.
8. **Export and Import.** Exports carry no Folders, the same rule as test-parrot's packages. An imported Schedule lands in the Folder you're in when you import. **Export all** on a Folder page exports that Folder's Schedules, sub-Folders included. A Backup already carries everything, Folders included, because it's the whole `AppData`.
9. **Order.** Folders come first, then Schedules, both sorted by name. That's the Drive default. Manual reordering isn't in scope.

## Data

```ts
// types.ts
export interface Folder {
	id: string;
	name: string;
	color: string;
	/** null at the top level. */
	parentId: string | null;
}
// Schedule gains:
folderId: string | null;
// AppData gains:
folders: Folder[];
```

`migrateData` defaults `folders` to `[]` and each Schedule's `folderId` to `null`. It also moves a Schedule whose Folder is missing up to the top level. `parseTransferFile`/`applyImport` drop any `folderId` that came in and set the current Folder instead.

## Build order (test-first, `src/lib/domain/folders.ts`)

1. **Domain and tests.** Write `folderPath(id)` for breadcrumbs, `descendants(id)`, `canMoveTo(item, target)` to block cycles, `contents(folderId)` for sorted Folders then Schedules, `deleteFolder` for the cascade, and `countInside(id)` for the delete warning. Add tests in `folders.test.ts` and cases in `migrate.test.ts` and `backup.test.ts`.
2. **Store.** Add `createFolder(parentId)`, `renameFolder`, `recolorFolder`, `moveItems(ids, folderId)` and `deleteFolder`, all through `change()` so undo covers them. Change `createSchedule(folderId)` to take the Folder.
3. **Schedules page.** Turn it into a shared `FolderView` that renders both `/schedules` and `/schedules/folder/[id]`. Folder cards get the color, the item count and a `…` menu with Rename, Color, Move to…, Export and Delete. The empty state says how to make a Folder.
4. **Moving.** Add drag-and-drop onto Folder cards and breadcrumbs, and the **Move to…** dialog.
5. **Layout crumbs.** Teach the crumbs in `+layout.svelte` about Folder paths for Folder and Schedule pages.
6. **Import and Export.** Make imports land in the current Folder and add a Folder-scoped **Export all**.
7. **Docs.** Add **Folder** to `CONTEXT.md` under Schedules ("A named, colored place on the Schedules page that holds Schedules and other Folders. Organization only: it never changes what a Schedule means." _Avoid_: Group, category, tag). Write `docs/adr/0009-schedules-in-folders.md` recording decisions 1, 7 and 8 and the choice of undo over Trash.

## Out of scope

- Folders for Students, Providers or Sessions.
- Trash, Starred and Recent.
- Coloring individual Schedules apart from their Windows.
- Manual card ordering.
