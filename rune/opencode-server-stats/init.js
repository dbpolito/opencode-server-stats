/** @type {PluginLibrary} */
const plugin = require("@opencode/plugin");
/** @type {UiLibrary} */
const ui = require("@opencode/ui");
const { client } = require("./server");
const { dashboard, selector, percent, notice } = require("./dashboard");

const title = "Server Stats";
const icon = "window-analytics";
const intervals = [2, 5, 10, 30, 60];
const retention = [1, 7, 14, 30];
const entries = [
  { id: "header", title: "Show header stats" },
  { id: "live", title: "Live updates" },
  { id: "interval", title: "Refresh interval" },
  { id: "history-server", title: "History server" },
  { id: "retention", title: "History retention" },
];

function targetKey(target) {
  return JSON.stringify([target.server, target.directory]);
}

module.exports = plugin.defineWindow((ctx) => {
  const { App, I18n, Layout, Server, Servers, Sessions, Store, System } = ctx.services;
  const api = client(Server);
  const display = Store.Value("display", { showHeader: true, live: true, interval: 2 });
  const headerChanged = ctx.CreateSignal();
  const changed = ctx.CreateSignal();
  let visible = true;
  let disposed = false;
  let selectedServer;
  let historyServer;
  let minutes = 5;
  let header;
  let panel;
  let history;
  let timer;

  /** @param {Session | null | undefined} session @param {string} [selected] */
  function target(session, selected) {
    const server = selected ?? session?.serverId ?? Servers.Current() ?? "local";
    const directory = server === session?.serverId ? session.directory : undefined;
    return { server, directory };
  }

  function serverOptions(current) {
    const options = Servers.List().map((server) => ({ value: server.key, label: server.name }));
    if (!options.some((option) => option.value === current)) {
      options.push({ value: current, label: current === "local" ? "Local" : current });
    }
    return options;
  }

  function state(key) {
    return { key, now: 0, pending: false, error: "", data: null };
  }

  async function load(current, fetch, signal = changed) {
    if (current.pending || disposed) return;
    current.pending = true;
    signal.Fire();
    try {
      current.data = await fetch();
      current.error = "";
    } catch (error) {
      current.error = error instanceof Error ? error.message : String(error);
    } finally {
      current.now = System.Now();
      current.pending = false;
      if (!disposed && (current === header || current === panel || current === history)) signal.Fire();
    }
  }

  function panelState(session) {
    const connected = Servers.List();
    const server = connected.some((item) => item.key === selectedServer) ? selectedServer : undefined;
    const location = target(session, server);
    return {
      location,
      key: JSON.stringify([session.id, session.serverId, location.server, location.directory, minutes]),
    };
  }

  function refresh(force = false) {
    const session = Sessions.Routed();
    if (!visible || !session || disposed) return;
    const prefs = display.Get();
    const now = System.Now();
    const due = (current) => !current.now || (prefs.live && now - current.now >= prefs.interval * 1000);

    if (prefs.showHeader) {
      const location = target(session);
      const key = targetKey(location);
      if (header?.key !== key) header = state(key);
      if (due(header)) load(header, () => api.rpc("resources", {}, location), headerChanged);
    }
    if (Layout.PanelState("dashboard", session.id) !== "visible") return;
    const { location, key } = panelState(session);
    if (panel?.key !== key) panel = state(key);
    if (force || due(panel)) {
      const range = minutes;
      load(panel, async () => {
        const [snapshot, activity] = await Promise.all([
          api.rpc("snapshot", { minutes: range }, location),
          api.activity(location.server).catch(() => null),
        ]);
        return { snapshot, activity };
      });
    }
  }

  function tick() {
    refresh();
    timer = task.delay(1, tick);
  }

  function open() {
    const session = Sessions.Routed();
    if (!session) return;
    Layout.OpenPanel("dashboard", { sessionId: session.id });
    task.defer(refresh);
  }

  ctx.AddCommand({
    id: "open", title: "Server Stats: Open dashboard", section: "session",
    slash: { name: "server-stats" },
    enabled: () => !!Sessions.Routed(),
    run: open,
  });

  ctx.AddSlot({
    id: "header", at: "session.header",
    render: (view, props) => {
      const session = Sessions.Routed();
      if (!props.active || props.sessionId !== session?.id || !display.Get().showHeader) return null;
      const key = targetKey(target(session));
      const current = header?.key === key ? header : null;
      return view.Memo("header", `${key}:${props.compact}:${headerChanged.Version()}`, () => {
        const sample = current?.data;
        const cpu = sample && !current.error ? `${sample.machineCpu.toFixed(0)}%` : "—";
        const memory = sample && !current.error ? percent(sample.machineUsed, sample.machineTotal, 0) : "—";
        const label = current?.error ? "Server Stats unavailable" : `Server CPU ${cpu} · Memory ${memory}`;
        return ui.row({
          h: 26, px: 6, gap: 6, align: "center", radius: 5,
          role: "button", focusable: true, hover: "surface-hover", press: "surface-press",
          label: `Open Server Stats dashboard · ${label}`, help: label,
          onPress: open,
        }, props.compact ? [ui.icon("stats-cpu", { size: 14, color: "icon-weak" })] : [
          ui.icon("stats-cpu", { size: 14, color: "icon-weak" }),
          ui.text(cpu, { size: 12, color: "text-base", tabular: true }),
          ui.box({ w: 1, h: 10, fill: "border-weak" }),
          ui.icon("stats-memory", { size: 14, color: "icon-weak" }),
          ui.text(memory, { size: 12, color: "text-base", tabular: true }),
        ]);
      });
    },
  });

  ctx.AddPanel({
    id: "dashboard", title, icon, description: "CPU, memory, disk and active projects",
    wide: true, fallback: true,
    onFocus: () => task.defer(refresh),
    render: (view, props) => {
      const session = Sessions.Routed();
      if (!session || session.id !== props.sessionId) return null;
      const { location, key } = panelState(session);
      const options = serverOptions(location.server);
      const prefs = display.Get();
      const version = JSON.stringify([key, props.width, options, display.Version(), changed.Version()]);
      return view.Memo("dashboard", version, () => dashboard({
        state: panel?.key === key ? panel : null,
        target: location,
        minutes,
        servers: options,
        prefs,
        width: props.width,
        i18n: I18n,
        selectServer: (value) => {
          selectedServer = value;
          minutes = 5;
          refresh();
        },
        selectRange: (value) => {
          minutes = Number(value);
          refresh();
        },
        refresh: () => refresh(true),
        settings: () => Layout.OpenSettings("stats"),
      }));
    },
  });

  function readHistory(location) {
    const key = targetKey(location);
    if (history?.key !== key) {
      history = state(key);
      load(history, () => api.rpc("historySettings", {}, location));
    }
  }

  ctx.AddSettingsPage({
    id: "stats", title, icon, entries,
    description: "Display preferences apply to every window. Pausing live updates does not stop server history collection.",
    render: (view) => {
      const location = target(Sessions.Routed(), historyServer);
      const key = targetKey(location);
      const options = serverOptions(location.server);
      const current = history?.key === key ? history : null;
      const days = current?.data?.retentionDays;
      const prefs = display.Get();
      const version = JSON.stringify([key, options, display.Version(), changed.Version()]);
      return view.Memo("settings", version, () => {
        if (!current) task.defer(() => readHistory(location));
        return ui.col({ w: "full", gap: 12 }, [
          ui.settingsList({}, [
            ui.settingsRow(entries[0], ui.switch({
              checked: prefs.showHeader, label: entries[0].title,
              onChange: (event) => display.Set({ ...display.Get(), showHeader: !!event.checked }),
            })),
            ui.settingsRow(entries[1], ui.switch({
              checked: prefs.live, label: entries[1].title,
              onChange: (event) => display.Set({ ...display.Get(), live: !!event.checked }),
            })),
            ui.settingsRow(entries[2], selector("Refresh interval", String(prefs.interval),
              intervals.map((secs) => ({ value: String(secs), label: `${secs} seconds` })),
              (value) => display.Set({ ...display.Get(), interval: Number(value) }))),
            ui.settingsRow(entries[3], selector("History server", location.server, options, (value) => {
              historyServer = value;
              readHistory(target(Sessions.Routed(), value));
            }, !!current?.pending)),
            ui.settingsRow({
              ...entries[4],
              description: "Shortening retention permanently deletes expired samples on the selected server.",
            }, selector("History retention", days === undefined ? undefined : String(days),
              [...new Set([...retention, days].filter((day) => day !== undefined))].sort((a, b) => a - b)
                .map((day) => ({ value: String(day), label: `${day} ${day === 1 ? "day" : "days"}` })),
              async (value) => {
                await load(current, () => api.rpc("configureHistory", { retentionDays: Number(value) }, location));
                if (!current.error) refresh(true);
              }, days === undefined || current.pending)),
          ]),
          ...(current?.error ? [
            notice(`Unable to configure history. ${current.error}`),
            ui.button({ text: "Retry", size: "small", disabled: current.pending,
              onPress: () => load(current, () => api.rpc("historySettings", {}, location)) }),
          ] : []),
        ]);
      });
    },
  });

  Sessions.RoutedChanged.Connect(() => {
    selectedServer = undefined;
    minutes = 5;
    changed.Fire();
    task.defer(refresh);
  });
  Servers.Changed.Connect(() => task.defer(refresh));
  display.Changed.Connect(() => task.defer(refresh));
  Server.Connected.Connect((connected) => {
    if (connected && display.Get().live) refresh(true);
  });
  App.VisibilityChanged.Connect((shown) => {
    visible = shown;
    if (shown) refresh();
  });
  ctx.Disposing.Connect(() => {
    disposed = true;
    task.cancel(timer);
  });
  timer = task.delay(0, tick);
});
