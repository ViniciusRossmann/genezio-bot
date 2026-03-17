import Groq, { toFile } from 'groq-sdk';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function transcribe(wavBuffer: Buffer): Promise<string | null> {
  try {
    const file = await toFile(new Uint8Array(wavBuffer), 'audio.wav', { type: 'audio/wav' });

    const response = await groq.audio.transcriptions.create({
      model: 'whisper-large-v3',
      file,
      language: 'pt',
    });

    const text = response.text?.trim();
    if (text) {
      console.log('[whisper] Transcription:', text);
    }

    return text || null;
  } catch (error) {
    console.error('[whisper] Transcription error:', error);
    return null;
  }
}
