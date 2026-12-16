# Server Stats

See CPU and memory use in the OpenCode session header. Click the readings to check disk space, resource history and which projects have running or waiting sessions.

[npm](https://www.npmjs.com/package/opencode-server-stats) · [Metrics](https://github.com/dbpolito/opencode-server-stats/blob/main/docs/metrics.md) · [MIT license](https://github.com/dbpolito/opencode-server-stats/blob/main/LICENSE)

![Server Stats dashboard showing CPU and memory graphs, disk space and active projects in OpenCode Desktop](https://raw.githubusercontent.com/dbpolito/opencode-server-stats/main/docs/screenshot.jpg)

## Install

Run this on the machine running OpenCode Dev (Rune). Repeat it on each remote OpenCode server you want to monitor.

```sh
opencode plugin add opencode-server-stats
```

Approve `server-write` when prompted. Rune requires it for all plugin RPC calls, including reading stats and changing history retention. To update, run `opencode plugin update opencode-server-stats`.

## View server history

Run `/server-stats` and select a server. Use the gear menu to change the refresh interval or how long to keep history. Each server stores seven days by default. The plugin collects no prompts or message contents.

## Upgrading from an older install

If you installed a ZIP, move `opencode-server-stats` out of Rune's `plugins` folder and reload plugins. The manual copy takes priority over npm. Leave `plugin-data` in place.

For Electron, use [opencode-server-stats@0.2.2](https://github.com/dbpolito/opencode-server-stats/tree/v0.2.2).
