# Special Ed Scheduler

A tool for school service providers (e.g. speech-language pathologists) to layer the many weekly schedules that constrain their students and find the time those students have free in common for services.

## Language

### People

**Provider**:
A service professional (e.g. an SLP or OT) who serves Students in Sessions. One person using the tool may book Sessions for several Providers.
_Avoid_: Teacher, user, therapist, SLP (as a general term)

**Me**:
The Provider the person using the tool identifies as, named when they first start. New Sessions go to Me unless the Planner is planning for another Provider.
_Avoid_: Default Provider, current user, self

**Student**:
One child on the Roster, identified by a unique Name.
_Avoid_: Kiddo, kid, client

**Roster**:
Every Student in the tool, whichever Providers serve them. A Student can be on the Roster and on nobody's Caseload.
_Avoid_: Caseload (for everyone), class, list

**Caseload**:
The Students Assigned to one Provider. Each Provider has their own; a Student can be on several, or none.
_Avoid_: Roster (for one Provider's Students), list, kiddos

**Assigned**:
A Student a Provider is responsible for serving, and so on that Provider's Caseload. Only Assigned Students have Required Minutes or are Marked Scheduled with a Provider, and booking a Student into a Provider's Session Assigns them. Taking a Student off a Caseload clears their Required Minutes and Marked Scheduled with that Provider, but leaves their Sessions.
_Avoid_: Served, on caseload, linked

**Name**:
The required, unique, free-text identifier of a Student; need not be a legal name. Unlike a Property, it can't be removed or left unset.
_Avoid_: ID, label

**Property**:
A Provider-defined attribute every Student can have a value for, of type Select (one Option, e.g. Grade, Teacher), Multi-select (any number of Options, e.g. Services: Speech, OT), Checkbox (e.g. EL) or Text (any free text, e.g. Room). A Multi-select with no Options chosen is unset; its Options always read in the Property's Option order. A Property's type is fixed once it's added. Properties can be added, renamed and removed; a Student may leave any Property unset. A Property can be shown in Sessions, so each Student's value appears beside their Name wherever Sessions are shown: the Planner, the Printout and the Calendar File.
_Avoid_: Tag, field, attribute, boolean

**Option**:
One of the values a Select or Multi-select Property takes (e.g. "4th" for Grade). Its Options are the values its Students currently use; deleting one removes it from every Student and Condition.
_Avoid_: Tag, choice, badge

### Schedules

**Schedule**:
A named weekly layer of time that applies to some Students, made of Blocks that are each Busy, Non-preferred or Normal (e.g. "Specials", where PE is Busy and Library is Non-preferred).
_Avoid_: Calendar, layer, Allow Schedule, Deny Schedule, blocking schedule

**Block**:
One stretch of time within a Schedule, sharing the same start and end across one or more Linked Days. Each Block has a Kind (Busy, Non-preferred or Normal), its own colour, and may have a Label. Colour is only for telling Blocks apart; it doesn't change what the time means. Blocks in the same Schedule may overlap; overlapping time counts once, as Busy if any of them is.
_Avoid_: Window, slot, event, span

**Kind**:
What a Block's time means for its Students: Busy, Non-preferred or Normal.
_Avoid_: Tier, type, status

**Label**:
The optional name of one Block (e.g. "Art" in "Specials"), the same on all its Linked Days. A Block without one goes by its Schedule's name.
_Avoid_: Title, name, event name

**Busy**:
The Kind of Block whose Students can't be seen in its time (e.g. Recess).
_Avoid_: Blocked, unavailable, hard

**Non-preferred**:
The Kind of Block whose Students could be seen in its time, but would rather not be (e.g. during reading). It isn't Free Time, and a Session there is a Non-preferred Conflict.
_Avoid_: Warning, soft, preferred-not, avoid

**Normal**:
The Kind of Block shown for context only (e.g. Lunch, so a Provider sees the whole day). Its time stays Free Time, and a Session there is no Conflict. The Planner outlines the selected Students' Normal Blocks.
_Avoid_: Free, reference, non-blocking, label-only

**Linked Days**:
The contiguous run of weekdays a Block (or Session) covers together, so editing its time on one changes it on all (e.g. Mon–Fri, or Thu–Fri).
_Avoid_: Recurrence, repeat

**Audience**:
The rule that decides which Students a Schedule applies to: either Everyone, or a set of Conditions that must all match. Membership is live: a Student who gains a matching Property value joins automatically.
_Avoid_: Assignees, filter, criteria, tags

**Everyone**:
An Audience that matches every Student on the Roster, present and future.
_Avoid_: All students, select all

**Condition**:
One test on a Student's Property within an Audience: a Select Property "is any of" given Options, a Multi-select Property "has any of" or "has all of" given Options, a Text Property "is any of" given values its Students have, or a Checkbox Property "is checked"/"is unchecked". Name can also be used in a Condition, the same way as Text. An Audience has at most one Condition per Property, so choosing more values always widens a Condition (or, for "has all of", narrows it) and never makes an impossible pair like "Grade is 4th" and "Grade is 5th".
_Avoid_: Filter, rule, clause

**Folder**:
A named, colored place on the Schedules page that holds Schedules and other Folders, nested to any depth. Every Schedule and Folder sits in exactly one Folder or at the top level. A Folder is only for organizing: it never changes a Schedule's Audience, Free Time or Conflicts, and it doesn't travel in an Export. Its color is only for telling Folders apart. Deleting a Folder deletes everything inside it, and Undo restores it all.
_Avoid_: Group, category, tag, directory

**Template Week**:
The single repeating Monday–Friday week all Schedules and Sessions are defined on; it has no calendar dates.
_Avoid_: Calendar week

### Planning

**Free Time**:
For one Student, the time outside all of their Schedules' Busy and Non-preferred Blocks, less their Sessions. Overlapping Blocks make a Student no more Busy than one.
_Avoid_: Open time, availability

**Common Free Time**:
The time that is Free Time for every Student in a selected group.
_Avoid_: Overlap, shared availability

**Session**:
A booked time on one or more Linked Days of the Template Week in which one or more Providers serve a group of Students. A Session is kept even if all of its Students or Providers are removed.
_Avoid_: Event, appointment, meeting

**Required Minutes**:
How many minutes one Provider must serve one Student, e.g. from their IEP. Each Provider enters theirs all per week or all per month; a month counts as 4 weeks, since the Template Week repeats. Unlike a Property, they belong to one Provider, so they can't be used in a Condition.
_Avoid_: Service minutes, mandated minutes, goal

**Scheduled Minutes**:
How many minutes of one Provider's Sessions a Student is in each Template Week: each Session's length times its Linked Days, with time the Student's own Sessions overlap counted once. A group Session counts in full for each of its Students, and a Session with a Conflict still counts.
_Avoid_: Served minutes, booked minutes

**Fully Scheduled**:
A Student whose Scheduled Minutes with a Provider reach their Required Minutes. Going over still counts, but is flagged.
_Avoid_: Done, complete, met

**Marked Scheduled**:
A Student the Provider has said needs nothing more from them, whatever their minutes (e.g. consult only, or served elsewhere). It belongs to one Provider and lasts until that Provider clears it. With Fully Scheduled Students, they make up a Provider's scheduled Students; everyone else is still unscheduled.
_Avoid_: Done, hidden, archived, excused

**Conflict**:
A Session that overlaps time that isn't Free Time for one of its Students, or that overlaps another Session of one of its Providers. It's a Busy Conflict if any of that time is Busy or another Session, and otherwise a Non-preferred Conflict. Conflicts are allowed and flagged, not prevented.
_Avoid_: Error, clash, soft conflict, warning

**Planner**:
The screen where you pick a Provider to plan for, select Students from their Caseload (unscheduled ones first, or anyone on the Roster when asked), see how many of them are Busy or Non-preferred at each time, and book Sessions into Common Free Time while tracking each Student's Scheduled Minutes against their Required Minutes.
_Avoid_: Layout page, scheduling page

### Sharing

**Export**:
A file of some Schedules, the Roster (with each Provider's Caseload and Required Minutes), some Providers' Weeks, or any mix, sent to a teammate so they needn't re-enter it. Importing one adds to what's there, except that an imported Provider's Week replaces the one already there.

**Provider's Week**:
All the Sessions one Provider serves, carried in an Export with the Students in them. Re-importing a newer Export of the same Provider (matched by name) brings their Week up to date.
_Avoid_: Provider schedule (Schedules are something else)
_Avoid_: Share, template

**Spreadsheet**:
A CSV or Excel file of Students from another program (e.g. a caseload or student information system), imported by matching each of its columns to Name, an existing Property, a new Property, or nothing. Importing one only adds Students whose Name isn't already on the Roster.
_Avoid_: CSV import, roster upload, Export

**Printout**:
The Planner's Sessions on paper (or as a PDF), printed Condensed or Full. Condensed is the week at a glance on one landscape page, where a crowded Session shows "+N more". Full adds a portrait page for each day with Sessions, listing every Session's Students and Notes in full, with that day's Normal Blocks for the printed Students.
_Avoid_: Export, report, PDF export

**Calendar File**:
The Planner's Sessions as a file for Google Calendar, Outlook and the like, each repeating weekly on its Linked Days. Unlike an Export, it's for a calendar app, not a teammate, and can't be imported back.
_Avoid_: Export, ICS export, sync

**Backup**:
A file of everything in the tool, Sessions and Providers included, kept for safekeeping or to move browsers. Importing one replaces everything.
_Avoid_: Account export, snapshot
