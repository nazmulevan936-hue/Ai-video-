import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { getExportDimensions } from '../constants/presets';
import {
  ExportCapabilityReport,
  ExportProgressState,
  ExportSettings,
  SceneItem,
} from '../types/studio';
import { getMediaBlob } from '../storage/projectStore';
import { renderSceneFrame } from './sceneRenderer';
import { buildDocumentaryAudioBuffer } from './voiceEngine';

function getH264CodecCandidates(width: number, height: number): string[] {
  const pixels = width * height;
  if (pixels > 1920 * 1080) {
    return ['avc1.640033', 'avc1.640032', 'avc1.4d0033', 'avc1.420033'];
  }
  if (pixels > 1280 * 720) {
    return ['avc1.640028', 'avc1.4d002a', 'avc1.4d0028', 'avc1.420028', 'avc1.42001f'];
  }
  return ['avc1.4d001f', 'avc1.42001f', 'avc1.42e01e'];
}

async function findSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  // Ensure even dimensions required by H.264 / YUV420
  const evenW = width % 2 === 0 ? width : width - 1;
  const evenH = height % 2 === 0 ? height : height - 1;
  for (const codec of getH264CodecCandidates(evenW, evenH)) {
    const cfg: VideoEncoderConfig = {
      codec,
      width: evenW,
      height: evenH,
      bitrate,
      framerate: fps,
      avc: { format: 'avc' },
      latencyMode: 'quality',
    };
    try {
      const check = await VideoEncoder.isConfigSupported(cfg);
      if (check.supported) {
        return check.config ?? cfg;
      }
    } catch {
      // try next profile
    }
  }
  return null;
}

async function findSupportedAACConfig(): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  const cfg: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate: 48000,
    numberOfChannels: 2,
    bitrate: 128_000,
  };
  try {
    const check = await AudioEncoder.isConfigSupported(cfg);
    if (check.supported) return check.config ?? cfg;
  } catch {
    return null;
  }
  return null;
}

function getBestMediaRecorderVideoMime(): { mime: string; container: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const safeCheck = (mime: string) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  };
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4',
  ];
  for (const m of mp4Candidates) {
    if (safeCheck(m)) return { mime: m, container: 'mp4' };
  }
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const m of webmCandidates) {
    if (safeCheck(m)) return { mime: m, container: 'webm' };
  }
  return null;
}

