const ts = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function emit(level, args) {
  const line = `[${ts()}] ${level.toUpperCase()} ${args
    .map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.message}\n${a.stack}` : JSON.stringify(a)))
    .join(' ')}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const log = {
  info: (...a) => emit('info', a),
  warn: (...a) => emit('warn', a),
  error: (...a) => emit('error', a),
  debug: (...a) => {
    if (process.env.DEBUG) emit('debug', a);
  },
};
