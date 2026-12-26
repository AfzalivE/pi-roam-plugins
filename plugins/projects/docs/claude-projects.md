# Claude Projects, analyzed

What Claude's redesigned Projects do, from Anthropic's docs and from using them in Claude Desktop 20.3155.1 on
2026-12-26, and what this plugin gives for each part.

Sources: [Let Claude coordinate ongoing work with Projects](https://code.claude.com/docs/en/claude-projects.md),
[the announcement](https://claude.com/blog/projects-redesigned), and one throwaway project ("Pi Roam Lab", archived
after the test). It had no repository, so what is said of branches and pull requests comes from the docs alone, as do
messages between projects and moving a session in.

## The idea

A project is one long conversation with a **coordinator**. It answers quick questions itself and starts a **thread** for
each piece of work. Threads are full sessions that run in parallel, each on its own branch. They share the project's
goal, instructions, memory, repositories and files, and report back. A pane beside the chat shows them by state.

## What the live app showed that the docs don't say

- The project's icon and color are picked from its name. There are about 80 icons and 10 colors.
- A project without a repository starts with a greeting and four starters (Pick up recent work, Add a repo, Make a plan,
  Use my tools). No model turn runs.
- A thread has a one-line **status** under its name and a **step list** (3 steps, ticked off). The chat's link to a
  thread shows "Step 1 of 3".
- A thread's question shows **in the main chat too**, as a card with options (one may be "Recommended", each with a line
  of explanation), labelled with its thread and with "View thread". It can be answered from either place.
- Files a thread delivers show as cards in the thread and in the chat, and open in a large viewer with the thread beside
  it.
- The pane has a fourth tab kind, **Custom view**: a pinned artifact.
- The threads list can be searched, grouped (status, date, none) and sorted (last activity, name, date created), and
  several threads can be resolved at once.
- A thread's menu: open in a new window, share, mark as unread, rename, pin, add a reminder, resolve, delete.
- Settings have a **Notifications** page (all new messages, coordinator and what needs you, needs your input, nothing).
- Project instructions take 32,768 characters. The docs say 16,000.
- With memory off in the account's settings the coordinator says it can't remember, and goes on.
- The coordinator's effort is fixed; only its model is a choice. Threads take a model and an effort.
- Pausing puts a "Paused" mark in the header and a Resume banner where the message box was.

## Part by part

| Claude | Here |
| --- | --- |
| Coordinator conversation, routing, several tasks as parallel threads | The same: a session of its own with the project's tools |
| Threads as cloud sessions, or on your computer through Remote Control | Sessions on the project's machine |
| A branch per thread from the default branch | A git worktree and branch per thread and repository |
| Pull request states, auto-fix on failed checks and comments | From `gh`, looked at every 90 seconds and when a thread ends a turn. Only comments of owners, members and collaborators are passed on |
| Overview: groups, search, group by, sort by, select and resolve | The same, plus steps shown in the list |
| Thread menu: new window, share, unread, rename, pin, reminder, resolve, delete | The same, plus Stop |
| Status line and step list | The same |
| Question cards in the thread and the main chat | The same. In the main chat they stand above the composer until answered |
| Suggested threads, Setup recommendations | The same |
| Context: instructions, pinned, folders, upload, viewer beside its thread | The same. No Google Drive and no storage meter |
| Scheduled tasks, tasks as threads, edit, switch, run | The same, kept by this Pi: one missed while Pi was off runs once at the next start |
| Custom view: a pinned artifact | A pinned widget, document or board |
| Project memory: `MEMORY.md` and files, editable in settings | The same |
| Instructions up to 32,768 characters, goal up to 8,000 | The same limits |
| Models: coordinator, threads with effort | The same, from Pi's model providers. The coordinator's thinking level can be chosen too |
| Cloud environment, network access, setup script | The project's machine and a setup script |
| Continue when a usage limit resets | A thread a limit stopped is tried again every 20 minutes |
| Read or message other projects, ask once or always | The same |
| Notifications, four levels | The same, through the browser's or app's notifications, while a page of Pi is open |
| Usage by thread and schedule | Tokens by thread. A schedule's runs count as their threads |
| Pause, restart, archive, delete | The same |
| Continue a session as a new or in an existing project, move it in | The same |
| First project with a repository: the coordinator takes a first turn | The same |
| Classic projects, upgrades, organization switches, mobile apps | Not here: nothing to upgrade from; Pi's page works on a phone |
| Voice, dictation, reactions, sending feedback to Anthropic | Not here |
