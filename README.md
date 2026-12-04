# opencode-server-stats

CPU, memory and disk stats for **OpenCode Desktop (Electron)** and **OpenCode Rune**, with live readings in the session header and a dashboard for history.

![Server Stats dashboard showing CPU and memory graphs, disk space and active projects in OpenCode Desktop](docs/screenshot.jpg)

Both apps use the same server plugin and share its saved history. Server measurements have been tested on macOS; Linux and Windows still need live testing.

## What it shows

- OpenCode CPU in cores and memory in MB/GB.
- Server CPU and memory percentages, plus cached memory, swap and disk space.
- Running and waiting session counts, grouped by active project.
- Resource graphs from 5 minutes to 30 days, depending on retention.

History stays on each server through OpenCode's plugin storage. Retention defaults to 7 days. There is no external telemetry, and the plugin does not read prompts or message contents.

## Install

### 1. Install the collector

Run this on each OpenCode server you want to monitor:

```sh
opencode plugin add opencode-server-stats
```

Or add the package to `plugins` in `~/.config/opencode/opencode.jsonc` (or `opencode.json`), keeping your existing entries:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-server-stats"]
}
```

### 2. Set up your desktop app

#### OpenCode Desktop (Electron)

Desktop 2.2.0+ loads the dashboard automatically from the npm plugin. If you installed the collector only on a remote server, also run the install command on your desktop machine so its global config loads the UI.

#### OpenCode Rune

Rune needs a build with the JavaScript plugin API (contract 1.15). On the machine running Rune, [download the ZIP](https://github.com/dbpolito/opencode-server-stats/releases/latest/download/opencode-server-stats-rune.zip) and copy the extracted `opencode-server-stats` folder into Rune’s plugins directory:

| Platform | Rune plugins directory |
| --- | --- |
| macOS | `~/Library/Application Support/rune-opencode/plugins/` |
| Windows | `%APPDATA%\rune-opencode\plugins\` |
| Linux | `${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode/plugins/` |

If you already have this repo checked out on a Mac, you can copy the same folder from the repo root:

```sh
plugins="$HOME/Library/Application Support/rune-opencode/plugins"
mkdir -p "$plugins" && cp -R rune/opencode-server-stats "$plugins/"
```

Quit and reopen Rune, approve **Server Stats**, then run `/server-stats` in a session. Rune loads this folder directly; its dashboard isn’t included in the npm package.

### Update

- **Collector and Electron:** Run `opencode plugin update opencode-server-stats` wherever you installed the npm package.
- **Rune dashboard:** Replace its folder with the one from the new ZIP, then reopen Rune and approve the update. See [Rune’s plugin installation guide](https://github.com/anomalyco/opencode-rune/blob/dev/crates/opencode-plugin-spec/docs/writing-a-plugin.md#8-run-and-install-it).

## Use

Open a session and click the CPU/memory readings in its header. You can also run `/server-stats` or choose **Server Stats** from the side panel's **+** menu. Drag the tab below the conversation if you want more room.

The cog beside **Server Stats** opens settings. Hide the header readings, choose a refresh interval, turn live updates off, or change history retention. A **Refresh** button appears when live updates are off. Pausing the display does not stop history collection.

The dashboard shows resource usage for the selected server.

## More

- [Development and local setup](CONTRIBUTING.md)
- [What the numbers mean and how history works](docs/metrics.md)
- [MIT license](LICENSE)
