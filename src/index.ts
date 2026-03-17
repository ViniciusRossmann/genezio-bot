import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import { execute as joinExecute } from './commands/join';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

client.once('ready', () => {
  console.log(`Bot is ready! Logged in as ${client.user?.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'join') {
    await joinExecute(interaction);
  }
});

client.login(process.env.DISCORD_TOKEN);
