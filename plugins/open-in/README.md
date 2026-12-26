# Open in

**Open in** in a session's title bar opens the session's worktree in Finder or an app you add. **Open in…** in the
command menu does the same.

To add, edit or delete apps, choose **Customize apps…** in the menu, or **Open in: Customize apps…** in the command menu.
It suggests installed apps that match a name. An app's icon comes from its command unless you give another app or image.

Apps are kept in `~/.config/pi-app-mods/open-in.json`, which you can also edit:

```json
{ "apps": [{ "name": "Zed", "command": "zed --existing" }] }
```

The command gets the folder as its last argument, and runs with your login shell's `PATH`. Until that file exists, the
apps of the Herdr mod (`~/.config/herdr-app/open-in.json`) are used.

Apps open on the Mac that runs Pi, so the button shows only for sessions that work on This device, and only for people
with Use on it. Opening Pi from a phone still opens the app on the Mac.
