/** Post the ticket panel in a channel (defaults to #فتح-تذكرة). */
import { Client, GatewayIntentBits } from 'discord.js';
import { readFile } from 'node:fs/promises';
import { buildTicketPanel } from './ticket-panel.mjs';

const CH = process.argv[2] || '1583510952643530914';
const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(token);
const guild = await client.guilds.fetch('1583506996626325566');
await guild.channels.fetch();
const channel = await guild.channels.fetch(CH);
const msg = await channel.send(await buildTicketPanel(guild));
console.log('panel:', msg.url);
await client.destroy();
