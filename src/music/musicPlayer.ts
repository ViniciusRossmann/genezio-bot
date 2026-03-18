import {
  VoiceConnection,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
} from '@discordjs/voice';
import ytdl from 'youtube-dl-exec';
import { spawn, ChildProcess } from 'child_process';
import { Readable } from 'stream';
import ffmpegPath from 'ffmpeg-static';

// Make ffmpeg-static available to prism-media / @discordjs/voice
if (ffmpegPath) {
  process.env.FFMPEG_PATH = ffmpegPath;
}

interface TrackInfo {
  title: string;
  author: string;
  duration: string;
  url: string;
}

interface MusicState {
  queue: TrackInfo[];
  currentTrack: TrackInfo | null;
  isPlaying: boolean;
  connection: VoiceConnection | null;
}

const state: MusicState = {
  queue: [],
  currentTrack: null,
  isPlaying: false,
  connection: null,
};

let currentProc: ChildProcess | null = null;

const musicPlayer = createAudioPlayer({
  behaviors: {
    noSubscriber: NoSubscriberBehavior.Play,
  },
});

musicPlayer.on('stateChange', (oldState, newState) => {
  console.log(`[music] Player state: ${oldState.status} -> ${newState.status}`);
});

musicPlayer.on('error', (error) => {
  console.error('[music] Player error:', error.message);
  state.isPlaying = false;
  playNext();
});

musicPlayer.on(AudioPlayerStatus.Idle, () => {
  state.isPlaying = false;
  state.currentTrack = null;
  playNext();
});

export function getMusicPlayer() {
  return { player: musicPlayer, state };
}

export function setMusicConnection(connection: VoiceConnection): void {
  state.connection = connection;
}

async function searchTrack(query: string): Promise<TrackInfo | null> {
  try {
    // Use yt-dlp with cookies/extractor-args to reduce rate limiting
    const result = await ytdl(`ytsearch1:${query}`, {
      dumpSingleJson: true,
      noWarnings: true,
      noProgress: true,
      quiet: true,
      skipDownload: true,
      preferFreeFormats: true,
      // Reduce HTTP requests that trigger rate limits
      noCheckCertificates: true,
    }) as Record<string, unknown>;

    // ytsearch returns a wrapper with entries array
    const entry = (result.entries as Record<string, unknown>[] | undefined)?.[0] ?? result;

    if (!entry.title || !entry.webpage_url) return null;

    return {
      title: String(entry.title),
      author: String(entry.uploader || entry.channel || 'Desconhecido'),
      duration: String(entry.duration_string || '??:??'),
      url: String(entry.webpage_url),
    };
  } catch (error) {
    console.error('[music] Search error:', error);
    return null;
  }
}

function createYtdlpStream(url: string): Readable {
  // Kill previous process if still running
  if (currentProc) {
    currentProc.kill('SIGKILL');
    currentProc = null;
  }

  const ytdlpPath = require.resolve('youtube-dl-exec/bin/yt-dlp');
  const proc = spawn(ytdlpPath, [
    url,
    '-o', '-',
    '-f', 'bestaudio',
    '--no-warnings',
    '--no-progress',
    '-q',
    '--no-check-certificates',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  currentProc = proc;

  proc.stderr.on('data', (data: Buffer) => {
    const msg = data.toString().trim();
    if (msg) console.error('[yt-dlp stderr]', msg);
  });

  proc.on('exit', (code) => {
    if (currentProc === proc) currentProc = null;
    // code null or non-zero from SIGKILL (skip) is expected
    if (code !== 0 && code !== null) console.error(`[yt-dlp] exited with code ${code}`);
  });

  const stream = proc.stdout;
  stream.on('close', () => proc.kill());
  stream.on('error', (err) => {
    // Premature close is expected when skipping tracks
    if ((err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.error('[yt-dlp stream error]', err);
    }
  });

  return stream;
}

async function playTrack(track: TrackInfo): Promise<void> {
  if (!state.connection) {
    console.error('[music] No connection, cannot play');
    return;
  }

  console.log(`[music] Playing track: ${track.title} — ${track.url}`);
  console.log(`[music] Connection state: ${state.connection.state.status}`);

  state.currentTrack = track;
  state.isPlaying = true;

  try {
    const stream = createYtdlpStream(track.url);
    const resource = createAudioResource(stream, { inputType: StreamType.Arbitrary });
    const subscription = state.connection.subscribe(musicPlayer);
    console.log(`[music] Subscribed: ${!!subscription}, Player status: ${musicPlayer.state.status}`);
    musicPlayer.play(resource);
    console.log(`[music] Player status after play(): ${musicPlayer.state.status}`);
  } catch (error) {
    console.error('[music] Error playing track:', error);
    state.isPlaying = false;
    state.currentTrack = null;
    playNext();
  }
}

function playNext(): void {
  if (state.queue.length === 0) return;
  const next = state.queue.shift()!;
  playTrack(next);
}

export async function playMusic(query: string): Promise<string> {
  if (!state.connection) {
    return 'O bot não está conectado a nenhum canal de voz.';
  }

  const track = await searchTrack(query);
  if (!track) {
    return `Não consegui encontrar nenhuma música para: "${query}"`;
  }

  if (state.isPlaying) {
    state.queue.push(track);
    return `Adicionei na fila: ${track.title} - ${track.author} (${track.duration})`;
  }

  await playTrack(track);
  return `Tocando agora: ${track.title} - ${track.author} (${track.duration})`;
}

export async function skipMusic(): Promise<string> {
  if (!state.currentTrack) {
    return 'Não tem nenhuma música tocando no momento.';
  }

  const skipped = state.currentTrack.title;
  musicPlayer.stop();
  return `Pulei a música "${skipped}".`;
}

export async function pauseMusic(): Promise<string> {
  if (!state.currentTrack) {
    return 'Não tem nenhuma música tocando no momento.';
  }

  if (musicPlayer.state.status === AudioPlayerStatus.Paused) {
    return 'A música já está pausada.';
  }

  musicPlayer.pause();
  return `Pausei a música "${state.currentTrack.title}".`;
}

export async function resumeMusic(): Promise<string> {
  if (!state.currentTrack) {
    return 'Não tem nenhuma música na fila no momento.';
  }

  if (musicPlayer.state.status !== AudioPlayerStatus.Paused) {
    return 'A música já está tocando.';
  }

  musicPlayer.unpause();
  return `Retomei a música "${state.currentTrack.title}".`;
}

export async function stopMusic(): Promise<string> {
  if (!state.currentTrack && state.queue.length === 0) {
    return 'Não tem nenhuma música tocando no momento.';
  }

  state.queue = [];
  musicPlayer.stop();
  state.currentTrack = null;
  state.isPlaying = false;
  return 'Parei a música e limpei a fila de reprodução.';
}

export async function showQueue(): Promise<string> {
  if (!state.currentTrack) {
    return 'A fila de reprodução está vazia.';
  }

  const current = `Tocando agora: ${state.currentTrack.title} - ${state.currentTrack.author}`;
  const tracks = state.queue.slice(0, 5);

  if (tracks.length === 0) {
    return `${current}. Não tem mais músicas na fila.`;
  }

  const upcoming = tracks
    .map((t, i) => `${i + 1}. ${t.title} - ${t.author}`)
    .join(', ');

  return `${current}. Próximas: ${upcoming}.`;
}
