/**
 * Downsample 48kHz mono 16-bit PCM to 16kHz by picking every 3rd sample.
 */
function downsample48to16(pcm48: Buffer): Buffer {
  const sampleCount = pcm48.length / 2; // 16-bit = 2 bytes per sample
  const outCount = Math.floor(sampleCount / 3);
  const out = Buffer.alloc(outCount * 2);

  for (let i = 0; i < outCount; i++) {
    const srcOffset = i * 3 * 2;
    out.writeInt16LE(pcm48.readInt16LE(srcOffset), i * 2);
  }

  return out;
}

/**
 * Convert raw 48kHz mono 16-bit PCM to a 16kHz WAV file buffer
 * (whisper.cpp requires 16kHz input).
 */
export function pcmToWav(pcmBuffer: Buffer): Buffer {
  const resampled = downsample48to16(pcmBuffer);
  const sampleRate = 16000;
  const channels = 1;
  const bitsPerSample = 16;

  const dataLength = resampled.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(dataLength + 36, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  header.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataLength, 40);

  return Buffer.concat([header, resampled]);
}
