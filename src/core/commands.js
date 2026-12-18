import { REST, Routes } from 'discord.js';
import { config } from '../config.js';
import { log } from './logger.js';
import systems from '../systems/index.js';

export function collectCommands() {
  const map = new Map();
  for (const system of systems) {
    for (const cmd of system.commands ?? []) {
      const name = cmd.data.name;
      if (map.has(name)) log.warn(`duplicate command name "${name}" in ${system.name} - keeping the first`);
      else map.set(name, { ...cmd, system: system.name });
    }
  }
  return map;
}

export async function deployCommands(client) {
  const commands = [...collectCommands().values()].map((c) => c.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  const body = commands;
  if (config.guildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body });
    log.info(`registered ${body.length} guild commands in ${config.guildId}`);
  } else {
    const guildIds = [...client.guilds.cache.keys()];
    for (const gid of guildIds) {
      await rest.put(Routes.applicationGuildCommands(config.clientId, gid), { body });
    }
    log.info(`registered ${body.length} commands in ${guildIds.length} guild(s)`);
  }
  return body.length;
}

if (process.argv[1] && process.argv[1].endsWith('commands.js')) {
  // node src/core/commands.js --deploy  (manual deploy without booting the bot)
  const commands = [...collectCommands().values()].map((c) => c.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  const route = config.guildId
    ? Routes.applicationGuildCommands(config.clientId, config.guildId)
    : Routes.applicationCommands(config.clientId);
  rest
    .put(route, { body: commands })
    .then((r) => {
      log.info(`deployed ${r.length} commands`);
      process.exit(0);
    })
    .catch((err) => {
      log.error('deploy failed', err.message);
      process.exit(1);
    });
}
