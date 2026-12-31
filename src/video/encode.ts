// 動画のファイルを、ブラウザの中で作る。外部には送らない。
import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny';
import { createFilm, type FilmSource, FPS } from './film.ts';
import { sizeOf, type VideoOptions } from './options.ts';

/** この端末では、この大きさの動画を作れない */
export class UnsupportedError extends Error {}

/** 画面を描き直す間を空ける。隠れたタブで遅くなる setTimeout は使わない。 */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** MP4 の動画を作る。signal で中止すると、null を返す。 */
export async function encodeVideo(
  source: FilmSource,
  options: VideoOptions,
  onProgress: (progress: number) => void,
  signal: AbortSignal
): Promise<Blob | null> {
  const size = sizeOf(options);
  // どこでも再生できる H.264 を優先する。
  const codec =
    'VideoEncoder' in window
      ? await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], {
          ...size,
          bitrate: QUALITY_HIGH,
        })
      : null;
  if (!codec) throw new UnsupportedError();
  const film = await createFilm(source, options);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  try {
    const video = new CanvasSource(film.canvas, {
      codec,
      bitrate: QUALITY_HIGH,
      keyFrameInterval: 2,
    });
    output.addVideoTrack(video, { frameRate: FPS });
    await output.start();
    for (let i = 0; i < film.length; i++) {
      if (signal.aborted) {
        await output.cancel();
        return null;
      }
      film.draw(i);
      await video.add(i / FPS, 1 / FPS);
      onProgress((i + 1) / film.length);
      await breathe();
    }
    await output.finalize();
    return new Blob([target.buffer!], { type: 'video/mp4' });
  } catch (e) {
    if (output.state !== 'finalized' && output.state !== 'canceled')
      await output.cancel().catch(() => {});
    throw e;
  } finally {
    film.dispose();
  }
}
