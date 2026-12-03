# Claude Usage

> **Unofficial.** This project is not affiliated with, endorsed by, or sponsored by Anthropic. Claude is a trademark of Anthropic, PBC.

A GNOME Shell extension that shows your Claude plan usage in the top bar.

![The Claude Usage menu open from the top bar, showing session and weekly usage bars](screenshot.png)

Click the panel icon to open a menu. For each usage limit (for example the session and weekly limits), it shows:

- a progress bar with the percentage used
- when the limit resets

It reads the OAuth token that [Claude Code](https://claude.com/claude-code) stores in `~/.claude/.credentials.json` and sends it to the Anthropic usage API. If the token is missing, expired or corrupted, the menu tells you how to fix it.

**Privacy:** the token is sent only to `api.anthropic.com`, to fetch your usage. The extension reads nothing else, stores nothing and sends nothing anywhere else.

**Heads-up:** the usage endpoint (`/api/oauth/usage`) isn't a documented public API. Anthropic can change it at any time, which may break the extension until it's updated.

## Requirements

- GNOME Shell 45–49
- Claude Code installed and logged in (`claude`, then `/login`), so `~/.claude/.credentials.json` exists
- To build:
  - Node.js and npm
  - `make`
  - `zip`
  - `glib-compile-schemas` (from the `libglib2.0-bin` package on Debian/Ubuntu)

## Build

```sh
make pack       # installs npm deps, compiles TypeScript, creates claude-usage.zip
make install    # builds the zip and installs it with gnome-extensions
make clean      # removes dist/, node_modules/ and the zip
```

After `make install`, log out and back in. On X11 you can press `Alt+F2` and type `r` instead. Then enable the extension:

```sh
gnome-extensions enable claude-usage@wardenbug.github.io
```

## Test

Run the extension in a nested GNOME Shell so a crash doesn't take down your session:

```sh
make install

# GNOME 49
dbus-run-session gnome-shell --devkit --wayland

# GNOME 45–48
dbus-run-session -- gnome-shell --nested --wayland
```

In the nested window, open a terminal and run `gnome-extensions enable claude-usage@wardenbug.github.io`. Then click the panel icon.

Watch the logs in another terminal:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

To check the error messages, temporarily rename `~/.claude/.credentials.json` and reopen the menu.

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
