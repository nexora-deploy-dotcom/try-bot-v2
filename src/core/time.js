const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

/** "10m", "2h", "3d", "1w2d" -> milliseconds. Returns null when unparseable. */
export function parseDuration(input) {
  if (!input) return null;
  const str = String(input).trim().toLowerCase();
  if (/^\d+$/.test(str)) return Number(str) * 1000;
  const re = /(\d+)\s*(s|m|h|d|w)/g;
  let total = 0;
  let matched = false;
  let m;
  while ((m = re.exec(str))) {
    matched = true;
    total += Number(m[1]) * UNITS[m[2]];
  }
  return matched ? total : null;
}

export function formatDuration(ms) {
  if (!ms || ms < 1000) return '0s';
  const parts = [];
  let left = Math.floor(ms / 1000);
  const units = [
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
    ['s', 1],
  ];
  for (const [label, secs] of units) {
    const v = Math.floor(left / secs);
    if (v) {
      parts.push(`${v}${label}`);
      left -= v * secs;
    }
  }
  return parts.join(' ') || '0s';
}

export function secondsUntil(date) {
  return Math.max(0, Math.floor((new Date(date).getTime() - Date.now()) / 1000));
}
