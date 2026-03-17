import path from 'path';
import { Porcupine } from '@picovoice/porcupine-node';

const KEYWORD_PATH = path.join(__dirname, '../../models/jacare.ppn');
const PT_MODEL_PATH = path.join(__dirname, '../../models/porcupine_params_pt.pv');

let porcupine: Porcupine | null = null;

function getPorcupine(): Porcupine {
  if (!porcupine) {
    const accessKey = process.env.PICOVOICE_ACCESS_KEY;
    if (!accessKey) throw new Error('PICOVOICE_ACCESS_KEY not set in .env');

    porcupine = new Porcupine(
      accessKey,
      [KEYWORD_PATH],
      [0.5], // sensitivity
      { modelPath: PT_MODEL_PATH },
    );
    console.log(`[porcupine] Initialized — sampleRate=${porcupine.sampleRate}, frameLength=${porcupine.frameLength}`);
  }
  return porcupine;
}

/**
 * Process a PCM buffer (48kHz 16-bit mono) for wake word detection using Porcupine.
 * Downsamples to 16kHz and processes frame by frame.
 * Returns true if wake word was detected.
 */
export function detectWakeWord(pcmBuffer: Buffer): boolean {
  const pv = getPorcupine();
  const frameLength = pv.frameLength; // typically 512 samples at 16kHz

  // Downsample 48kHz -> 16kHz (pick every 3rd sample)
  const sampleCount = pcmBuffer.length / 2; // 16-bit = 2 bytes per sample
  const outCount = Math.floor(sampleCount / 3);
  const pcm16k = new Int16Array(outCount);
  for (let i = 0; i < outCount; i++) {
    pcm16k[i] = pcmBuffer.readInt16LE(i * 3 * 2);
  }

  // Process frame by frame
  for (let offset = 0; offset + frameLength <= pcm16k.length; offset += frameLength) {
    const frame = pcm16k.slice(offset, offset + frameLength);
    const keywordIndex = pv.process(frame);
    if (keywordIndex >= 0) {
      return true;
    }
  }

  return false;
}

export function cleanupPorcupine(): void {
  if (porcupine) {
    porcupine.release();
    porcupine = null;
  }
}
