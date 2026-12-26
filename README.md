# Pi Roam plugins

Personal plugins for [Pi Roam](https://pi.dev), ported from
[herdr-app-mods](https://github.com/AfzalivE/herdr-app-mods).

- [**branch-prs**](plugins/branch-prs/README.md): **PRs** in the title bar lists the pull requests in the current branch's
  stack.
- [**open-in**](plugins/open-in/README.md): **Open in** in the title bar opens the session's worktree in Finder or an app
  you add.
- [**projects**](plugins/projects/README.md): **Projects**, an app where one conversation coordinates a stream of work: it
  starts threads, each in a worktree of its own, and tracks them. Modelled on Claude's Projects.
- [**review**](plugins/review/README.md): **Review**, a fork of Pi's Changes pane with find, a file list that stays open,
  any base branch, commit and discard. It takes the place of Herdr's branch-changes, but for go to definition.

## Install

On Pi's Plugins page, choose **Add plugin** and enter:

```text
git:github.com/AfzalivE/pi-roam-plugins
```

That adds all four; turn off the ones you don't want there. They need Pi Roam 1.12 or later.

## Develop

Clone the repository and add the clone's full path as the plugin instead, so Pi runs your copy.

This needs Node 26.15.1 or later.

```sh
npm install
npm run format
npm run check
npm test        # needs Chrome or Chromium
```

Press **Apply** on the Plugins page to load an edit. `SHOTS=<folder> npm test` saves screenshots.

## License

[MIT](LICENSE). Review includes code from Pi Roam and icons from Lucide: see [its notices](plugins/review/LICENSE).
