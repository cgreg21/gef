/**
 * Network throughput read from /proc: the bytes received and sent by the active interfaces, and a rate
 * formatter for menus. Only the GLib file reader is needed, so it runs in GNOME Shell and in tests alike.
 */

/** The part of GLib used to read files; `file_get_contents` returns `[ok, bytes]` as in GJS. */
export interface TrafficFileReader {
  file_get_contents(path: string): [boolean, Uint8Array] | [boolean, Uint8Array, unknown];
}

export interface TrafficCounters {
  /** Total bytes received and sent since boot, over the active interfaces. */
  readonly rx: number;
  readonly tx: number;
  /** The active interfaces, sorted and comma-separated: a change means the route moved. */
  readonly interfaces: string;
}

function readProcFile(GLib: TrafficFileReader, path: string): string | null {
  try {
    const [ok, contents] = GLib.file_get_contents(path);
    return ok ? new TextDecoder().decode(contents) : null;
  } catch {
    return null;
  }
}

/** The interfaces that carry the default route (the best metric of IPv4 and IPv6), or else the physical ones that are up. */
export function activeTrafficInterfaces(GLib: TrafficFileReader): Set<string> {
  const interfaces = new Set<string>();
  const ipv4 = readProcFile(GLib, '/proc/net/route');
  if (ipv4) {
    const routes = ipv4.split('\n').slice(1).map((line) => line.trim().split(/\s+/));
    const defaults = routes.filter((fields) => fields.length >= 8 && fields[1] === '00000000' && (parseInt(fields[3] ?? '0', 16) & 1));
    if (defaults.length) {
      const bestMetric = Math.min(...defaults.map((fields) => Number(fields[6]) || 0));
      for (const fields of defaults) {
        if ((Number(fields[6]) || 0) === bestMetric && fields[0]) interfaces.add(fields[0]);
      }
    }
  }

  const ipv6 = readProcFile(GLib, '/proc/net/ipv6_route');
  if (ipv6) {
    const routes = ipv6.split('\n').map((line) => line.trim().split(/\s+/));
    const defaults = routes.filter((fields) => fields.length >= 10 && fields[0] === '00000000000000000000000000000000' && fields[1] === '00');
    if (defaults.length) {
      const bestMetric = Math.min(...defaults.map((fields) => parseInt(fields[5] ?? '0', 16) || 0));
      for (const fields of defaults) {
        if ((parseInt(fields[5] ?? '0', 16) || 0) === bestMetric && fields[9]) interfaces.add(fields[9]);
      }
    }
  }

  if (interfaces.size)
    return interfaces;

  // Without a default route, only consider physical interfaces whose carrier is up: dormant and virtual
  // interfaces are left out.
  const devices = readProcFile(GLib, '/proc/net/dev');
  if (!devices)
    return interfaces;
  for (const line of devices.split('\n').slice(2)) {
    const separator = line.indexOf(':');
    if (separator < 0)
      continue;
    const iface = line.slice(0, separator).trim();
    if (!iface || /^(lo|veth|docker|br-|virbr|tun|tap|wg|vnet)/.test(iface))
      continue;
    const state = readProcFile(GLib, `/sys/class/net/${iface}/operstate`);
    if (state?.trim() === 'up')
      interfaces.add(iface);
  }
  return interfaces;
}

/**
 * The counters of the active interfaces, or null when there is none or /proc cannot be read.
 * `report` receives an error that happened while reading (the default writes it to the console).
 */
export function readTrafficCounters(GLib: TrafficFileReader, report: (error: unknown) => void = (error) => console.error(error)): TrafficCounters | null {
  try {
    const activeInterfaces = activeTrafficInterfaces(GLib);
    if (!activeInterfaces.size)
      return null;
    const source = readProcFile(GLib, '/proc/net/dev');
    if (!source)
      return null;
    let rx = 0;
    let tx = 0;
    for (const line of source.split('\n').slice(2)) {
      const separator = line.indexOf(':');
      if (separator < 0)
        continue;
      const iface = line.slice(0, separator).trim();
      if (!activeInterfaces.has(iface))
        continue;
      const values = line.slice(separator + 1).trim().split(/\s+/).map(Number);
      rx += values[0] || 0;
      tx += values[8] || 0;
    }
    return {rx, tx, interfaces: [...activeInterfaces].sort().join(',')};
  } catch (error) {
    report(error);
    return null;
  }
}

/** A rate for a menu: `512 B/s`, `12.3 KB/s`, `4.5 MB/s`. */
export function formatRate(bytes: number): string {
  if (bytes < 1024)
    return `${Math.round(bytes)} B/s`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB/s`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB/s`;
}
