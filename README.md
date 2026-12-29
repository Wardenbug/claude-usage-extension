# AI Usage Monitor

Click **AI** in the GNOME top bar to see how much of each Claude and Codex limit you’ve used and when it resets. The percentage beside the icon shows Claude session usage.

## Set up your accounts

Open **Preferences → General → Providers** to switch Claude Code and Codex on or off independently. Both are on by default. Turning a provider off hides its section and stops its requests immediately. Turning Claude Code off also hides the top-bar percentage and pauses automatic refresh.

| Provider | Sign in | When usage refreshes |
| --- | --- | --- |
| [Claude Code](https://claude.com/claude-code) | Run `claude`, then `/login` | On startup and every 5 minutes by default. Change the interval in Preferences. |
| Codex CLI | Run `codex login` and sign in with ChatGPT | Each time you open the menu. The extension starts and stops the app server for you. |

Click **Refresh** to update enabled providers immediately.

- **Codex missing from the menu?** Check that GNOME Shell can find `codex` on its `PATH` or at `/home/linuxbrew/.linuxbrew/bin/codex`.
- **Using only Codex?** Turn off Claude Code to hide its sign-in prompt.

## Privacy

- **Claude** — The extension reads the OAuth token from `~/.claude/.credentials.json` and sends it only to `api.anthropic.com`. Anthropic’s `/api/oauth/usage` endpoint is undocumented and may change.
- **Codex** — The extension asks a local `codex app-server` for account limits. The CLI handles authentication and contacts OpenAI. The extension stops the server after the request finishes or times out after 10 seconds.

The extension does not save usage data. This independent project is unaffiliated with Anthropic and OpenAI.

## Build and install

Requires GNOME Shell 45–49. To build from source, install Node.js, npm, `make`, `zip`, and `glib-compile-schemas` (part of `libglib2.0-bin` on Debian and Ubuntu).

```sh
make pack       # installs npm deps, compiles TypeScript, creates claude-usage.zip
make install    # builds the zip and installs it with gnome-extensions
make clean      # removes dist/, node_modules/ and the zip
```

After `make install`, log out and back in. On X11 you can press `Alt+F2` and type `r` instead. Then enable the extension:

```sh
gnome-extensions enable claude-usage@wardenbug.github.io
```

## Run in a nested GNOME Shell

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

Check that each provider shows its own sync time below its bars. Reopen the menu in the next minute, before the next Claude refresh. Only the Codex time should change. Click **Refresh** to update both enabled providers. Turn both off and verify the menu points you to Preferences.

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