export async function probeExportCapabilities(
  settings: ExportSettings,
  totalDurationSeconds: number
): Promise<ExportCapabilityReport> {
  const reqDims = getExportDimensions(settings.resolution, settings.aspectRatio);
  const dims4k = getExportDimensions('4k', settings.aspectRatio);
  const notes: string[] = [];

  const isIOS =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent);

  const reqBitrate = settings.bitrateMbps * 1_000_000;
  const aacCfg = await findSupportedAACConfig();
  const h264Requested = await findSupportedH264Config(reqDims.width, reqDims.height, settings.fps, reqBitrate);
  const h2644k = await findSupportedH264Config(dims4k.width, dims4k.height, settings.fps, 24_000_000);

  // Estimate memory footprint (canvas buffer + muxer output estimate)
  const estOutputMB = Math.round(((settings.bitrateMbps + 0.128) * Math.max(1, totalDurationSeconds)) / 8);
  const frameBufferMB = Math.round((reqDims.width * reqDims.height * 4) / (1024 * 1024) * 3);
  const estimatedMemoryMB = estOutputMB + frameBufferMB;
  const isMemoryRisky = estimatedMemoryMB > 450 || (isIOS && settings.resolution === '4k');

  if (h264Requested) {
    if (!aacCfg) {
      notes.push('WebCodecs AAC audio encoding is unavailable in this browser; MP4 will export video-only or use fallback recorder.');
    }
    if (isIOS) {
      notes.push('On iPhone Safari, keep exports under 2 minutes for best memory stability.');
    }
    if (isMemoryRisky) {
      notes.push(`Estimated memory footprint is ~${estimatedMemoryMB} MB. Consider 1080p or exporting scene-by-scene for very long videos.`);
    }
    return {
      method: 'webcodecs-mp4',
      container: 'mp4',
      videoCodecLabel: `H.264 (${h264Requested.codec})`,
      audioCodecLabel: aacCfg ? 'AAC-LC (48 kHz stereo)' : 'None (AAC unavailable)',
      requestedWidth: reqDims.width,
      requestedHeight: reqDims.height,
      actualWidth: h264Requested.width,
      actualHeight: h264Requested.height,
      supportsRequestedResolution: true,
      supports4K: Boolean(h2644k),
      supportsAAC: Boolean(aacCfg),
      supportsH264: true,
      notes,
      estimatedMemoryMB,
      isMemoryRisky,
    };
  }

  // Try highest lower H.264 resolution if requested (e.g. 4K) isn't supported
  if (settings.resolution !== '720p') {
    const fallbackRes = settings.resolution === '4k' ? '1080p' : '720p';
    const fbDims = getExportDimensions(fallbackRes, settings.aspectRatio);
    const fbCfg = await findSupportedH264Config(fbDims.width, fbDims.height, settings.fps, fallbackRes === '1080p' ? 10_000_000 : 5_000_000);
    if (fbCfg) {
      notes.push(
        `This browser does not support native H.264 encoding at ${reqDims.width}×${reqDims.height}. Output will be encoded at ${fbCfg.width}×${fbCfg.height} (not native ${settings.resolution.toUpperCase()}).`
      );
      return {
        method: 'webcodecs-mp4',
        container: 'mp4',
        videoCodecLabel: `H.264 (${fbCfg.codec})`,
        audioCodecLabel: aacCfg ? 'AAC-LC (48 kHz stereo)' : 'None',
        requestedWidth: reqDims.width,
        requestedHeight: reqDims.height,
        actualWidth: fbCfg.width,
        actualHeight: fbCfg.height,
        supportsRequestedResolution: false,
        supports4K: Boolean(h2644k),
        supportsAAC: Boolean(aacCfg),
        supportsH264: true,
        notes,
        estimatedMemoryMB,
        isMemoryRisky,
      };
    }
  }

  // Fallback to MediaRecorder
  const mr = getBestMediaRecorderVideoMime();
  if (mr) {
    notes.push(
      mr.container === 'mp4'
        ? 'Using real-time MediaRecorder MP4 fallback because WebCodecs H.264 is unavailable.'
        : 'This browser lacks H.264/MP4 encoding support, so export will download as a real .webm file.'
    );
    return {
      method: mr.container === 'mp4' ? 'mediarecorder-mp4' : 'mediarecorder-webm',
      container: mr.container,
      videoCodecLabel: mr.mime,
      audioCodecLabel: mr.container === 'mp4' ? 'AAC (browser recorder)' : 'Opus (browser recorder)',
      requestedWidth: reqDims.width,
      requestedHeight: reqDims.height,
      actualWidth: reqDims.width,
      actualHeight: reqDims.height,
      supportsRequestedResolution: settings.resolution !== '4k',
      supports4K: false,
      supportsAAC: mr.container === 'mp4',
      supportsH264: mr.container === 'mp4',
      notes,
      estimatedMemoryMB,
      isMemoryRisky,
    };
  }

  notes.push('Neither WebCodecs nor MediaRecorder video capture is available in this browser.');
  return {
    method: 'unsupported',
    container: 'none',
    videoCodecLabel: 'Unsupported',
    audioCodecLabel: 'Unsupported',
    requestedWidth: reqDims.width,
    requestedHeight: reqDims.height,
    actualWidth: 0,
    actualHeight: 0,
    supportsRequestedResolution: false,
    supports4K: false,
    supportsAAC: false,
    supportsH264: false,
    notes,
    estimatedMemoryMB: 0,
    isMemoryRisky: false,
  };
}

