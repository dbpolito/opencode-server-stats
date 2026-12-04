/** @type {UiLibrary} */
const ui = require("@opencode/ui");

const ranges = [5, 15, 60, 1440, 10080, 20160, 43200];
const muted = Object.freeze({ size: 12, color: "text-weak" });
const heading = Object.freeze({ size: 15, weight: "semibold" });
const panelPad = 16;
const cardPad = 14;
const gridGap = 12;
const card = Object.freeze({ w: "full", pad: cardPad, gap: 8, radius: 8, fill: "surface-1", border: "border-weak" });
const reading = Object.freeze({ size: 24, weight: "semibold", color: "text-strong", tabular: true });

function bytes(value) {
  return value >= 1024 ** 3
    ? `${(value / 1024 ** 3).toFixed(2)} GB`
    : `${(value / 1024 ** 2).toFixed(0)} MB`;
}

function percent(used, total, decimals = 1) {
  return total > 0 ? `${(used / total * 100).toFixed(decimals)}%` : "—";
}

function duration(minutes) {
  if (minutes >= 1440) return `${minutes / 1440}d`;
  return minutes === 60 ? "1h" : `${minutes}m`;
}

/** @param {UiSelectOption[]} options @param {string | undefined} value */
function selector(label, value, options, onChange, disabled = false) {
  return ui.select({
    label, value, options, disabled,
    onChange: (event) => {
      if (event.value !== undefined) return onChange(event.value);
    },
  });
}

function notice(message) {
  return ui.text(message, { size: 12, color: "status-warning", wrap: true });
}

const height = 66;

/** @param {{ time: number, value: number }[]} samples @param {Color} color */
function chart(samples, label, from, to, width, maximum, color, format, timeLabel) {
  const buckets = Math.max(2, Math.min(150, Math.floor(width / 3)));
  const bucketMs = (to - from) / buckets;
  // Long snapshots may already be compacted to 1,800 points by the server.
  const gapMs = 90_000 + 2 * (to - from) / 1800;
  const points = [];
  let bucket;
  for (const { time, value } of samples) {
    if (time < from || time > to) continue;
    const index = Math.floor((time - from) / bucketMs);
    // Keep a bounded number of points, retaining the highest reading in each bucket.
    // A gap starts a new line even when both sides land in the same bucket.
    const gap = bucket && time - bucket.last > gapMs;
    if (!bucket || index !== bucket.index || gap) {
      bucket = { index, time, last: time, value, gap };
      points.push(bucket);
    } else {
      bucket.last = time;
      if (value >= bucket.value) Object.assign(bucket, { time, value });
    }
  }
  if (points.length === 0) {
    return ui.box({ h: height + 20 }, [ui.text("Collecting samples…", muted)]);
  }

  const scale = maximum ?? Math.max(1, ...points.map((point) => point.value * 1.15));
  const plotWidth = Math.max(20, width - 48);
  const guides = [3, height / 2, height - 3].map((top) =>
    ui.box({ pin: { top, left: 0, right: 0 }, h: 1, fill: "border-weak" }),
  );
  const trace = [];
  let previous;
  for (const point of points) {
    const x = 3 + (point.time - from) / (to - from) * (plotWidth - 6);
    const y = height - 3 - Math.min(1, Math.max(0, point.value / scale)) * (height - 6);
    if (previous && !point.gap) {
      const dx = x - previous.x;
      const dy = y - previous.y;
      const length = Math.hypot(dx, dy);
      trace.push(ui.box({
        w: length + 1.5, h: 1.5, radius: 0.75, fill: color,
        pin: { left: (x + previous.x - length - 1.5) / 2, top: (y + previous.y - 1.5) / 2 },
        rotate: Math.atan2(dy, dx) * 180 / Math.PI,
      }));
    }
    if (!previous || point.gap || point === points[points.length - 1]) {
      trace.push(ui.box({ w: 4, h: 4, radius: 2, fill: color, pin: { left: x - 2, top: y - 2 } }));
    }
    previous = { x, y };
  }
  const axis = Object.freeze({ size: 10, color: "text-weak", tabular: true });
  return ui.col({ gap: 5, dir: "ltr" }, [
    ui.row({ w: "full", gap: 8, align: "center", role: "img", label }, [
      ui.box({ grow: 1, w: 0, h: height, clip: true }, [...guides, ...trace]),
      ui.col({ w: 40, h: height, justify: "between" }, [
        ui.text(format(scale), axis),
        ui.text(format(0), axis),
      ]),
    ]),
    ui.row({ w: "full", pr: 48, justify: "between" }, [
      ui.text(timeLabel(from), axis),
      ui.text(timeLabel(to), axis),
    ]),
  ]);
}

