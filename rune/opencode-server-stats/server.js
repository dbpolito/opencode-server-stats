const id = "opencode-server-stats";

/** @param {ServerResponse} response */
function body(response) {
  if (!response.ok) {
    throw new Error(response.json?.message ?? response.error ?? `HTTP ${response.status}`);
  }
  return response.json;
}

/** @param {ServerService} server */
function client(server) {
  return {
    /** @param {ServerRequestOptions} target */
    async rpc(method, input, target) {
      const response = await server.RpcAsync(id, method, input, target);
      const result = body(response);
      if (!result || !Object.hasOwn(result, "output")) throw new Error("Invalid stats response");
      return result.output;
    },

    async activity(serverKey) {
      const options = { server: serverKey };
      const active = body(await server.RequestAsync(
        "GET", "/api/session/active", undefined, options,
      )).data;
      const sessions = await Promise.all(Object.keys(active).map(async (id) => {
        const path = `/api/session/${server.EncodeUri(id)}`;
        const metadata = await server.RequestAsync("GET", path, undefined, options);
        // A session may disappear between the active list and these reads.
        if (metadata.status === 404) return null;
        const session = body(metadata).data;
        const location = { ...options, directory: session.location.directory };
        const responses = await Promise.all([
          server.RequestAsync("GET", `${path}/permission`, undefined, location),
          server.RequestAsync("GET", `${path}/form`, undefined, location),
        ]);
        if (responses.some((response) => response.status === 404)) return null;
        const [permissions, forms] = responses.map((response) => body(response).data);
        return {
          directory: session.location.directory,
          project: session.projectID,
          waiting: permissions.length > 0 || forms.length > 0,
        };
      }));

      let running = 0;
      let waiting = 0;
      const projects = new Map();
      for (const session of sessions) {
        if (!session) continue;
        const key = session.project ?? session.directory;
        const project = projects.get(key) ?? { directory: session.directory, running: 0, waiting: 0 };
        if (session.directory.length < project.directory.length) project.directory = session.directory;
        if (session.waiting) {
          waiting++;
          project.waiting++;
        } else {
          running++;
          project.running++;
        }
        projects.set(key, project);
      }
      return {
        running,
        waiting,
        projects: Array.from(projects.values()).sort(
          (a, b) => b.running - a.running || b.waiting - a.waiting || a.directory.localeCompare(b.directory),
        ),
      };
    },
  };
}

module.exports = { client };
