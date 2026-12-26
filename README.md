# Pi app mods

Personal mods for [Pi Roam](https://pi.dev), ported from
[herdr-app-mods](https://github.com/AfzalivE/herdr-app-mods). Each is a Pi Roam plugin.

- [**branch-prs**](plugins/branch-prs/README.md): **PRs** in the title bar lists the pull requests in the current branch's
  stack.
- [**open-in**](plugins/open-in/README.md): **Open in** in the title bar opens the session's worktree in Finder or an app
  you add.

Herdr's branch-changes isn't ported: Pi's Changes pane has its scopes, comments and Viewed.

## Install

On Pi's Plugins page, choose **Add plugin** and give this folder's full path.

## Develop

This needs Node 26.15.1 or later.

```sh
npm install
npm run format
npm run check
npm test        # needs Chrome or Chromium
```

Press **Apply** on the Plugins page to load an edit. `SHOTS=<folder> npm test` saves screenshots.
