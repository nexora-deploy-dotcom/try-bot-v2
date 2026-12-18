/** Posts a sample giveaway card with the current design so it can be eyeballed live. */
import { Client, GatewayIntentBits } from 'discord.js';
import { readFile } from 'node:fs/promises';
import { giveawayCard } from '../src/systems/giveaway/index.js';
import { payload } from '../src/core/ui.js';

const CH = process.argv[2] || '1583522552163340445';
const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(token);
const guild = await client.guilds.fetch('1583506996626325566');
const channel = await guild.channels.fetch(CH);

const now = Date.now();
const fake = {
  id: 999,
  prize: 'نيترو شهر',
  description: 'سحب على نيترو شهر لكل الأعضاء.',
  host_id: guild.ownerId,
  ends_at: new Date(now + 2 * 86_400_000).toISOString(),
  winners: 1,
  requirements: {},
  invite_required: 0,
  gate_members: 100,
  min_account_days: 7,
  min_member_minutes: 60,
};
const msg = await channel.send(payload(giveawayCard(fake, 12, { state: 'active', memberCount: guild.memberCount })));
console.log('preview:', msg.id, msg.url);
await client.destroy();
