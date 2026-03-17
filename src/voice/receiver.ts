import { VoiceConnection, EndBehaviorType } from '@discordjs/voice';
import { GuildMember, VoiceBasedChannel } from 'discord.js';
import OpusScript from 'opusscript';
import { pcmToWav } from '../utils/audioBuffer';
import { detectWakeWord } from '../transcription/wakeword';
import { transcribe } from '../transcription/whisper';
import { speakInChannel } from './player';
import { askLLM } from '../llm/chat';

const activeListeners = new Set<string>();
const SAMPLE_RATE = 48000;
const CHANNELS = 1;

// Track users who said the wake word and are expected to ask a question next
const awaitingQuestion = new Set<string>();

export function startListening(connection: VoiceConnection, channel: VoiceBasedChannel): void {
  console.log(`[receiver] Listening in #${channel.name}`);

  const decoder = new OpusScript(SAMPLE_RATE, CHANNELS, OpusScript.Application.VOIP);

  connection.receiver.speaking.on('start', (userId) => {
    if (activeListeners.has(userId)) return;
    activeListeners.add(userId);

    const opusStream = connection.receiver.subscribe(userId, {
      end: {
        behavior: EndBehaviorType.AfterSilence,
        duration: 300,
      },
    });

    const pcmChunks: Buffer[] = [];

    opusStream.on('data', (packet: Buffer) => {
      try {
        const decoded = decoder.decode(packet);
        if (decoded) pcmChunks.push(Buffer.from(decoded));
      } catch {
        // Skip invalid packets silently
      }
    });

    opusStream.on('end', async () => {
      activeListeners.delete(userId);

      const pcmBuffer = Buffer.concat(pcmChunks);

      // Skip very short audio (likely noise)
      if (pcmBuffer.length < 4800) return;

      // Resolve username
      let username = userId;
      try {
        const member = channel.members.get(userId);
        if (member) {
          username = (member as GuildMember).displayName || member.user?.username || userId;
        }
      } catch {
        // fall back to userId
      }

      // If this user already said the wake word, this is their question
      // -> transcribe with Groq (precise) and send to LLM
      if (awaitingQuestion.has(userId)) {
        awaitingQuestion.delete(userId);

        console.log(`[receiver] Transcribing question from ${username} (Groq)...`);
        const wavBuffer = pcmToWav(pcmBuffer);
        const question = await transcribe(wavBuffer);

        if (question && question.length > 2) {
          console.log(`[${username}] (question): ${question}`);
          const reply = await askLLM(question, username, channel);
          if (reply) {
            await speakInChannel(connection, reply);
          }
        } else {
          console.log(`[receiver] Could not understand question from ${username}`);
          await speakInChannel(connection, 'Desculpa, não entendi. Pode repetir?');
        }
        return;
      }

      // Use Porcupine for fast, accurate wake word detection (no API call, ~20ms)
      const wakeDetected = detectWakeWord(pcmBuffer);

      if (wakeDetected) {
        console.log(`[receiver] Wake word detected from ${username}!`);

        // Transcribe with Groq to check if there's a question after the wake word
        const wavBuffer = pcmToWav(pcmBuffer);
        const fullText = await transcribe(wavBuffer);

        if (fullText && fullText.length > 2) {
          // Remove wake word variations from the transcription to get the question
          const question = fullText
            .replace(/jacar[eé]/gi, '')
            .trim()
            .replace(/^[,!?.;\s]+/, '');

          if (question.length > 2) {
            // Wake word + question in same utterance
            console.log(`[${username}] (question): ${question}`);
            const reply = await askLLM(question, username, channel);
            if (reply) {
              await speakInChannel(connection, reply);
            }
            return;
          }
        }

        // Just the wake word, wait for the next utterance
        console.log(`[receiver] Wake word from ${username}, waiting for question...`);
        awaitingQuestion.add(userId);
        await speakInChannel(connection, `oi ${username}, como posso ajudar?`);

        // Timeout: stop waiting after 15 seconds
        setTimeout(() => {
          awaitingQuestion.delete(userId);
        }, 15000);
      }
    });

    opusStream.on('error', (err: Error) => {
      console.error(`[receiver] Stream error for ${userId}:`, err.message);
      activeListeners.delete(userId);
    });
  });
}

export function stopListening(): void {
  activeListeners.clear();
  awaitingQuestion.clear();
}