interface LoadedSceneMedia {
  source: CanvasImageSource | null;
  width: number;
  height: number;
  cleanup: () => void;
}

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load scene image: ${src}`));
    img.src = src;
  });
}

async function loadSceneMediaMap(scenes: SceneItem[]): Promise<Map<string, LoadedSceneMedia>> {
  const map = new Map<string, LoadedSceneMedia>();
  for (const scene of scenes) {
    if (scene.mediaType === 'image') {
      if (scene.mediaBlobKey) {
        const blob = await getMediaBlob(scene.mediaBlobKey);
        if (blob) {
          const url = URL.createObjectURL(blob);
          try {
            const img = await loadImageElement(url);
            map.set(scene.id, {
              source: img,
              width: img.naturalWidth,
              height: img.naturalHeight,
              cleanup: () => URL.revokeObjectURL(url),
            });
            continue;
          } catch {
            URL.revokeObjectURL(url);
          }
        }
      }
      if (scene.mediaUrl) {
        try {
          const img = await loadImageElement(scene.mediaUrl);
          map.set(scene.id, {
            source: img,
            width: img.naturalWidth,
            height: img.naturalHeight,
            cleanup: () => {},
          });
          continue;
        } catch {
          // fallback to procedural
        }
      }
    }
    if (scene.mediaType === 'video' && scene.mediaBlobKey) {
      const blob = await getMediaBlob(scene.mediaBlobKey);
      if (blob) {
        const url = URL.createObjectURL(blob);
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        await new Promise<void>((res) => {
          video.onloadedmetadata = () => res();
          video.onerror = () => res();
          setTimeout(res, 1500);
        });
        if (video.videoWidth > 0) {
          map.set(scene.id, {
            source: video,
            width: video.videoWidth,
            height: video.videoHeight,
            cleanup: () => {
              video.pause();
              video.src = '';
              URL.revokeObjectURL(url);
            },
          });
          continue;
        }
        URL.revokeObjectURL(url);
      }
    }
    map.set(scene.id, { source: null, width: 0, height: 0, cleanup: () => {} });
  }
  return map;
}

async function seekVideoIfNeeded(media: LoadedSceneMedia | undefined, sceneTime: number): Promise<void> {
  if (!media || !(media.source instanceof HTMLVideoElement)) return;
  const v = media.source;
  const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 1;
  const target = sceneTime % dur;
  if (Math.abs(v.currentTime - target) < 0.04) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      resolve();
    };
    v.addEventListener('seeked', done, { once: true });
    v.currentTime = target;
    setTimeout(done, 150);
  });
}

async function encodeAudioBufferToMuxer(
  audioBuffer: AudioBuffer,
  audioEncoder: AudioEncoder,
  signal: AbortSignal
): Promise<void> {
  const sampleRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;
  const chunkSize = 1024;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : ch0;

  for (let offset = 0; offset < totalSamples; offset += chunkSize) {
    if (signal.aborted) throw new Error('Export cancelled.');
    const frames = Math.min(chunkSize, totalSamples - offset);
    const data = new Float32Array(frames * 2);
    data.set(ch0.subarray(offset, offset + frames), 0);
    data.set(ch1.subarray(offset, offset + frames), frames);

    const timestampUs = Math.round((offset / sampleRate) * 1_000_000);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: 2,
      timestamp: timestampUs,
      data,
    });
    audioEncoder.encode(audioData);
    audioData.close();

    if (audioEncoder.encodeQueueSize > 16) {
      await new Promise((r) => setTimeout(r, 8));
    }
  }
}

export async function exportVideo(opts: {
  scenes: SceneItem[];
  settings: ExportSettings;
  outputFileBaseName: string;
  signal: AbortSignal;
  onProgress: (state: ExportProgressState) => void;
}): Promise<void> {
  const { scenes, settings, outputFileBaseName, signal, onProgress } = opts;
  const startTimeMs = performance.now();

  if (scenes.length === 0) {
    onProgress({
      phase: 'error',
      percent: 0,
      currentFrame: 0,
      totalFrames: 0,
      currentSceneIndex: 0,
      totalScenes: 0,
      elapsedSeconds: 0,
      etaSeconds: null,
      message: 'Add at least one scene before exporting.',
      error: 'Project has no scenes.',
    });
    return;
  }

  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration), 0);
  const fps = settings.fps;
  const totalFrames = Math.max(1, Math.round(totalDuration * fps));

  onProgress({
    phase: 'preparing',
    percent: 2,
    currentFrame: 0,
    totalFrames,
    currentSceneIndex: 0,
    totalScenes: scenes.length,
    elapsedSeconds: 0,
    etaSeconds: null,
    message: 'Checking browser video codecs and loading scene media...',
  });

  const cap = await probeExportCapabilities(settings, totalDuration);
  if (cap.method === 'unsupported') {
    onProgress({
      phase: 'error',
      percent: 0,
      currentFrame: 0,
      totalFrames,
      currentSceneIndex: 0,
      totalScenes: scenes.length,
      elapsedSeconds: 0,
      etaSeconds: null,
      message: 'Video export is unsupported on this browser.',
      error: cap.notes.join(' '),
    });
    return;
  }

  const width = cap.actualWidth;
  const height = cap.actualHeight;
  const mediaMap = await loadSceneMediaMap(scenes);

  // Load any scene voiceover blobs from IndexedDB
  const audioBlobs = new Map<string, Blob>();
  for (const s of scenes) {
    if (s.voice.audioBlobKey) {
      const b = await getMediaBlob(s.voice.audioBlobKey);
      if (b) audioBlobs.set(s.voice.audioBlobKey, b);
    }
  }

  try {
    if (signal.aborted) throw new Error('Export cancelled.');

    // Build real mixed stereo 48kHz PCM soundtrack
    onProgress({
      phase: 'audio',
      percent: 6,
      currentFrame: 0,
      totalFrames,
      currentSceneIndex: 0,
      totalScenes: scenes.length,
      elapsedSeconds: (performance.now() - startTimeMs) / 1000,
      etaSeconds: null,
      message: 'Mixing documentary soundtrack and voiceover tracks...',
    });
    const audioBuffer = await buildDocumentaryAudioBuffer(scenes, audioBlobs, settings.includeAmbient);

    if (cap.method === 'webcodecs-mp4') {
      await exportWithWebCodecsMP4({
        scenes,
        settings,
        width,
        height,
        fps,
        totalFrames,
        audioBuffer,
        mediaMap,
        outputFileBaseName,
        startTimeMs,
        signal,
        onProgress,
      });
    } else {
      await exportWithMediaRecorder({
        scenes,
        settings,
        width,
        height,
        fps,
        totalDuration,
        totalFrames,
        audioBuffer,
        mediaMap,
        outputFileBaseName,
        container: cap.container === 'mp4' ? 'mp4' : 'webm',
        mime: cap.videoCodecLabel,
        startTimeMs,
        signal,
        onProgress,
      });
    }
  } catch (err) {
    const cancelled = signal.aborted || (err instanceof Error && err.message.includes('cancelled'));
    onProgress({
      phase: cancelled ? 'cancelled' : 'error',
      percent: 0,
      currentFrame: 0,
      totalFrames,
      currentSceneIndex: 0,
      totalScenes: scenes.length,
      elapsedSeconds: (performance.now() - startTimeMs) / 1000,
      etaSeconds: null,
      message: cancelled ? 'Export cancelled.' : 'Export failed.',
      error: cancelled ? undefined : (err instanceof Error ? err.message : 'Unexpected encoding error.'),
    });
  } finally {
    mediaMap.forEach((m) => m.cleanup());
  }
}

async function exportWithWebCodecsMP4(params: {
  scenes: SceneItem[];
  settings: ExportSettings;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  audioBuffer: AudioBuffer | null;
  mediaMap: Map<string, LoadedSceneMedia>;
  outputFileBaseName: string;
  startTimeMs: number;
  signal: AbortSignal;
  onProgress: (state: ExportProgressState) => void;
}): Promise<void> {
  const {
    scenes,
    settings,
    width,
    height,
    fps,
    totalFrames,
    audioBuffer,
    mediaMap,
    outputFileBaseName,
    startTimeMs,
    signal,
    onProgress,
  } = params;

  const bitrate = settings.bitrateMbps * 1_000_000;
  const videoCfg = await findSupportedH264Config(width, height, fps, bitrate);
  if (!videoCfg) throw new Error('Could not initialize H.264 VideoEncoder.');

  const aacCfg = audioBuffer ? await findSupportedAACConfig() : null;
  const hasAudioTrack = Boolean(audioBuffer && aacCfg);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: videoCfg.width,
      height: videoCfg.height,
    },
    ...(hasAudioTrack
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: 48000,
          },
        }
      : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  videoEncoder.configure(videoCfg);

  let audioEncoder: AudioEncoder | null = null;
  if (hasAudioTrack && aacCfg) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        encodeError = e instanceof Error ? e : new Error(String(e));
      },
    });
    audioEncoder.configure(aacCfg);
  }

  const canvas = document.createElement('canvas');
  canvas.width = videoCfg.width;
  canvas.height = videoCfg.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Unable to create offscreen 2D canvas context.');

  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = videoCfg.width;
  prevCanvas.height = videoCfg.height;
  const prevCtx = prevCanvas.getContext('2d', { alpha: false });
  let hasPrevFrame = false;

  let encodedFrames = 0;
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(1, fps * 2);

  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const scene = scenes[sIdx];
    const sceneDur = Math.max(0.5, scene.duration);
    const sceneFrames = Math.max(1, Math.round(sceneDur * fps));
    const media = mediaMap.get(scene.id);

    for (let f = 0; f < sceneFrames; f++) {
      if (signal.aborted) {
        videoEncoder.close();
        audioEncoder?.close();
        throw new Error('Export cancelled.');
      }
      if (encodeError) {
        videoEncoder.close();
        audioEncoder?.close();
        throw encodeError;
      }

      const sceneTime = f / fps;
      await seekVideoIfNeeded(media, sceneTime);

      renderSceneFrame({
        ctx,
        width: videoCfg.width,
        height: videoCfg.height,
        scene,
        sceneTime,
        sceneDuration: sceneDur,
        includeCaptions: settings.includeCaptions,
        mediaSource: media?.source ?? null,
        mediaNaturalWidth: media?.width,
        mediaNaturalHeight: media?.height,
        previousFrameCanvas: hasPrevFrame ? prevCanvas : null,
      });

      const timestampUs = encodedFrames * frameDurationUs;
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(frame, { keyFrame: encodedFrames % keyFrameInterval === 0 });
      frame.close(); // Critical for mobile/4K RAM safety!

      encodedFrames++;

      // Backpressure wait if queue fills
      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 12));
      }

      if (encodedFrames % 4 === 0 || encodedFrames === totalFrames) {
        const elapsed = (performance.now() - startTimeMs) / 1000;
        const rate = encodedFrames / Math.max(0.05, elapsed);
        const remaining = Math.max(0, totalFrames - encodedFrames);
        const eta = rate > 0 ? remaining / rate : null;
        const pct = Math.min(88, Math.round(8 + (encodedFrames / totalFrames) * 80));

        onProgress({
          phase: 'encoding',
          percent: pct,
          currentFrame: encodedFrames,
          totalFrames,
          currentSceneIndex: sIdx,
          totalScenes: scenes.length,
          elapsedSeconds: elapsed,
          etaSeconds: eta,
          message: `Encoding scene ${sIdx + 1}/${scenes.length} · ${videoCfg.width}×${videoCfg.height} H.264`,
          actualResolution: `${videoCfg.width}×${videoCfg.height}`,
          actualCodec: hasAudioTrack ? 'H.264 + AAC' : 'H.264 (video only)',
          container: 'mp4',
        });
        // Yield to UI thread so progress & cancel stay responsive
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Store final frame of scene for next scene dissolve/wipe transition
    if (prevCtx) {
      prevCtx.drawImage(canvas, 0, 0);
      hasPrevFrame = true;
    }
  }

  // Encode AAC audio track
  if (audioEncoder && audioBuffer) {
    onProgress({
      phase: 'muxing',
      percent: 91,
      currentFrame: encodedFrames,
      totalFrames,
      currentSceneIndex: scenes.length - 1,
      totalScenes: scenes.length,
      elapsedSeconds: (performance.now() - startTimeMs) / 1000,
      etaSeconds: 2,
      message: 'Encoding AAC audio track and muxing MP4 container...',
    });
    await encodeAudioBufferToMuxer(audioBuffer, audioEncoder, signal);
    await audioEncoder.flush();
    audioEncoder.close();
  }

  onProgress({
    phase: 'muxing',
    percent: 96,
    currentFrame: encodedFrames,
    totalFrames,
    currentSceneIndex: scenes.length - 1,
    totalScenes: scenes.length,
    elapsedSeconds: (performance.now() - startTimeMs) / 1000,
    etaSeconds: 1,
    message: 'Finalizing MP4 headers...',
  });

  await videoEncoder.flush();
  videoEncoder.close();
  muxer.finalize();

  const buffer = target.buffer;
  const blob = new Blob([buffer], { type: 'video/mp4' });
  const blobUrl = URL.createObjectURL(blob);
  const fileName = `${outputFileBaseName}.mp4`;

  // Trigger download automatically
  triggerDownload(blobUrl, fileName);

  onProgress({
    phase: 'done',
    percent: 100,
    currentFrame: encodedFrames,
    totalFrames,
    currentSceneIndex: scenes.length - 1,
    totalScenes: scenes.length,
    elapsedSeconds: (performance.now() - startTimeMs) / 1000,
    etaSeconds: 0,
    message: `Exported ${fileName}`,
    actualResolution: `${videoCfg.width}×${videoCfg.height}`,
    actualCodec: hasAudioTrack ? 'H.264 / AAC' : 'H.264 (video only)',
    container: 'mp4',
    outputBlobUrl: blobUrl,
    outputFileName: fileName,
    outputSizeBytes: blob.size,
  });
}

async function exportWithMediaRecorder(params: {
  scenes: SceneItem[];
  settings: ExportSettings;
  width: number;
  height: number;
  fps: number;
  totalDuration: number;
  totalFrames: number;
  audioBuffer: AudioBuffer | null;
  mediaMap: Map<string, LoadedSceneMedia>;
  outputFileBaseName: string;
  container: 'mp4' | 'webm';
  mime: string;
  startTimeMs: number;
  signal: AbortSignal;
  onProgress: (state: ExportProgressState) => void;
}): Promise<void> {
  const {
    scenes,
    settings,
    width,
    height,
    fps,
    totalDuration,
    totalFrames,
    audioBuffer,
    mediaMap,
    outputFileBaseName,
    container,
    mime,
    startTimeMs,
    signal,
    onProgress,
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Unable to create recording canvas.');

  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = width;
  prevCanvas.height = height;
  const prevCtx = prevCanvas.getContext('2d', { alpha: false });

  const stream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (audioBuffer) {
    try {
      audioCtx = new AudioContext({ sampleRate: 48000 });
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = audioBuffer;
      audioSource.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      // proceed video-only if audio stream creation fails
    }
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: settings.bitrateMbps * 1_000_000,
  });

  const finished = new Promise<void>((resolve, reject) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
  });

  recorder.start(200);
  audioSource?.start();

  const startRec = performance.now();
  let lastSceneIdx = -1;

  while (true) {
    if (signal.aborted) {
      recorder.stop();
      audioSource?.stop();
      audioCtx?.close();
      throw new Error('Export cancelled.');
    }

    const elapsedSec = (performance.now() - startRec) / 1000;
    if (elapsedSec >= totalDuration) break;

    let acc = 0;
    let sceneIdx = 0;
    let sceneTime = 0;
    for (let i = 0; i < scenes.length; i++) {
      const d = Math.max(0.5, scenes[i].duration);
      if (elapsedSec < acc + d || i === scenes.length - 1) {
        sceneIdx = i;
        sceneTime = Math.min(d, elapsedSec - acc);
        break;
      }
      acc += d;
    }

    if (sceneIdx !== lastSceneIdx && lastSceneIdx >= 0 && prevCtx) {
      prevCtx.drawImage(canvas, 0, 0);
    }
    lastSceneIdx = sceneIdx;

    const scene = scenes[sceneIdx];
    const media = mediaMap.get(scene.id);
    renderSceneFrame({
      ctx,
      width,
      height,
      scene,
      sceneTime,
      sceneDuration: scene.duration,
      includeCaptions: settings.includeCaptions,
      mediaSource: media?.source ?? null,
      mediaNaturalWidth: media?.width,
      mediaNaturalHeight: media?.height,
      previousFrameCanvas: sceneIdx > 0 ? prevCanvas : null,
    });

    const pct = Math.min(96, Math.round(8 + (elapsedSec / totalDuration) * 88));
    onProgress({
      phase: 'encoding',
      percent: pct,
      currentFrame: Math.min(totalFrames, Math.round(elapsedSec * fps)),
      totalFrames,
      currentSceneIndex: sceneIdx,
      totalScenes: scenes.length,
      elapsedSeconds: (performance.now() - startTimeMs) / 1000,
      etaSeconds: Math.max(0, totalDuration - elapsedSec),
      message: `Recording real-time ${container.toUpperCase()} · Scene ${sceneIdx + 1}/${scenes.length}`,
      actualResolution: `${width}×${height}`,
      actualCodec: mime,
      container,
    });

    await new Promise((r) => setTimeout(r, Math.max(16, Math.round(1000 / fps))));
  }

  recorder.stop();
  audioSource?.stop();
  await finished;
  await audioCtx?.close();

  const blob = new Blob(chunks, { type: container === 'mp4' ? 'video/mp4' : 'video/webm' });
  const blobUrl = URL.createObjectURL(blob);
  const fileName = `${outputFileBaseName}.${container}`;
  triggerDownload(blobUrl, fileName);

  onProgress({
    phase: 'done',
    percent: 100,
    currentFrame: totalFrames,
    totalFrames,
    currentSceneIndex: scenes.length - 1,
    totalScenes: scenes.length,
    elapsedSeconds: (performance.now() - startTimeMs) / 1000,
    etaSeconds: 0,
    message: `Exported ${fileName}`,
    actualResolution: `${width}×${height}`,
    actualCodec: mime,
    container,
    outputBlobUrl: blobUrl,
    outputFileName: fileName,
    outputSizeBytes: blob.size,
  });
}

export function triggerDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * On iPhone/iPad Safari, opens the native Share Sheet ("Save Video" to Photos / "Save to Files")
 * when invoked from a user tap and file sharing is supported; otherwise triggers a standard download.
 */
export async function saveOrShareVideo(
  blobUrl: string,
  fileName: string,
  container?: 'mp4' | 'webm' | 'none'
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '').toLowerCase() : '';
  const isIOSDevice =
    /iphone|ipad|ipod/.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      (navigator.maxTouchPoints || 0) > 1);

  if (isIOSDevice && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const resp = await fetch(blobUrl);
      const blob = await resp.blob();
      const mimeType =
        container === 'webm' || fileName.toLowerCase().endsWith('.webm')
          ? 'video/webm'
          : 'video/mp4';
      const file = new File([blob], fileName, { type: mimeType });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard anchor download
    }
  }

  triggerDownload(blobUrl, fileName);
  return 'downloaded';
}
