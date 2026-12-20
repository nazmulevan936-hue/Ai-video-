import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  Grid,
} from 'lucide-react';
import { formatTimecode, getExportDimensions, getStyleDefinition } from '../constants/presets';
import { renderSceneFrame } from '../engine/sceneRenderer';
import { getMediaBlob } from '../storage/projectStore';
import { AspectRatioId, ResolutionId, SceneItem } from '../types/studio';

interface VideoPreviewProps {
  scenes: SceneItem[];
  activeSceneIndex: number;
  currentTime: number; // global timeline seconds
  isPlaying: boolean;
  aspectRatio: AspectRatioId;
  resolution: ResolutionId;
  includeCaptions: boolean;
  speechPreviewEnabled: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onStepScene: (dir: -1 | 1) => void;
  onToggleCaptions: () => void;
  onToggleSpeechPreview: () => void;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  scenes,
  activeSceneIndex,
  currentTime,
  isPlaying,
  aspectRatio,
  resolution,
  includeCaptions,
  speechPreviewEnabled,
  onTogglePlay,
  onSeek,
  onStepScene,
  onToggleCaptions,
  onToggleSpeechPreview,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaCacheRef = useRef<Map<string, { source: CanvasImageSource; w: number; h: number; url?: string }>>(new Map());

  const [showSafeGuides, setShowSafeGuides] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mediaRevision, setMediaRevision] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const cache = mediaCacheRef.current;
    return () => {
      cache.forEach((entry) => {
        if (entry.url) {
          try {
            URL.revokeObjectURL(entry.url);
          } catch {
            // ignore
          }
        }
      });
      cache.clear();
    };
  }, []);

  const totalDuration = Math.max(0.5, scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0));

  // Locate scene & sceneTime for current global time
  let acc = 0;
  let playSceneIdx = 0;
  let sceneTime = 0;
  for (let i = 0; i < scenes.length; i++) {
    const d = Math.max(0.5, scenes[i].duration);
    if (currentTime < acc + d || i === scenes.length - 1) {
      playSceneIdx = i;
      sceneTime = Math.max(0, Math.min(d, currentTime - acc));
      break;
    }
    acc += d;
  }

  const activeScene = scenes[playSceneIdx] ?? scenes[activeSceneIndex] ?? scenes[0];
  const dims = getExportDimensions(resolution, aspectRatio);
  // Keep live preview canvas crisp & fast without consuming 4K VRAM during editing
  const previewScale = aspectRatio === '16:9' ? { w: 1280, h: 720 } : aspectRatio === '9:16' ? { w: 720, h: 1280 } : { w: 900, h: 900 };

  // Preload media assets for all scenes
  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      for (const scene of scenes) {
        const key = `${scene.id}_${scene.mediaType}_${scene.mediaBlobKey ?? ''}_${scene.mediaUrl ?? ''}`;
        if (mediaCacheRef.current.has(key)) continue;

        if (scene.mediaType === 'image') {
          if (scene.mediaBlobKey) {
            const blob = await getMediaBlob(scene.mediaBlobKey);
            if (!blob || cancelled) continue;
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => {
              if (!cancelled) {
                mediaCacheRef.current.set(key, { source: img, w: img.naturalWidth, h: img.naturalHeight, url });
                setMediaRevision((r) => r + 1);
              }
            };
            img.src = url;
          } else if (scene.mediaUrl) {
            const img = new Image();
            img.onload = () => {
              if (!cancelled) {
                mediaCacheRef.current.set(key, { source: img, w: img.naturalWidth, h: img.naturalHeight });
                setMediaRevision((r) => r + 1);
              }
            };
            img.src = scene.mediaUrl;
          }
        } else if (scene.mediaType === 'video' && scene.mediaBlobKey) {
          const blob = await getMediaBlob(scene.mediaBlobKey);
          if (!blob || cancelled) continue;
          const url = URL.createObjectURL(blob);
          const video = document.createElement('video');
          video.src = url;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.onloadedmetadata = () => {
            if (!cancelled && video.videoWidth > 0) {
              mediaCacheRef.current.set(key, { source: video, w: video.videoWidth, h: video.videoHeight, url });
              setMediaRevision((r) => r + 1);
            }
          };
        }
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [scenes]);

  // Render preview frame cleanly whenever time/scene/settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;
    if (canvas.width !== previewScale.w || canvas.height !== previewScale.h) {
      canvas.width = previewScale.w;
      canvas.height = previewScale.h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      // Render previous scene tail into hidden buffer for smooth transition preview
      let prevCanvas: HTMLCanvasElement | null = null;
      if (playSceneIdx > 0 && sceneTime < (activeScene.animation.transitionDuration || 0.7)) {
        if (!prevCanvasRef.current) {
          prevCanvasRef.current = document.createElement('canvas');
        }
        prevCanvas = prevCanvasRef.current;
        prevCanvas.width = previewScale.w;
        prevCanvas.height = previewScale.h;
        const pCtx = prevCanvas.getContext('2d');
        const prevScene = scenes[playSceneIdx - 1];
        if (pCtx && prevScene) {
          const pKey = `${prevScene.id}_${prevScene.mediaType}_${prevScene.mediaBlobKey ?? ''}_${prevScene.mediaUrl ?? ''}`;
          const pMedia = mediaCacheRef.current.get(pKey);
          renderSceneFrame({
            ctx: pCtx,
            width: previewScale.w,
            height: previewScale.h,
            scene: prevScene,
            sceneTime: prevScene.duration,
            sceneDuration: prevScene.duration,
            includeCaptions: false,
            mediaSource: pMedia?.source ?? null,
            mediaNaturalWidth: pMedia?.w,
            mediaNaturalHeight: pMedia?.h,
          });
        }
      }

      const key = `${activeScene.id}_${activeScene.mediaType}_${activeScene.mediaBlobKey ?? ''}_${activeScene.mediaUrl ?? ''}`;
      const media = mediaCacheRef.current.get(key);
      if (media?.source instanceof HTMLVideoElement) {
        const vDur = media.source.duration && Number.isFinite(media.source.duration) ? media.source.duration : 1;
        const target = sceneTime % vDur;
        if (Math.abs(media.source.currentTime - target) > 0.12) {
          media.source.currentTime = target;
        }
      }

      renderSceneFrame({
        ctx,
        width: previewScale.w,
        height: previewScale.h,
        scene: activeScene,
        sceneTime,
        sceneDuration: activeScene.duration,
        includeCaptions,
        mediaSource: media?.source ?? null,
        mediaNaturalWidth: media?.w,
        mediaNaturalHeight: media?.h,
        previousFrameCanvas: prevCanvas,
        safeGuides: showSafeGuides,
      });
      setRenderError(null);
    } catch (err) {
      console.error('Preview frame render failed:', err);
      setRenderError(err instanceof Error ? err.message : 'Unable to render preview frame on this browser.');
    }
  }, [activeScene, sceneTime, playSceneIdx, scenes, previewScale.w, previewScale.h, includeCaptions, showSafeGuides, mediaRevision]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // iPhone Safari ignores fullscreen on non-video elements gracefully
    }
  };

  if (!activeScene) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-[#1d2942] bg-[#0b111e] text-sm text-[#94a3b8]">
        Add a scene to start previewing.
      </div>
    );
  }

  const styleDef = getStyleDefinition(activeScene.style);
  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[54vh] lg:max-h-[58vh]'
      : aspectRatio === '1:1'
      ? 'aspect-square max-h-[52vh] lg:max-h-[56vh]'
      : 'aspect-video w-full max-w-4xl';

  return (
    <div ref={containerRef} className="flex flex-col gap-3">
      {/* Unboxed quiet studio readout above preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94a3b8]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-[#f1f5fb] truncate">{activeScene.title}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{styleDef.name}</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            {activeScene.mediaType === 'procedural' ? 'Procedural animation' : 'Media + animation layer'}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-[#cbd5e1] shrink-0">
          <span>{aspectRatio}</span>
          <span aria-hidden="true">·</span>
          <span>{dims.width}×{dims.height}</span>
        </div>
      </div>

      {/* Large preview stage */}
      <div className="relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-[#1d2942] bg-[#03050a] p-2 sm:p-3">
        <canvas
          ref={canvasRef}
          onClick={onTogglePlay}
          style={{
            aspectRatio:
              aspectRatio === '9:16' ? '9 / 16' : aspectRatio === '1:1' ? '1 / 1' : '16 / 9',
          }}
          className={`${aspectClass} h-auto rounded-lg object-contain shadow-2xl cursor-pointer bg-[#060911]`}
          aria-label={`Preview of ${activeScene.title}`}
        />
        {renderError && (
          <div
            role="alert"
            className="absolute inset-3 flex flex-col items-center justify-center rounded-lg border border-red-500/50 bg-[#0b111e]/95 p-4 text-center text-xs text-red-200"
          >
            <p className="font-semibold text-[#fcd378]">Preview error</p>
            <p className="mt-1 max-w-sm text-[#cbd5e1]">{renderError}</p>
          </div>
        )}
      </div>

      {/* Transport bar & scrubber */}
      <div className="flex flex-col gap-2 rounded-xl border border-[#1d2942] bg-[#0b111e] px-3 py-2.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] tabular-nums text-[#f5b942] min-w-[52px]">
            {formatTimecode(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.05}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Timeline playhead"
            className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-[#1d2942]"
          />
          <span className="font-mono text-[11px] tabular-nums text-[#94a3b8] min-w-[52px] text-right">
            {formatTimecode(totalDuration)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onStepScene(-1)}
              aria-label="Previous scene"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#cbd5e1] hover:bg-[#111a2d] hover:text-white cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
              className="flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#f5b942] px-3.5 text-xs font-semibold text-[#060911] hover:bg-[#fcd378] transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepScene(1)}
              aria-label="Next scene"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#cbd5e1] hover:bg-[#111a2d] hover:text-white cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleCaptions}
              title="Toggle captions"
              aria-label="Toggle captions"
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                includeCaptions
                  ? 'bg-[#f5b942]/15 text-[#f5b942]'
                  : 'text-[#94a3b8] hover:bg-[#111a2d] hover:text-white'
              }`}
            >
              <Subtitles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleSpeechPreview}
              title="Toggle live voiceover preview during playback"
              aria-label="Toggle live voiceover preview"
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                speechPreviewEnabled
                  ? 'bg-[#f5b942]/15 text-[#f5b942]'
                  : 'text-[#94a3b8] hover:bg-[#111a2d] hover:text-white'
              }`}
            >
              {speechPreviewEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSafeGuides((v) => !v)}
              title="Toggle title safe guides"
              aria-label="Toggle title safe guides"
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                showSafeGuides
                  ? 'bg-[#f5b942]/15 text-[#f5b942]'
                  : 'text-[#94a3b8] hover:bg-[#111a2d] hover:text-white'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title="Fullscreen preview"
              aria-label="Fullscreen preview"
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#111a2d] hover:text-white cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
