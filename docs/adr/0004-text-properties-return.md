# Text Properties return, under a new stored type

Properties used to have a Text type, which was folded into Select: every distinct value became an Option, so Text added nothing a Select couldn't do, and loading old data still converts a stored `text` type to Select. Importing Spreadsheets brought back columns that aren't shared values at all, like Room or Student ID, where making every value an Option would be junk. So Text is a Property type again.

Old saves, Exports and Backups still say `text` and mean Select, so the new type is stored under a different value. Reusing `text` would have made every old Select Property load as Text and silently lose its Options. The cost is a stored name that doesn't match the type's display name, and a legacy `text` that has to be kept forever.