/** @param {import("../../src/rpc").Snapshot} info @param {I18nService} i18n */
function metrics(info, minutes, now, width, i18n) {
  const latest = info.latest;
  const from = now - minutes * 60_000;
  const samples = info.samples.filter((sample) => sample.time >= from);
  const timeLabel = (time) => i18n.Date(time, minutes >= 1440 ? "monthDayTime" : "time");
  const cpuScale = (value) => `${Number((value / 100).toFixed(2))}c`;
  const percentScale = (value) => `${Math.round(value)}%`;
  /** @type {{ title: string, icon: string, color: Color, value: string | null, detail: string, field: (sample: import("../../src/rpc").Sample) => number, max?: number, format: (value: number) => string }[]} */
  const cards = [
    { title: "OpenCode CPU", icon: "stats-cpu", color: "accent", value: latest && `${(latest.cpu / 100).toFixed(2)} cores`,
      detail: "Server process", field: (sample) => sample.cpu, format: cpuScale },
    { title: "OpenCode Memory", icon: "stats-memory", color: "status-success", value: latest && bytes(latest.rss),
      detail: "Resident memory", field: (sample) => sample.rss, format: (value) => value ? bytes(value) : "0" },
    { title: "Server CPU", icon: "stats-cpu", color: "accent", value: latest && `${latest.machineCpu.toFixed(1)}%`,
      detail: latest ? `${(latest.machineCpu / 100 * info.cores).toFixed(2)} / ${info.cores} cores` : "All logical cores",
      field: (sample) => sample.machineCpu, max: 100, format: percentScale },
    { title: "Server Memory", icon: "stats-memory", color: "status-success",
      value: latest && percent(latest.machineUsed, latest.machineTotal),
      detail: latest ? `${bytes(latest.machineUsed)} / ${bytes(latest.machineTotal)}` : "Physical memory",
      field: (sample) => sample.machineTotal > 0 ? 100 * sample.machineUsed / sample.machineTotal : 0,
      max: 100, format: percentScale },
  ];
  return cards.map(({ title, icon, color, value, detail, field, max, format }) => ui.col(card, [
    ui.row({ gap: 6, align: "center" }, [ui.icon(icon, { size: 14, color }), ui.text(title, muted)]),
    ui.col({ gap: 1 }, [ui.text(value ?? "—", reading), ui.text(detail, muted)]),
    chart(samples.map((sample) => ({ time: sample.time, value: field(sample) })),
      `${title} over time`, from, now, width, max, color, format, timeLabel),
  ]));
}

function resources(disk) {
  const diskUsed = disk?.total > 0 ? Math.min(100, Math.max(0, disk.used / disk.total * 100)) : 0;
  /** @type {Color} */
  const diskColor = diskUsed >= 95 ? "status-danger" : diskUsed >= 85 ? "status-warning" : "status-success";
  return ui.col(card, [
    ui.text("Disk space", heading),
    disk
      ? ui.col({ gap: 8 }, [
        ui.row({ w: "full", gap: 8, wrap: true, align: "center", justify: "between" }, [
          ui.text(`${bytes(disk.available)} available`, reading),
          ui.text(`${bytes(disk.used)} of ${bytes(disk.total)} used · ${percent(disk.used, disk.total)}`, muted),
        ]),
        ui.row({ w: "full", h: 6, radius: 3, clip: true, fill: "surface-3", label: "Disk space used" }, [
          ui.box({ w: /** @type {UiSize} */ (`${diskUsed}%`), h: 6, fill: diskColor, radius: 3 }),
        ]),
        ui.text(disk.path, { size: 12, color: "text-weak", wrap: true }),
      ])
      : ui.text("Disk measurement unavailable.", muted),
  ]);
}

function activity(result) {
  if (!result) return notice("Session activity unavailable.");
  return ui.col(card, [
    ui.row({ gap: 28, wrap: true }, [
      ui.col({ gap: 2 }, [ui.text("Executing now", muted), ui.text(result.running, reading)]),
      ui.col({ gap: 2 }, [ui.text("Waiting for input", muted), ui.text(result.waiting, reading)]),
    ]),
    ui.divider(),
    ui.row({ w: "full", justify: "between", align: "center" }, [
      ui.text("Projects", heading),
      ui.text(`${result.projects.length} active`, muted),
    ]),
    ...(result.projects.length
      ? result.projects.map((project) => ui.col({ gap: 2 }, [
        ui.text(project.directory.split(/[\\/]/).filter(Boolean).pop() ?? project.directory, { weight: "semibold" }),
        ui.text(project.directory, { size: 12, color: "text-weak", wrap: true }),
        ui.text(`${project.running} running · ${project.waiting} waiting`, muted),
      ]))
      : [ui.text("No active sessions on this server.", muted)]),
  ]);
}

