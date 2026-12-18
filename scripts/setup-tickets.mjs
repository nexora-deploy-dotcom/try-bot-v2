/**
 * One-off: create the ticket category + transcript log channel, wire the ticket
 * settings, and post the panel to the staff log channel for review (not live).
 */
import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits } from 'discord.js';
import { readFile } from 'node:fs/promises';
import { buildTicketPanel } from './ticket-panel.mjs';

const GUILD = '1583506996626325566';
const ADMIN_CAT = '1583509952172130404'; // 「👥」・Staff・الإدارة
const TICKET_CAT_NAME = '「🎫」・Tickets・التذاكر';
const LOG_NAME = '〢・🗂️・سجل-التذاكر';
const STAFF_ROLE_NAME = 'Staff';

const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(token);
const guild = await client.guilds.fetch(GUILD);
await guild.channels.fetch();
await guild.roles.fetch();

const staff = guild.roles.cache.find((r) => r.name === STAFF_ROLE_NAME);
if (!staff) throw new Error('Staff role not found');
console.log('staff role:', staff.id);

let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name.includes('Tickets'));
if (!category) {
  category = await guild.channels.create({
    name: TICKET_CAT_NAME,
    type: ChannelType.GuildCategory,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: staff.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
    ],
  });
}
console.log('ticket category:', category.id, category.name);

let logChannel = guild.channels.cache.find((c) => c.name?.includes('سجل-التذاكر'));
if (!logChannel) {
  logChannel = await guild.channels.create({
    name: LOG_NAME,
    type: ChannelType.GuildText,
    parent: ADMIN_CAT,
    topic: 'نسخ محادثات التذاكر وسجلها',
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: staff.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
    ],
  });
}
console.log('log channel:', logChannel.id, logChannel.name);

const { pool } = await import('../src/db/pool.js');
await pool.query(
  `INSERT INTO guild_config (guild_id, key, value) VALUES ($1,'tickets',$2)
   ON CONFLICT (guild_id, key) DO UPDATE SET value = guild_config.value || $2::jsonb`,
  [GUILD, JSON.stringify({ enabled: true, categoryId: category.id, staffRoleId: staff.id, logChannelId: logChannel.id })],
);
console.log('tickets config saved');

const panel = await buildTicketPanel(guild);
const preview = await logChannel.send(panel);
console.log('preview:', preview.url);
await pool.end();
await client.destroy();
