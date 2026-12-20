import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Film, X } from 'lucide-react';
import {
  ASPECT_RATIOS,
  RESOLUTION_OPTIONS,
  formatBytes,
  formatTimecode,
  getExportDimensions,
} from '../constants/presets';
import { probeExportCapabilities, saveOrShareVideo } from '../engine/videoExporter';
import {
  AspectRatioId,
  ExportCapabilityReport,
  ExportProgressState,
  ExportSettings,
  ResolutionId,
  SceneItem,
} from '../types/studio';

interface ExportPanelProps {
  projectName: string;
  scenes: SceneItem[];
  activeScene: SceneItem;
  settings: ExportSettings;
  progress: ExportProgressState;
  onUpdateSettings: (patch: Partial<ExportSettings>) => void;
  onExportFull: () => void;
  onExportActiveScene: () => void;
  onCancelExport: () => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  projectName,
  scenes,
  activeScene,
  settings,
  progress,
  onUpdateSettings,
  onExportFull,
  onExportActiveScene,
  onCancelExport,
}) => {
  const [cap, setCap] = useState<ExportCapabilityReport | null>(null);
  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration), 0);
  const reqDims = getExportDimensions(settings.resolution, settings.aspectRatio);

  const isBusy =
    progress.phase === 'preparing' ||
    progress.phase === 'audio' ||
    progress.phase === 'encoding' ||
    progress.phase === 'muxing';

  useEffect(() => {
    let active = true;
    void probeExportCapabilities(settings, totalDuration).then((res) => {
      if (active) setCap(res);
    });
    return () => {
      active = false;
    };
  }, [settings, totalDuration]);

  // Check honestly if any uploaded/starter media source has lower native resolution than requested export
  const mediaUpscaleSources = scenes.filter(
    (s) =>
      s.mediaType !== 'procedural' &&
      s.mediaNaturalWidth &&
      s.mediaNaturalHeight &&
      (s.mediaNaturalWidth < reqDims.width || s.mediaNaturalHeight < reqDims.height)
  );

  const handleResolutionChange = (resId: ResolutionId) => {
    const def = RESOLUTION_OPTIONS.find((r) => r.id === resId);
    onUpdateSettings({
      resolution: resId,
      bitrateMbps: def ? def.recommendedBitrateMbps : settings.bitrateMbps,
    });
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Resolution Picker */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Resolution</span>
        <div className="grid grid-cols-3 gap-2">
          {RESOLUTION_OPTIONS.map((res) => {
            const active = settings.resolution === res.id;
            const d = getExportDimensions(res.id, settings.aspectRatio);
            return (
              <button
                key={res.id}
                type="button"
                disabled={isBusy}
                onClick={() => handleResolutionChange(res.id)}
                className={`flex min-h-[54px] flex-col items-center justify-center rounded-lg border px-2 text-center transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'border-[#f5b942] bg-[#142038] text-[#fcd378]'
                    : 'border-[#1d2942] bg-[#080d18] text-[#cbd5e1] hover:border-[#2c3f63]'
                }`}
              >
                <span className="text-xs font-semibold whitespace-nowrap">{res.label}</span>
                <span className="font-mono text-[10px] tabular-nums text-[#94a3b8]">
                  {d.width}×{d.height}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Aspect Ratio Picker */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Aspect ratio</span>
        <div className="grid grid-cols-3 gap-2">
          {ASPECT_RATIOS.map((ar) => {
            const active = settings.aspectRatio === ar.id;
            return (
              <button
                key={ar.id}
                type="button"
                disabled={isBusy}
                onClick={() => onUpdateSettings({ aspectRatio: ar.id as AspectRatioId })}
                className={`flex min-h-[44px] items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'border-[#f5b942] bg-[#142038] text-[#fcd378]'
                    : 'border-[#1d2942] bg-[#080d18] text-[#cbd5e1] hover:border-[#2c3f63]'
                }`}
              >
                {ar.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Frame Rate & Quality */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Frame rate</span>
          <select
            disabled={isBusy}
            value={settings.fps}
            onChange={(e) => onUpdateSettings({ fps: Number(e.target.value) as 24 | 30 | 60 })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 font-mono text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value={24} className="bg-[#0b111e]">24 fps (Cinema)</option>
            <option value={30} className="bg-[#0b111e]">30 fps (Standard)</option>
            <option value={60} className="bg-[#0b111e]">60 fps (Smooth)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
            <span>Bitrate</span>
            <span className="font-mono tabular-nums text-[#f5b942]">{settings.bitrateMbps} Mbps</span>
          </div>
          <input
            type="range"
            disabled={isBusy}
            min={3}
            max={35}
            step={1}
            value={settings.bitrateMbps}
            onChange={(e) => onUpdateSettings({ bitrateMbps: Number(e.target.value) })}
            className="mt-2.5"
          />
        </label>
      </div>

      {/* Export toggles */}
      <div className="flex flex-col gap-2">
        <label className="flex min-h-[44px] items-center justify-between rounded-lg border border-[#1d2942] bg-[#080d18] px-3 cursor-pointer">
          <span className="text-xs font-medium text-[#f1f5fb]">Burn captions into exported video</span>
          <input
            type="checkbox"
            disabled={isBusy}
            checked={settings.includeCaptions}
            onChange={(e) => onUpdateSettings({ includeCaptions: e.target.checked })}
            className="h-4 w-4 accent-[#f5b942]"
          />
        </label>
        <label className="flex min-h-[44px] items-center justify-between rounded-lg border border-[#1d2942] bg-[#080d18] px-3 cursor-pointer">
          <span className="text-xs font-medium text-[#f1f5fb]">Include ambient soundscape track</span>
          <input
            type="checkbox"
            disabled={isBusy}
            checked={settings.includeAmbient}
            onChange={(e) => onUpdateSettings({ includeAmbient: e.target.checked })}
            className="h-4 w-4 accent-[#f5b942]"
          />
        </label>
      </div>

      {/* Honest Device Capability & Output Spec Readout */}
      <div className="flex flex-col gap-2 rounded-lg border border-[#1d2942] bg-[#080d18] p-3 text-xs">
        <div className="flex items-center justify-between text-[#cbd5e1]">
          <span className="font-semibold text-[#f1f5fb]">Actual output summary</span>
          <span className="font-mono tabular-nums text-[#f5b942]">
            {cap ? `${cap.actualWidth}×${cap.actualHeight}` : `${reqDims.width}×${reqDims.height}`}
          </span>
        </div>

        <div className="space-y-1 text-[11px] text-[#94a3b8]">
          <div className="flex items-center justify-between gap-2">
            <span>Container</span>
            <span className="font-mono text-[#e2e8f0] uppercase">{cap?.container ?? 'checking…'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Video codec</span>
            <span className="font-mono text-[#e2e8f0] truncate max-w-[190px]">{cap?.videoCodecLabel ?? 'Probing…'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Audio codec</span>
            <span className="font-mono text-[#e2e8f0] truncate max-w-[190px]">{cap?.audioCodecLabel ?? 'Probing…'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Total duration</span>
            <span className="font-mono tabular-nums text-[#e2e8f0]">{formatTimecode(totalDuration)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Est. file size</span>
            <span className="font-mono tabular-nums text-[#e2e8f0]">
              ~{Math.max(0.2, ((settings.bitrateMbps + 0.128) * totalDuration) / 8).toFixed(1)} MB
            </span>
          </div>
        </div>

        {/* Truthful upscaling disclosure */}
        {mediaUpscaleSources.length > 0 && (
          <div className="mt-1 flex items-start gap-2 border-t border-[#1d2942] pt-2 text-[11px] text-[#fcd378]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {mediaUpscaleSources.length === 1 ? '1 scene uses' : `${mediaUpscaleSources.length} scenes use`} source media smaller than {reqDims.width}×{reqDims.height}. Vector overlays and text render natively, but embedded photos/video are upscaled — not native {settings.resolution.toUpperCase()}.
            </span>
          </div>
        )}

        {cap && cap.notes.length > 0 && (
          <ul className="mt-1 space-y-1 border-t border-[#1d2942] pt-2 text-[11px] text-[#94a3b8]">
            {cap.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Primary Export Actions */}
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          disabled={isBusy || cap?.method === 'unsupported'}
          onClick={onExportFull}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#f5b942] px-4 text-sm font-semibold text-[#060911] hover:bg-[#fcd378] transition-colors cursor-pointer disabled:opacity-45"
        >
          <Film className="w-4 h-4" />
          <span>Export Full Documentary ({scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'})</span>
        </button>

        <button
          type="button"
          disabled={isBusy || cap?.method === 'unsupported'}
          onClick={onExportActiveScene}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#1d2942] bg-[#111a2d] px-4 text-xs font-semibold text-[#f1f5fb] hover:border-[#f5b942]/60 transition-colors cursor-pointer disabled:opacity-45"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Active Scene Only ({activeScene.title})</span>
        </button>
      </div>

      {/* Live Progress / Result */}
      {progress.phase !== 'idle' && (
        <div
          className={`flex flex-col gap-2.5 rounded-lg border p-3.5 text-xs ${
            progress.phase === 'error'
              ? 'border-red-500/40 bg-red-950/30 text-red-100'
              : progress.phase === 'done'
              ? 'border-[#f5b942]/60 bg-[#142038] text-[#f1f5fb]'
              : 'border-[#1d2942] bg-[#080d18] text-[#f1f5fb]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold truncate flex items-center gap-1.5">
              {progress.phase === 'done' && <CheckCircle2 className="w-4 h-4 text-[#f5b942] shrink-0" />}
              <span className="truncate">{progress.message}</span>
            </span>
            {isBusy && (
              <button
                type="button"
                onClick={onCancelExport}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#fcd378] hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {isBusy && (
            <>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1d2942]">
                <div
                  className="h-full bg-gradient-to-r from-[#ea7c1e] to-[#f5b942] transition-all duration-150"
                  style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#94a3b8]">
                <span>{progress.percent}% · {progress.currentFrame}/{progress.totalFrames} frames</span>
                <span>{progress.etaSeconds !== null ? `ETA ${Math.ceil(progress.etaSeconds)}s` : 'Working…'}</span>
              </div>
            </>
          )}

          {progress.phase === 'done' && progress.outputBlobUrl && progress.outputFileName && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[#94a3b8]">
                <span>{progress.actualResolution}</span>
                <span aria-hidden="true">·</span>
                <span>{progress.actualCodec}</span>
                {progress.outputSizeBytes && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(progress.outputSizeBytes)}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  void saveOrShareVideo(
                    progress.outputBlobUrl!,
                    progress.outputFileName!,
                    progress.container
                  )
                }
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#f5b942] text-xs font-semibold text-[#060911] hover:bg-[#fcd378] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Save / Download ({progress.outputFileName})</span>
              </button>
            </div>
          )}

          {progress.phase === 'error' && progress.error && (
            <p className="text-[11px] text-red-200">{progress.error}</p>
          )}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-[#64748b]">
        Free-first local rendering: exports run inside your browser using WebCodecs / MediaRecorder for <strong className="text-[#94a3b8]">{projectName}</strong>. No subscriptions, watermarks, or daily export caps imposed by this app.
      </p>
    </div>
  );
};
