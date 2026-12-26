# Review

A side view of a session, forked from Pi's own **Changes** pane. Open it with **+** beside the session's tabs. It has
all of that pane, and:

- **Find**: the bar at the top, **Cmd-F** in the pane (again: the browser's own find). It ignores case and searches
  every diff listed, the ones not scrolled to included. **Enter** and **Shift-Enter** step, **Esc** clears. Folded and
  Viewed files aren't searched; the bar counts them.
- **The file list** is flat, laid out as in [herdr-app-mods](https://github.com/AfzalivE/herdr-app-mods): to the right of
  the diffs from 36rem, and above them in a narrower pane, open until you click its bar. It marks the file you are at.
- **+N more lines** between hunks opens the unchanged lines there, whole or 10 at a time, in place of Pi's All lines.
- **Uncommitted and Branch** always show, and the pane opens on the one picked last, Uncommitted at first.
- **A click on a file's head** folds it; one on its name opens the file in a tab.
- **Any base**: click the branch after the arrow to compare with another, such as the branch below in a stack. Kept per
  folder in this browser.
- **Commit all** commits every uncommitted change, untracked files too, with your hooks and signing.
- **Discard** on a file's row, with the pointer on it, puts it back as committed, or deletes a new file, after asking. It can't be undone.
- **Viewed** lasts across reloads, in this browser, until the file's diff changes.
- **Fast**: a session's changes are read as it shows, and both tabs together, in one `git diff` each rather than one per
  file. What was read is kept while the files stay as they are.
- **Live**: while it shows, the pane looks every 4 seconds whether the files changed. Past 200 changed files, an edit to
  one of the rest may wait for Refresh or the end of the agent's turn.

Commit and discard are refused when the files changed since the pane read them. All of it needs Use on the machine.

Comments are Pi's own: both panes show the same ones, and the agent's review tools work on them. The plugin needs Pi's
**Version control** and **Git** on, so the Changes pane stays too.

Like Pi's, the Branch view starts at the commit before the branch's oldest: after a merge from the base it can show
changes the base has too.

## Keeping up with Pi

Forked from Pi Roam 1.12.0: `plugins/vcs` (the pane, `review-pane.tsx` being `changes-pane.tsx`) and
`plugins/git/git-run.ts` in `@earendil-works/pi-roam`. To take over a later version's changes, compare the two versions of
those files. Pi is MIT, Copyright (c) 2026 Earendil Inc.: [LICENSE](LICENSE) keeps its notice.
