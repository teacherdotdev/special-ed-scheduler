# Service Scheduler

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
One child on the Caseload, identified by a unique Name.
_Avoid_: Kiddo, kid, client

**Caseload**:
Every Student in the tool, whichever Providers serve them. Which Providers serve a Student follows from their Sessions.
_Avoid_: Roster, class, list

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
A named, colored weekly layer of time that applies to some Students; its marked time is when they can't be seen (e.g. Recess, Outside School Hours). Every Schedule works this way except Protected Time.
_Avoid_: Calendar, layer, Allow Schedule, Deny Schedule, blocking schedule

**Protected Time**:
A kind of Schedule whose marked time stays free for its Students no matter which other Schedules cover it (e.g. a speech block that must never be lost to an assembly). It never frees time taken by Sessions.
_Avoid_: Override, Allow Schedule, exception, opening

**Window**:
One stretch of time within a Schedule, sharing the same start and end across one or more Linked Days. Windows in the same Schedule may overlap; overlapping time counts once.
_Avoid_: Block, slot, event, span

**Linked Days**:
The contiguous run of weekdays a Window (or Session) covers together, so editing its time on one changes it on all (e.g. Mon–Fri, or Thu–Fri).
_Avoid_: Recurrence, repeat

**Audience**:
The rule that decides which Students a Schedule applies to: either Everyone, or a set of Conditions that must all match. Membership is live: a Student who gains a matching Property value joins automatically.
_Avoid_: Assignees, filter, criteria, tags

**Everyone**:
An Audience that matches every Student on the Caseload, present and future.
_Avoid_: All students, select all

**Condition**:
One test on a Student's Property within an Audience: a Select Property "is any of" given Options, a Multi-select Property "has any of" or "has all of" given Options, a Text Property "is any of" given values its Students have, or a Checkbox Property "is checked"/"is unchecked". Name can also be used in a Condition, the same way as Text. An Audience has at most one Condition per Property, so choosing more values always widens a Condition (or, for "has all of", narrows it) and never makes an impossible pair like "Grade is 4th" and "Grade is 5th".
_Avoid_: Filter, rule, clause

**Template Week**:
The single repeating Monday–Friday week all Schedules and Sessions are defined on; it has no calendar dates.
_Avoid_: Calendar week

### Planning

**Free Time**:
For one Student, the time outside all of their Schedules, plus their Protected Time, less their Sessions.
_Avoid_: Open time, availability

**Common Free Time**:
The time that is Free Time for every Student in a selected group, plus any one of their Protected Time, which stays free for the whole group whatever else covers it._Avoid_: Overlap, shared availability

**Session**:
A booked time on one or more Linked Days of the Template Week in which one or more Providers serve a group of Students. A Session is kept even if all of its Students or Providers are removed.
_Avoid_: Event, appointment, meeting

**Conflict**:
A Session that overlaps time that isn't Free Time for one of its Students, or that overlaps another Session of one of its Providers. Inside any of its Students' Protected Time, no Schedule makes a Conflict for any of them; only other Sessions can. Conflicts are allowed and flagged, not prevented.
_Avoid_: Error, clash

**Planner**:
The screen where you pick a Provider to plan for, select Students, see their Schedules layered together, and book Sessions into Common Free Time.
_Avoid_: Layout page, scheduling page

### Sharing

**Export**:
A file of some Schedules, a Caseload, some Providers' Weeks, or any mix, sent to a teammate so they needn't re-enter it. Importing one adds to what's there, except that an imported Provider's Week replaces the one already there.

**Provider's Week**:
All the Sessions one Provider serves, carried in an Export with the Students in them. Re-importing a newer Export of the same Provider (matched by name) brings their Week up to date.
_Avoid_: Provider schedule (Schedules are something else)
_Avoid_: Share, template

**Spreadsheet**:
A CSV or Excel file of Students from another program (e.g. a caseload or student information system), imported by matching each of its columns to Name, an existing Property, a new Property, or nothing. Importing one only adds Students whose Name isn't already on the Caseload.
_Avoid_: CSV import, roster upload, Export

**Printout**:
The Planner's Sessions on paper (or as a PDF): the week at a glance with each Session's Students in full, then each day's Sessions with their Notes.
_Avoid_: Export, report, PDF export

**Calendar File**:
The Planner's Sessions as a file for Google Calendar, Outlook and the like, each repeating weekly on its Linked Days. Unlike an Export, it's for a calendar app, not a teammate, and can't be imported back.
_Avoid_: Export, ICS export, sync

**Backup**:
A file of everything in the tool, Sessions and Providers included, kept for safekeeping or to move browsers. Importing one replaces everything.
_Avoid_: Account export, snapshot
