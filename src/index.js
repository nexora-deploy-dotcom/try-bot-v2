import {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  ActivityType,
} from 'discord.js';
import { config, assertConfig } from './config.js';
import { log } from './core/logger.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { ensureGuild, getSettings } from './db/guild-config.js';
import { collectCommands, deployCommands } from './core/commands.js';
import { startJobs } from './core/scheduler.js';
import { startWeb } from './web/server.js';
import systems, { registerSystemJobs } from './systems/index.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

try {
  assertConfig();
} catch (err) {
  log.warn(`config incomplete: ${err.message}`);
  log.warn('starting in dashboard-only mode until the missing values are set');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember, Partials.User],
  allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
});

const commands = collectCommands();
const readySystems = systems.filter((s) => typeof s.onReady === 'function');

/* ---------------------------------------------------------------- commands */
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) {
      const cmd = commands.get(interaction.commandName);
      if (!cmd) return;
      await cmd.run(interaction, { client, config });
      return;
    }
    if (interaction.isAutocomplete()) {
      const cmd = commands.get(interaction.commandName);
      if (cmd?.autocomplete) await cmd.autocomplete(interaction);
      return;
    }
    if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
      const [prefix] = interaction.customId.split(':');
      const system = systems.find((s) => s.name === prefix || (s.aliases ?? []).includes(prefix));
      if (!system) {
        // Never fail silently: an unmatched prefix means the component is dead
        // and Discord shows "The application didn't respond in time".
        log.warn(`no system handles customId prefix "${prefix}" (${interaction.customId})`);
        return;
      }
      const handler = interaction.isButton()
        ? system.onButton
        : interaction.isAnySelectMenu()
          ? system.onSelect
          : system.onModal;
      if (handler) await handler(interaction, { client, config, getSettings });
    }
  } catch (err) {
    log.error(`interaction failed (${interaction.commandName || interaction.customId})`, err);
    const body = { content: 'حصل خطأ غير متوقع، جرّب تاني أو كلّم الإدارة.', ephemeral: true };
    try {
      if (interaction.deferred || interaction.replied) await interaction.followUp(body);
      else await interaction.reply(body);
    } catch {
      /* interaction already gone */
    }
  }
});

/* ---------------------------------------------------------------- messages */
client.on(Events.MessageCreate, async (message) => {
  if (!message.inGuild() || message.author.bot) return;
  for (const system of systems) {
    if (!system.onMessage) continue;
    try {
      await system.onMessage(message, { client, config });
    } catch (err) {
      log.error(`onMessage ${system.name} failed`, err.message);
    }
  }
});

client.on(Events.MessageDelete, async (message) => dispatch('onMessageDelete', message));
client.on(Events.MessageUpdate, async (oldMsg, newMsg) => dispatch('onMessageUpdate', oldMsg, newMsg));

client.on(Events.MessageReactionAdd, async (reaction, user) => dispatch('onReactionAdd', reaction, user));
client.on(Events.MessageReactionRemove, async (reaction, user) => dispatch('onReactionRemove', reaction, user));

/* ---------------------------------------------------------------- channels */
client.on(Events.ChannelCreate, async (channel) => dispatch('onChannelChange', null, channel));
client.on(Events.ChannelDelete, async (channel) => dispatch('onChannelChange', channel, null));
client.on(Events.ChannelUpdate, async (oldChannel, newChannel) => dispatch('onChannelChange', oldChannel, newChannel));

client.on(Events.GuildRoleCreate, async (role) => dispatch('onRoleChange', null, role));
client.on(Events.GuildRoleDelete, async (role) => dispatch('onRoleChange', role, null));
client.on(Events.GuildRoleUpdate, async (oldRole, newRole) => dispatch('onRoleChange', oldRole, newRole));

client.on(Events.VoiceStateUpdate, async (oldState, newState) => dispatch('onVoiceState', oldState, newState));

client.on(Events.GuildBanAdd, async (ban) => dispatch('onBan', ban.guild, ban.user, 'add'));
client.on(Events.GuildBanRemove, async (ban) => dispatch('onBan', ban.guild, ban.user, 'remove'));

/* ----------------------------------------------------------------- members */
client.on(Events.GuildMemberAdd, async (member) => {
  await ensureGuild(member.guild);
  await dispatch('onMemberAdd', member);
});
client.on(Events.GuildMemberRemove, async (member) => dispatch('onMemberRemove', member));
client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => dispatch('onMemberUpdate', oldMember, newMember));
client.on(Events.PresenceUpdate, async (oldP, newP) => dispatch('onPresenceUpdate', oldP, newP));
client.on(Events.GuildMemberUpdate, async (oldM, newM) => dispatch('onPresenceUpdate', null, newM));
client.on(Events.GuildCreate, async (guild) => {
  await ensureGuild(guild);
  log.info(`joined guild ${guild.name} (${guild.id})`);
  await dispatch('onGuildCreate', guild);
});

async function dispatch(hook, ...args) {
  for (const system of systems) {
    if (!system[hook]) continue;
    try {
      await system[hook](...args, { client, config });
    } catch (err) {
      log.error(`${hook} in ${system.name} failed`, err.message);
    }
  }
}

/* ------------------------------------------------------------------- avatar */
// The bot sets its own avatar from the file in the repo. Discord allows a few
// avatar changes per hour, so it only uploads when the live hash differs from
// the hash recorded here (filled in after the first upload).
const BOT_AVATAR_FILE = fileURLToPath(new URL('../assets/art/bot-avatar-faryal.jpg', import.meta.url));
const BOT_AVATAR_HASH = process.env.BOT_AVATAR_HASH || '';

async function syncAvatar() {
  try {
    if (BOT_AVATAR_HASH && client.user.avatar === BOT_AVATAR_HASH) return;
    const buf = await readFile(BOT_AVATAR_FILE);
    await client.user.setAvatar(buf);
    log.info(`bot avatar set - hash ${client.user.avatar}`);
  } catch (err) {
    log.warn(`bot avatar not changed: ${err.message}`);
  }
}

/* ------------------------------------------------------------------ startup */
client.once(Events.ClientReady, async () => {
  log.info(`logged in as ${client.user.tag} - ${client.guilds.cache.size} guild(s)`);
  client.user.setPresence({
    activities: [{ name: 'TRY Community | /help', type: ActivityType.Watching }],
    status: 'online',
  });
  await syncAvatar();
  for (const guild of client.guilds.cache.values()) await ensureGuild(guild);
  try {
    await deployCommands(client);
  } catch (err) {
    log.error('command deploy failed', err.message);
  }
  for (const system of readySystems) {
    try {
      await system.onReady({ client, config });
    } catch (err) {
      log.error(`onReady ${system.name} failed`, err.message);
    }
  }
  registerSystemJobs(client);
  startJobs();
  const build = (process.env.RENDER_GIT_COMMIT || 'dev').slice(0, 7);
  log.info(`READY - ${commands.size} commands, ${systems.length} systems - build ${build}`);
});

/* -------------------------------------------------------------------- boot */
async function main() {
  const tables = await migrate();
  log.info(`database ready (${tables} tables)`);
  startWeb({ client });
  if (!config.discordToken || !config.clientId) {
    log.warn('bot credentials missing - the dashboard is up, the bot is not connected yet');
    return;
  }
  await client.login(config.discordToken);
}

main().catch((err) => {
  log.error('fatal boot error', err);
  process.exit(1);
});

async function shutdown(signal) {
  log.warn(`${signal} received, shutting down`);
  try {
    client.destroy();
    await pool.end();
  } finally {
    process.exit(0);
  }
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => log.error('unhandled rejection', err));