function dashboard({ state, target, minutes, servers, prefs, width, i18n, selectServer, selectRange, refresh, settings }) {
  const snapshot = state?.data?.snapshot;
  const days = snapshot?.retentionDays;
  const live = prefs.live;
  const stale = live && snapshot?.latest && state.now - snapshot.latest.time > Math.max(10_000, prefs.interval * 2000);
  const disconnected = state?.error || stale;
  const status = disconnected ? "Disconnected" : !live ? "Paused" : snapshot ? `Live · ${prefs.interval}s` : "Connecting…";
  const columns = width >= 660 ? 2 : 1;
  const plotWidth = (width - 2 * panelPad - (columns - 1) * gridGap) / columns - 2 * cardPad;
  const choices = ranges.filter((range) => range === minutes || range <= (days ?? 7) * 1440);
  const serverControl = selector("Stats server", target.server, servers, selectServer);
  const rangeControl = width >= 760
    ? ui.row({ gap: 2, pad: 2, radius: 6, border: "border-weak" }, choices.map((range) => ui.button({
      text: duration(range), size: "small", variant: range === minutes ? "neutral" : "ghost-muted",
      pressed: range === minutes, onPress: () => selectRange(String(range)),
    })))
    : selector("Graph time range", String(minutes),
      choices.map((range) => ({ value: String(range), label: duration(range) })), selectRange);
  const { memory } = snapshot ?? {};
  return ui.col({ w: "full", h: "full", scrollY: true, pad: panelPad, gap: gridGap }, [
    ui.row({ w: "full", gap: 8, wrap: true, align: "center", justify: "between" }, [
      ui.row({ gap: 6, wrap: true, align: "center" }, [
        ui.text("Server Stats", { size: 17, weight: "semibold" }),
        ui.iconButton({ icon: "settings-gear", size: "small", label: "Server Stats settings", onPress: settings }),
        serverControl,
      ]),
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        rangeControl,
        ui.row({ gap: 5, px: 7, h: 24, align: "center", radius: 5, fill: "surface-1" }, [
          ui.box({ w: 6, h: 6, radius: 3, fill: disconnected ? "status-danger" : live && snapshot ? "status-success" : "icon-weak" }),
          ui.text(status, muted),
        ]),
        ...(!live || state?.error ? [ui.button({
          text: state?.pending ? "Refreshing…" : state?.error ? "Retry" : "Refresh",
          size: "small", disabled: !!state?.pending, onPress: refresh,
        })] : []),
      ]),
    ]),
    ...(state?.error ? [notice(`Unable to load stats. Check that opencode-server-stats is installed on this server. ${state.error}`)] : []),
    ...(snapshot ? [
      ui.text(`${snapshot.platform} · v${snapshot.version} · ${snapshot.cores} cores · uptime ${Math.floor(snapshot.uptime / 3600)}h ${Math.floor(snapshot.uptime % 3600 / 60)}m`, muted),
      ...(snapshot.historyError ? [notice(`Saved history is unavailable. ${snapshot.historyError}`)] : []),
      ui.row({ w: "full", cols: columns, wrap: true, gap: gridGap }, metrics(snapshot, minutes, state.now, plotWidth, i18n)),
      memory
        ? ui.row({ px: 2, gap: 12, wrap: true }, [
          ui.text(`Cached  ${bytes(memory.cached)}`, muted),
          ui.text(`Swap  ${bytes(memory.swapUsed)} / ${bytes(memory.swapTotal)}`, muted),
        ])
        : ui.text("Cache and swap measurements unavailable.", muted),
      resources(snapshot.disk),
      activity(state.data.activity),
      ui.text("OpenCode metrics exclude Desktop and subprocesses. Recent history uses 2-second samples; older history uses saved minute averages.", { size: 12, color: "text-weak", wrap: true }),
    ] : state?.error ? [] : [ui.text("Waiting for the server’s first snapshot…", muted)]),
  ]);
}

module.exports = { dashboard, selector, percent, notice };
