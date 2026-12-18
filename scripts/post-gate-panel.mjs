/** One-off: (re)build the Gate panel through discord.js so the images attach. */
import { Client, GatewayIntentBits } from 'discord.js';
import { readFile } from 'node:fs/promises';
import { buildGatePanel } from '../src/core/gate-panel.js';

const GUILD = '1583506996626325566';
const RULES = '1583510375285129347';
const EXISTING = process.argv[2] || null; // message id to edit instead of posting

const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(token);
const guild = await client.guilds.fetch(GUILD);
await guild.channels.fetch();
const channel = await guild.channels.fetch(RULES);
const panel = await buildGatePanel(guild);

let message;
if (EXISTING) {
  message = await channel.messages.fetch(EXISTING);
  await message.edit(panel);
} else {
  message = await channel.send(panel);
}
console.log('attachments:', message.attachments.size, 'components:', message.components.length);
console.log('url:', message.url);
await client.destroy();
