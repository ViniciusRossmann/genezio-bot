import {
  VoiceConnection,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  NoSubscriberBehavior,
} from '@discordjs/voice';
import fs from 'fs';
import { generateSpeech } from '../tts/speak';
import { getMusicPlayer } from '../music/musicPlayer';

const ttsPlayer = createAudioPlayer({
  behaviors: {
    noSubscriber: NoSubscriberBehavior.Pause,
  },
});

/**
 * Speak a text message in the voice channel using TTS.
 * Pauses music during TTS playback and resumes after.
 */
export async function speakInChannel(connection: VoiceConnection, text: string): Promise<void> {
  const mp3Path = await generateSpeech(text);

  const { player: mPlayer, state: mState } = getMusicPlayer();
  const wasMusicPlaying = mState.isPlaying && mPlayer.state.status === AudioPlayerStatus.Playing;

  if (wasMusicPlaying) {
    mPlayer.pause();
  }

  try {
    const resource = createAudioResource(mp3Path);
    connection.subscribe(ttsPlayer);
    ttsPlayer.play(resource);

    await new Promise<void>((resolve, reject) => {
      ttsPlayer.once(AudioPlayerStatus.Idle, () => resolve());
      ttsPlayer.once('error', (err) => reject(err));
    });
  } catch (error) {
    console.error('[player] Error playing audio:', error);
  } finally {
    try {
      fs.unlinkSync(mp3Path);
    } catch {
      // ignore cleanup errors
    }

    // Always restore music player subscription if music is active
    if (wasMusicPlaying) {
      mPlayer.unpause();
    }
    if (mState.isPlaying || mState.currentTrack) {
      connection.subscribe(mPlayer);
    }
  }
}
