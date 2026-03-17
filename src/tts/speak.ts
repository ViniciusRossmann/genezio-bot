import { getAudioBase64 } from 'google-tts-api';
import path from 'path';
import fs from 'fs';
import os from 'os';

/**
 * Generate a TTS audio MP3 file for the given text in Portuguese.
 * Returns the path to the temporary MP3 file.
 */
export async function generateSpeech(text: string): Promise<string> {
  const base64 = await getAudioBase64(text, {
    lang: 'pt',
    slow: false,
  });

  const tmpFile = path.join(os.tmpdir(), `tts-${Date.now()}.mp3`);
  fs.writeFileSync(tmpFile, Buffer.from(base64, 'base64'));

  return tmpFile;
}
