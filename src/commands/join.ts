import {
  ChatInputCommandInteraction,
  GuildMember,
  SlashCommandBuilder,
} from 'discord.js';
import {
  joinVoiceChannel,
  VoiceConnectionStatus,
  entersState,
} from '@discordjs/voice';
import { startListening } from '../voice/receiver';
import { setMusicConnection } from '../music/musicPlayer';

export const data = new SlashCommandBuilder()
  .setName('join')
  .setDescription('Join your voice channel and start transcribing');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = interaction.member as GuildMember;

  if (!member.voice.channel) {
    await interaction.reply({
      content: 'You need to be in a voice channel first!',
      ephemeral: true,
    });
    return;
  }

  const voiceChannel = member.voice.channel;

  await interaction.deferReply();

  try {
    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: voiceChannel.guild.id,
      adapterCreator: voiceChannel.guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: false,
    });

    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);

    startListening(connection, voiceChannel);
    setMusicConnection(connection);

    await interaction.editReply(`Joined **${voiceChannel.name}** and listening!`);
    console.log(`[bot] Joined voice channel: ${voiceChannel.name}`);
  } catch (error) {
    console.error('[bot] Failed to join voice channel:', error);
    await interaction.editReply('Failed to join voice channel. Please try again.');
  }
}
