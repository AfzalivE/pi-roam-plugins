# Projects

One conversation that coordinates a stream of work, modelled on
[Claude's Projects](https://code.claude.com/docs/en/claude-projects.md). You say what needs doing. The project's
coordinator answers quick questions itself and starts a thread for each piece of work. Threads run in parallel, share
the project's goal, instructions, memory, repositories and files, and report back.

Open it from its tile on Home, or with **Switch app**.

## What it does

- **New project**: a name, what to work on, and context: repositories on this machine, files and folders. Its icon and
  color are picked from the name.
- **Threads** are ordinary sessions. In a git repository each works in its own worktree, on a new branch from the default
  branch. The pane beside the conversation groups them: Ready for review, Waiting on you, Working, Landing, Idle,
  Resolved. Search, group, sort, pin, rename, resolve several at once, or set a reminder.
- **Questions**: what a thread asks shows in the thread and above the main conversation's composer. Answer in either.
- **Suggested threads** and **Setup recommendations** are cards you start or apply with a click.
- **Pull requests**: a thread's pull request is followed with `gh`. The thread is told once when its checks fail, or when
  someone with write access comments. Merged, the thread resolves by itself, as does one quiet for a week.
- **Context**: the project's files, those you drop in and those threads deliver, with a large viewer.
- **Scheduled tasks** run as threads. **Custom view** pins a widget, document or board made in the project.
- **Memory**: every thread reads `MEMORY.md` and adds to it.
- **Other projects**: a coordinator may message or read another project once you allow it.
- **Settings**: name and icon, instructions, a model for the coordinator and one for threads, notifications, memory,
  repositories and a setup script, token use by thread, pause, restart, archive and delete.
- **An existing session**: **Continue as new project** in its menu in Coding, **Continue a session here** in a project's
  menu, or **Move…** it into a project to make it a thread.

## Good to know

- Threads run on your machine, with your tools and sign-ins, and stop with it. Claude's run in Anthropic's cloud.
- Each running thread is a full session, and the coordinator takes a turn for each thread's news. That uses more tokens
  than one session does.
- A project keeps its files and worktrees in `~/.pi-projects/<name>-<id>/` on its machine. Deleting a thread removes its
  worktree unless it holds work not committed; its branch stays. Deleting a project leaves the folder.
- A file can be 25 MB at most.

[Claude Projects, analyzed](docs/claude-projects.md) compares the two part by part.
