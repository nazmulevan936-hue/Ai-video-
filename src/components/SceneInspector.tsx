import React, { useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, RefreshCw, Trash2, Upload, Wand2 } from 'lucide-react';
import {
  BUILTIN_ASSETS,
  VISUAL_STYLES,
  detectMotionDirectives,
} from '../constants/presets';
import { estimateSpeechDurationSeconds } from '../engine/voiceEngine';
import { deleteMediaBlob, saveMediaBlob } from '../storage/projectStore';
import { SceneItem, VisualStyleId } from '../types/studio';

interface SceneInspectorProps {
  scene: SceneItem;
  sceneIndex: number;
  onUpdateScene: (patch: Partial<SceneItem>) => void;
  onRegenerateSeed: () => void;
}

export const SceneInspector: React.FC<SceneInspectorProps> = ({
  scene,
  sceneIndex,
  onUpdateScene,
  onRegenerateSeed,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const detectedDirectives = useMemo(
    () => detectMotionDirectives(scene.motionEdit),
    [scene.motionEdit]
  );

  const suggestedDur = useMemo(
    () => estimateSpeechDurationSeconds(scene.voiceover, scene.voice.speed),
    [scene.voiceover, scene.voice.speed]
  );

  const handleStyleSelect = (styleId: VisualStyleId) => {
    onUpdateScene({ style: styleId });
  };

  const handleApplyDirectives = () => {
    let nextAnim = { ...scene.animation };
    for (const d of detectedDirectives) {
      nextAnim = { ...nextAnim, ...d.patch };
    }
    onUpdateScene({ animation: nextAnim });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) return;

    const key = `media_${scene.id}_${Date.now()}`;
    setMediaError(null);
    try {
      await saveMediaBlob(key, file);
    } catch {
      setMediaError('Local browser storage is full. Try deleting unused media or using a smaller file.');
      return;
    }

    // Measure native pixel dimensions for honest 4K/upscaling reporting
    let naturalW = 0;
    let naturalH = 0;
    const objUrl = URL.createObjectURL(file);
    try {
      if (isImage) {
        await new Promise<void>((res) => {
          const img = new Image();
          img.onload = () => {
            naturalW = img.naturalWidth;
            naturalH = img.naturalHeight;
            res();
          };
          img.onerror = () => res();
          img.src = objUrl;
        });
      } else {
        await new Promise<void>((res) => {
          const vid = document.createElement('video');
          vid.preload = 'metadata';
          vid.onloadedmetadata = () => {
            naturalW = vid.videoWidth;
            naturalH = vid.videoHeight;
            res();
          };
          vid.onerror = () => res();
          vid.src = objUrl;
        });
      }
    } finally {
      URL.revokeObjectURL(objUrl);
    }

    if (scene.mediaBlobKey) {
      void deleteMediaBlob(scene.mediaBlobKey);
    }

    onUpdateScene({
      mediaType: isVideo ? 'video' : 'image',
      mediaBlobKey: key,
      mediaUrl: undefined,
      mediaFileName: file.name,
      mediaNaturalWidth: naturalW || undefined,
      mediaNaturalHeight: naturalH || undefined,
    });
  };

  const handleUseProcedural = () => {
    if (scene.mediaBlobKey) {
      void deleteMediaBlob(scene.mediaBlobKey);
    }
    onUpdateScene({
      mediaType: 'procedural',
      mediaBlobKey: undefined,
      mediaUrl: undefined,
      mediaFileName: undefined,
      mediaNaturalWidth: undefined,
      mediaNaturalHeight: undefined,
    });
  };

  const handleUseBuiltin = (url: string, label: string) => {
    if (scene.mediaBlobKey) {
      void deleteMediaBlob(scene.mediaBlobKey);
    }
    onUpdateScene({
      mediaType: 'image',
      mediaBlobKey: undefined,
      mediaUrl: url,
      mediaFileName: label,
      mediaNaturalWidth: 1376,
      mediaNaturalHeight: 768,
    });
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Scene Title + Duration quick row */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Scene {sceneIndex + 1} title</span>
          <input
            type="text"
            value={scene.title}
            onChange={(e) => onUpdateScene({ title: e.target.value })}
            placeholder="Scene title"
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Duration (s)</span>
          <input
            type="number"
            min={2}
            max={180}
            step={0.5}
            value={scene.duration}
            onChange={(e) => {
              const v = Math.max(2, Math.min(180, Number(e.target.value) || 2));
              onUpdateScene({ duration: v });
            }}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 font-mono text-sm tabular-nums text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          />
        </label>
      </div>

      {/* 1. VOICEOVER */}
      <label className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Voiceover</span>
          {scene.voiceover.trim().length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateScene({ duration: suggestedDur })}
              className="text-[11px] text-[#94a3b8] hover:text-[#fcd378] transition-colors cursor-pointer"
            >
              Match duration (~{suggestedDur}s)
            </button>
          )}
        </div>
        <textarea
          rows={3}
          value={scene.voiceover}
          onChange={(e) => onUpdateScene({ voiceover: e.target.value })}
          placeholder="Enter exact narration for this scene. Nothing extra is added."
          className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y"
        />
      </label>

      {/* 2. AI VISUAL PROMPT */}
      <label className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Visual prompt</span>
          <button
            type="button"
            onClick={onRegenerateSeed}
            className="flex items-center gap-1 text-[11px] text-[#94a3b8] hover:text-[#fcd378] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>New variation</span>
          </button>
        </div>
        <textarea
          rows={3}
          value={scene.visualPrompt}
          onChange={(e) => onUpdateScene({ visualPrompt: e.target.value })}
          placeholder="Describe mountains, ocean, city, forest, desert, space, ancient temple, sunset, or night scene..."
          className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y"
        />
        <span className="text-[11px] text-[#64748b]">
          Rendered locally with our procedural canvas engine (free, no paid API called). Keywords shape sky, terrain, and lighting.
        </span>
      </label>

      {/* 3. MOTION / EDIT */}
      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Motion / Edit</span>
          <textarea
            rows={2}
            value={scene.motionEdit}
            onChange={(e) => onUpdateScene({ motionEdit: e.target.value })}
            placeholder="Describe animation, camera movement, transitions, and effects (e.g., slow zoom in, pan right, snow, fade)..."
            className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y"
          />
        </label>
        {detectedDirectives.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1d2942] bg-[#0e1728] px-3 py-2">
            <span className="text-[11px] text-[#cbd5e1] truncate">
              Detected: {detectedDirectives.map((d) => d.label).join(' · ')}
            </span>
            <button
              type="button"
              onClick={handleApplyDirectives}
              className="flex min-h-[32px] items-center gap-1 rounded-md bg-[#f5b942]/15 px-2.5 text-[11px] font-medium text-[#fcd378] hover:bg-[#f5b942]/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              <span>Apply to scene</span>
            </button>
          </div>
        )}
      </div>

      {/* Scene Background Media Layer (Free local photo/video upload or procedural) */}
      <div className="flex flex-col gap-2.5 border-t border-[#1d2942] pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#f1f5fb]">Scene visual source</span>
          <span className="text-[11px] text-[#94a3b8]">
            {scene.mediaType === 'procedural'
              ? 'Procedural vector'
              : scene.mediaNaturalWidth
              ? `${scene.mediaNaturalWidth}×${scene.mediaNaturalHeight}`
              : scene.mediaType}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => void handleFileUpload(e)}
        />

        {mediaError && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
            {mediaError}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] px-3 text-xs font-medium text-[#f1f5fb] hover:border-[#f5b942]/60 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Media</span>
          </button>
          <button
            type="button"
            onClick={handleUseProcedural}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
              scene.mediaType === 'procedural'
                ? 'border-[#f5b942] bg-[#f5b942]/12 text-[#fcd378]'
                : 'border-[#1d2942] bg-[#080d18] text-[#cbd5e1] hover:border-[#2e4063]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Procedural</span>
          </button>
        </div>

        {/* Built-in local backdrop options */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleUseBuiltin(BUILTIN_ASSETS.andesPeaks, 'andes_golden_peaks.jpg')}
            className={`relative h-14 overflow-hidden rounded-lg border text-left cursor-pointer ${
              scene.mediaUrl === BUILTIN_ASSETS.andesPeaks ? 'border-[#f5b942]' : 'border-[#1d2942]'
            }`}
          >
            <img
              src={BUILTIN_ASSETS.andesPeaks}
              alt="Andes peaks backdrop"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1 text-[11px] font-medium text-white">
              Andes Peaks
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleUseBuiltin(BUILTIN_ASSETS.stoneCitadel, 'ancient_stone_citadel.jpg')}
            className={`relative h-14 overflow-hidden rounded-lg border text-left cursor-pointer ${
              scene.mediaUrl === BUILTIN_ASSETS.stoneCitadel ? 'border-[#f5b942]' : 'border-[#1d2942]'
            }`}
          >
            <img
              src={BUILTIN_ASSETS.stoneCitadel}
              alt="Stone citadel backdrop"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1 text-[11px] font-medium text-white">
              Stone Citadel
            </span>
          </button>
        </div>

        {scene.mediaFileName && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
            <span className="truncate">Active: {scene.mediaFileName}</span>
            <button
              type="button"
              onClick={handleUseProcedural}
              className="flex items-center gap-1 text-red-300 hover:text-red-200 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {/* VISUAL STYLES (All 11 styles) */}
      <div className="flex flex-col gap-2.5 border-t border-[#1d2942] pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#f1f5fb]">Visual style</span>
          <span className="text-[11px] text-[#94a3b8]">11 styles</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
          {VISUAL_STYLES.map((style) => {
            const active = scene.style === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => handleStyleSelect(style.id)}
                className={`flex min-h-[54px] items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#f5b942] bg-[#142038]'
                    : 'border-[#1d2942] bg-[#080d18] hover:border-[#2c3f63]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-7 w-7 shrink-0 rounded-md border border-white/10"
                  style={{
                    background: `linear-gradient(135deg, ${style.swatches[0]} 0%, ${style.swatches[1]} 58%, ${style.swatches[2]} 100%)`,
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-xs font-semibold ${active ? 'text-[#fcd378]' : 'text-[#f1f5fb]'}`}>
                    {style.name}
                  </span>
                  <span className="block truncate text-[10px] text-[#94a3b8]">
                    {style.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {scene.style === 'realistic-human' && (
          <p className="text-[11px] leading-relaxed text-[#94a3b8]">
            Note: In free local mode, Realistic Human uses stylized lighting and film grain. Upload a real photo or clip above for photorealistic subjects.
          </p>
        )}

        {/* Custom Style controls */}
        {scene.style === 'custom' && (
          <div className="mt-1 flex flex-col gap-3 rounded-lg border border-[#1d2942] bg-[#080d18] p-3">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['skyTop', 'Sky Top'],
                  ['skyBottom', 'Sky Horizon'],
                  ['primary', 'Primary'],
                  ['secondary', 'Secondary'],
                  ['accent', 'Accent'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 text-[11px] text-[#cbd5e1]">
                  <span>{label}</span>
                  <input
                    type="color"
                    value={scene.customStyle[key]}
                    onChange={(e) =>
                      onUpdateScene({
                        customStyle: { ...scene.customStyle, [key]: e.target.value },
                      })
                    }
                    className="h-9 w-full cursor-pointer rounded border border-[#1d2942] bg-transparent p-0.5"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-[11px] text-[#cbd5e1]">
              <label className="flex flex-col gap-1">
                <span>Film grain ({Math.round(scene.customStyle.grain * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={scene.customStyle.grain}
                  onChange={(e) =>
                    onUpdateScene({
                      customStyle: { ...scene.customStyle, grain: Number(e.target.value) },
                    })
                  }
                />
              </label>
              <label className="flex flex-col gap-1">
                <span>Vignette ({Math.round(scene.customStyle.vignette * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={scene.customStyle.vignette}
                  onChange={(e) =>
                    onUpdateScene({
                      customStyle: { ...scene.customStyle, vignette: Number(e.target.value) },
                    })
                  }
                />
              </label>
            </div>

            <div className="flex items-center gap-4 text-xs text-[#cbd5e1]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scene.customStyle.outline}
                  onChange={(e) =>
                    onUpdateScene({
                      customStyle: { ...scene.customStyle, outline: e.target.checked },
                    })
                  }
                />
                <span>Bold outlines</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scene.customStyle.letterbox}
                  onChange={(e) =>
                    onUpdateScene({
                      customStyle: { ...scene.customStyle, letterbox: e.target.checked },
                    })
                  }
                />
                <span>Cinema bars</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
