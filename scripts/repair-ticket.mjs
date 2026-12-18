/** Repair a ticket channel that was created before the card payload was fixed:
 *  posts the pinned actions panel, the ticket card and the closing footer. */
import { Client, GatewayIntentBits, OverwriteType } from 'discord.js';
import { readFile } from 'node:fs/promises';
import { ticketActionsPanel, ticketCard, ticketFooter } from '../src/systems/tickets/index.js';
import { payload } from '../src/core/ui.js';

const CH = process.argv[2];
const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(token);
const guild = await client.guilds.fetch('1583506996626325566');
await guild.channels.fetch();
const channel = await guild.channels.fetch(CH);

const owner = channel.permissionOverwrites.cache.find(
  (o) => o.type === OverwriteType.Member && o.id !== client.user.id,
);
const ticket = {
  number: Number((channel.name.match(/(\d+)/) ?? [0, 1])[1]),
  user_id: owner?.id ?? client.user.id,
  type: 'support',
  status: 'open',
  claimed_by: null,
};

const panel = await channel.send(payload(ticketActionsPanel(ticket)));
await panel.pin().catch(() => {});
const cardMsg = await channel.send(payload(ticketCard(ticket, guild)));
await channel.send(payload(ticketFooter(guild)));
console.log(JSON.stringify({ panel: panel.id, card: cardMsg.id, owner: ticket.user_id, number: ticket.number }));
await client.destroy();
