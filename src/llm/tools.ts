import { VoiceBasedChannel, GuildMember } from 'discord.js';
import Groq from 'groq-sdk';
import { playMusic, skipMusic, pauseMusic, resumeMusic, stopMusic, showQueue } from '../music/musicPlayer';

type ToolDefinition = Groq.Chat.Completions.ChatCompletionTool;

export const TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'kick_user',
      description:
        'Desconecta/expulsa um usuário do canal de voz. Use quando alguém pedir para kickar, remover, expulsar ou desconectar um usuário do canal.',
      parameters: {
        type: 'object',
        properties: {
          username: {
            type: 'string',
            description: 'Nome parcial ou completo do usuário a ser removido do canal de voz',
          },
        },
        required: ['username'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'play_music',
      description:
        'Toca uma música no canal de voz. Use quando alguém pedir para tocar, colocar ou reproduzir uma música.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Nome da música, artista, ou link para buscar e tocar',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'skip_music',
      description: 'Pula a música atual para a próxima da fila.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pause_music',
      description: 'Pausa a música que está tocando.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'resume_music',
      description: 'Retoma/despausa a música que estava tocando.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stop_music',
      description: 'Para a música e limpa a fila de reprodução.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'show_queue',
      description: 'Mostra as músicas na fila de reprodução atual.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

export async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  channel: VoiceBasedChannel,
): Promise<string> {
  switch (toolName) {
    case 'kick_user':
      return kickUser(String(args.username), channel);
    case 'play_music':
      return playMusic(String(args.query));
    case 'skip_music':
      return skipMusic();
    case 'pause_music':
      return pauseMusic();
    case 'resume_music':
      return resumeMusic();
    case 'stop_music':
      return stopMusic();
    case 'show_queue':
      return showQueue();
    default:
      return `Ferramenta desconhecida: ${toolName}`;
  }
}

async function kickUser(username: string, channel: VoiceBasedChannel): Promise<string> {
  const search = username.toLowerCase();

  const matches = channel.members
    .filter((m): m is GuildMember => !m.user.bot)
    .filter(
      (m) =>
        m.displayName.toLowerCase().includes(search) ||
        m.user.username.toLowerCase().includes(search),
    );

  if (matches.size === 0) {
    return `Nenhum usuário encontrado com o nome "${username}" no canal de voz.`;
  }

  if (matches.size > 1) {
    const names = matches.map((m) => m.displayName).join(', ');
    return `Encontrei múltiplos usuários: ${names}. Seja mais específico.`;
  }

  const member = matches.first()!;

  try {
    await member.voice.disconnect('Kicked by Genésio');
    return `Usuário ${member.displayName} foi removido do canal de voz.`;
  } catch (error) {
    console.error('[tools] Error kicking user:', error);
    return `Não consegui remover ${member.displayName}. Verifique se eu tenho permissão para mover membros.`;
  }
}
