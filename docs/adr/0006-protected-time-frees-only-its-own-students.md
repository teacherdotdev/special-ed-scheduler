---
status: superseded by ADR-0007
---

# Protected Time frees only its own Students

Protected Time used to free its time for every Student selected with its Students: if Iris had Protected Time at 10:00, the Planner showed 10:00 as free for the whole group, and a Session there was no Conflict for anyone, even a Student who was at recess. An SLP reviewing the tool said this is wrong. Protecting Iris's speech block says nothing about whether Lena is free at 10:00, so freeing it for Lena hides real Conflicts.

Each Student's Schedules are now resolved on their own first: Protected Time frees only that Student's Busy and Non-preferred time. The Planner then combines the resolved Students, so a time is free for the group only if it's free for each of them, and the shading shows how many are Busy there. A Student whose Protected Time overlaps another Student's recess now shows as a Conflict for the other Student, which is the point. We kept Protected Time as a kind of Schedule, not a per-Window tier, because it applies to the same Students as the rest of its Schedule and the person using the tool thinks of it as one thing ("Iris's speech block").
