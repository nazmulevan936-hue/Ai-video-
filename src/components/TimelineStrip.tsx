import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  Mic,
} from 'lucide-react';
import { formatTimecode, getStyleDefinition } from '../constants/presets';
import { SceneItem } from '../types/studio';

interface TimelineStripProps {
  scenes: SceneItem[];
  activeSceneId: string;
  currentTime: number;
  onSelectScene: (id: string, jumpToStart?: boolean) => void;
  onAddScene: () => void;
  onDuplicateScene: (id: string) => void;
  onDeleteScene: (id: string) => void;
  onRegenerateScene: (id: string) => void;
  onMoveScene: (id: string, dir: -1 | 1) => void;
  onExportSingleScene: (scene: SceneItem) => void;
}

export const TimelineStrip: React.FC<TimelineStripProps> = ({
  scenes,
  activeSceneId,
  currentTime,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onRegenerateScene,
  onMoveScene,
  onExportSingleScene,
}) => {
  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration), 0);
  let cursor = 0;

  return (
    <section
      aria-label="Scene timeline"
      className="flex flex-col gap-3 rounded-xl border border-[#1d2942] bg-[#0b111e] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <h2 className="font-display font-semibold text-[#f1f5fb]">Timeline</h2>
          <span aria-hidden="true" className="text-[#475569]">·</span>
          <span className="font-mono tabular-nums text-[#94a3b8]">
            {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
          </span>
          <span aria-hidden="true" className="text-[#475569]">·</span>
          <span className="font-mono tabular-nums text-[#94a3b8]">
            {formatTimecode(totalDuration)}
          </span>
        </div>

        <button
          type="button"
          onClick={onAddScene}
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#f5b942]/40 bg-[#f5b942]/10 px-3 text-xs font-medium text-[#fcd378] hover:bg-[#f5b942]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Scene</span>
        </button>
      </div>

      {/* Horizontal scrollable scene track */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {scenes.map((scene, idx) => {
          const start = cursor;
          const dur = Math.max(0.5, scene.duration);
          cursor += dur;
          const isSelected = scene.id === activeSceneId;
          const isPlayheadInside = currentTime >= start && currentTime < start + dur;
          const styleDef = getStyleDefinition(scene.style);
          const hasAudioBlob = Boolean(scene.voice.audioBlobKey);

          return (
            <div
              key={scene.id}
              onClick={() => onSelectScene(scene.id, true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectScene(scene.id, true);
                }
              }}
              className={`group flex min-w-[205px] max-w-[240px] shrink-0 flex-col gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#f5b942] bg-[#131e33]'
                  : 'border-[#1d2942] bg-[#080d18] hover:border-[#2e4063]'
              }`}
            >
              {/* Scene color strip header + timing */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] tabular-nums text-[#f5b942]">
                  {String(idx + 1).padStart(2, '0')} · {formatTimecode(start)}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#94a3b8]">
                  {dur.toFixed(1)}s
                </span>
              </div>

              {/* Visual style thumbnail swatch bar */}
              <div
                className="relative h-10 w-full overflow-hidden rounded-md border border-white/5"
                style={{
                  background: `linear-gradient(135deg, ${styleDef.swatches[0]} 0%, ${styleDef.swatches[1]} 65%, ${styleDef.swatches[2]} 100%)`,
                }}
              >
                {scene.mediaUrl && (
                  <img
                    src={scene.mediaUrl}
                    alt={scene.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-85"
                  />
                )}
                {isPlayheadInside && (
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-[#fcd378]"
                    style={{ left: `${Math.min(100, Math.max(0, ((currentTime - start) / dur) * 100))}%` }}
                  />
                )}
                {hasAudioBlob && (
                  <span
                    title="Scene has recorded/uploaded audio"
                    className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded bg-black/75 text-[#fcd378]"
                  >
                    <Mic className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#f1f5fb]">
                  {scene.title || `Scene ${idx + 1}`}
                </div>
                <div className="truncate text-[11px] text-[#94a3b8]">
                  {styleDef.name}
                </div>
              </div>

              {/* Quick scene actions */}
              <div
                className="flex items-center justify-between border-t border-[#1d2942] pt-2"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveScene(scene.id, -1)}
                    title="Move scene left"
                    aria-label="Move scene left"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === scenes.length - 1}
                    onClick={() => onMoveScene(scene.id, 1)}
                    title="Move scene right"
                    aria-label="Move scene right"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onRegenerateScene(scene.id)}
                    title="Regenerate procedural variation"
                    aria-label="Regenerate scene"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-[#fcd378] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateScene(scene.id)}
                    title="Duplicate scene"
                    aria-label="Duplicate scene"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportSingleScene(scene)}
                    title="Download this scene MP4"
                    aria-label="Download scene MP4"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-[#f5b942] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={scenes.length <= 1}
                    onClick={() => onDeleteScene(scene.id)}
                    title="Delete scene"
                    aria-label="Delete scene"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-red-500/20 hover:text-red-400 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
