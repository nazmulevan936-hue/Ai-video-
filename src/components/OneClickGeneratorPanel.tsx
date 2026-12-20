import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  AMBIENT_BED_OPTIONS,
  ASPECT_RATIOS,
  RESOLUTION_OPTIONS,
  SOUND_EFFECT_OPTIONS,
  VISUAL_STYLES,
  VOICE_PROFILES,
  formatBytes,
  getExportDimensions,
  makeSceneId,
} from '../constants/presets';
import {
  generateNarrationWav,
  planSceneFromInputs,
  estimateSpeechDurationSeconds,
  speakPreview,
  stopSpeaking,
} from '../engine/voiceEngine';
import { saveMediaBlob } from '../storage/projectStore';
import {
  AmbientBedId,
  AspectRatioId,
  ExportProgressState,
  ExportSettings,
  ResolutionId,
  SceneItem,
  SoundEffectId,
  VisualStyleId,
  VoiceProfileId,
} from '../types/studio';
import { saveOrShareVideo } from '../engine/videoExporter';

interface OneClickGeneratorPanelProps {
  activeScene: SceneItem;
  exportSettings: ExportSettings;
  exportProgress: ExportProgressState;
  onUpdateExportSettings: (patch: Partial<ExportSettings>) => void;
  onApplyGeneratedScene: (scene: SceneItem, mode: 'replace' | 'append') => void;
  onRenderSceneToMP4: (scene: SceneItem) => Promise<'done' | 'cancelled' | 'error'>;
  onExportFullProject: () => void;
  onCancelExport: () => void;
}

const SAMPLE_PRESET = {
  voiceover:
    'High above the clouds, morning sunlight ignites the granite ridges of the Andes while ancient trails wind silently through the mist.',
  visualPrompt:
    'Cinematic documentary wide view of snow-capped Andes mountains at sunrise, golden amber rays piercing swirling clouds, deep navy shadows.',
  motionEdit:
    'Slow camera zoom in, gentle pan right, drifting mountain mist particles, soaring condor birds, fade transition.',
};

const BENGALI_SAMPLE_PRESET = {
  voiceover:
    'মেঘের অনেক ওপরে ভোরের সোনালি আলো আন্দিজ পর্বতের পাথুরে চূড়াগুলোকে রাঙিয়ে তুলছে, আর প্রাচীন পথটি নীরবে কুয়াশার ভেতর দিয়ে এগিয়ে চলেছে।',
  visualPrompt:
    'Cinematic documentary view of snow-capped mountains at golden sunrise, drifting mist clouds, warm amber light over deep navy ridges.',
  motionEdit:
    'Slow camera zoom in, gentle pan right, drifting mist particles, soaring birds, smooth fade transition.',
};

type PipelineStage =
  | 'idle'
  | 'planning'
  | 'tts'
  | 'saving'
  | 'rendering'
  | 'done'
  | 'error';

export const OneClickGeneratorPanel: React.FC<OneClickGeneratorPanelProps> = ({
  activeScene,
  exportSettings,
  exportProgress,
  onUpdateExportSettings,
  onApplyGeneratedScene,
  onRenderSceneToMP4,
  onExportFullProject,
  onCancelExport,
}) => {
  const [voiceover, setVoiceover] = useState(activeScene.voiceover || '');
  const [visualPrompt, setVisualPrompt] = useState(activeScene.visualPrompt || '');
  const [motionEdit, setMotionEdit] = useState(activeScene.motionEdit || '');

  const [voiceProfile, setVoiceProfile] = useState<VoiceProfileId>(activeScene.voice.profile);
  const [language, setLanguage] = useState(activeScene.voice.language || 'en-US');
  const [styleOverride, setStyleOverride] = useState<'auto' | VisualStyleId>('auto');
  const [ambientBed, setAmbientBed] = useState<AmbientBedId>(activeScene.voice.ambientBed || 'epic-horizon');
  const [soundEffect, setSoundEffect] = useState<SoundEffectId>(activeScene.voice.soundEffect || 'whoosh');
  const [targetMode, setTargetMode] = useState<'replace' | 'append'>('append');

  const [isAuditioning, setIsAuditioning] = useState(false);
  const [stage, setStage] = useState<PipelineStage>('idle');
  const [stageMessage, setStageMessage] = useState('');
  const [stageNotes, setStageNotes] = useState<string[]>([]);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [videoPlaybackError, setVideoPlaybackError] = useState<string | null>(null);
  const [lastGeneratedScene, setLastGeneratedScene] = useState<SceneItem | null>(null);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleAuditionVoice = () => {
    setPipelineError(null);
    if (isAuditioning) {
      stopSpeaking();
      setIsAuditioning(false);
      return;
    }
    const profile = VOICE_PROFILES.find((p) => p.id === voiceProfile) ?? VOICE_PROFILES[0];
    const sample =
      voiceover.trim() ||
      (language.startsWith('bn')
        ? BENGALI_SAMPLE_PRESET.voiceover
        : profile.sampleLine);
    speakPreview(
      sample,
      { ...activeScene.voice, profile: voiceProfile, language },
      () => setIsAuditioning(true),
      () => setIsAuditioning(false),
      (msg) => {
        setPipelineError(msg);
        setIsAuditioning(false);
      }
    );
  };

  const isExportBusy =
    exportProgress.phase === 'preparing' ||
    exportProgress.phase === 'audio' ||
    exportProgress.phase === 'encoding' ||
    exportProgress.phase === 'muxing';
  const isBusy = stage === 'planning' || stage === 'tts' || stage === 'saving' || stage === 'rendering' || isExportBusy;

  const reqDims = getExportDimensions(exportSettings.resolution, exportSettings.aspectRatio);

  const handleGenerate = async (regenerateSeed = false) => {
    const vo = voiceover.trim();
    const vp = visualPrompt.trim();
    const me = motionEdit.trim();

    if (!vo && !vp && !me) {
      setPipelineError('Paste at least one input ([VOICEOVER], [AI VISUAL PROMPT], or [MOTION / EDIT]) first.');
      return;
    }

    setPipelineError(null);
    setStageNotes([]);
    const notes: string[] = [];

    try {
      // 1. Understand all 3 inputs
      setStage('planning');
      setStageMessage('1/4 · Interpreting voiceover, visual prompt & motion instructions…');
      const plan = await planSceneFromInputs(vo, vp, me);
      notes.push(
        plan.source === 'gemini-helium'
          ? `Scene plan interpreted via Gemini (${plan.style}, ${plan.zoom} zoom, ${plan.particles} particles).`
          : `Scene plan interpreted locally (${plan.style}, ${plan.zoom} zoom, ${plan.particles} particles).`
      );
      notes.push('Visual engine: procedural canvas animation (free mode — no paid AI video footage invoked).');

      // 2. Build scene object preserving exact user inputs (never adding unwanted narration)
      const sceneId = targetMode === 'replace' ? activeScene.id : makeSceneId();
      let duration = vo ? estimateSpeechDurationSeconds(vo, 1.0) : Math.max(6, activeScene.duration);
      let audioBlobKey: string | undefined;
      let audioDuration: number | undefined;
      let audioFileName: string | undefined;
      let audioMode: SceneItem['voice']['audioMode'] = 'tts-preview';

      // 3. Synthesize real narration audio WAV from exact [VOICEOVER] text
      if (vo) {
        setStage('tts');
        setStageMessage('2/4 · Generating narration audio from your exact voiceover…');
        try {
          const tts = await generateNarrationWav({
            text: vo,
            profile: voiceProfile,
            emotion: plan.emotion,
            language,
          });
          audioBlobKey = `audio_${sceneId}_${Date.now()}`;
          await saveMediaBlob(audioBlobKey, tts.blob);
          audioDuration = tts.duration || undefined;
          audioFileName = `Narration · ${tts.voiceName}`;
          audioMode = 'ai-tts';
          if (tts.duration > 1.2) {
            duration = Math.max(3, Math.ceil((tts.duration + 0.8) * 10) / 10);
          }
          notes.push(`Real WAV narration ready (${tts.voiceName}, ${tts.duration ? `${tts.duration.toFixed(1)}s` : 'synced'}) and matched to video length.`);
        } catch (ttsErr) {
          const reason = ttsErr instanceof Error ? ttsErr.message : 'TTS service unavailable.';
          notes.push(`Cloud narration unavailable (${reason}). Using ambient/SFX audio track — you can record or upload narration in the Voice tab.`);
        }
      } else {
        notes.push('No voiceover text provided — exporting ambient/SFX audio without narration.');
      }

      // 4. Construct final scene record & save into timeline
      setStage('saving');
      setStageMessage('3/4 · Configuring camera, animation, SFX & saving locally…');

      setVideoPlaybackError(null);
      const chosenStyle: VisualStyleId = styleOverride === 'auto' ? plan.style : styleOverride;

      const generatedScene: SceneItem = {
        ...activeScene,
        id: sceneId,
        title: plan.title || 'Generated Scene',
        voiceover: vo,
        visualPrompt: vp,
        motionEdit: me,
        style: chosenStyle,
        duration,
        seed: regenerateSeed
          ? Math.floor(Math.random() * 1000000)
          : targetMode === 'replace'
          ? activeScene.seed
          : Math.floor(Math.random() * 1000000),
        animation: {
          zoom: plan.zoom,
          pan: plan.pan,
          tilt: plan.tilt,
          character: plan.character,
          walking: plan.walking,
          objectMotion: plan.objectMotion,
          animatedText: plan.animatedText,
          titleText: plan.title,
          mapAnimation: plan.mapAnimation,
          particles: plan.particles,
          transitionIn: plan.transitionIn,
          transitionDuration: 0.9,
        },
        voice: {
          ...activeScene.voice,
          profile: voiceProfile,
          language,
          emotion: plan.emotion,
          ambientBed: ambientBed || plan.ambientBed,
          ambientVolume: ambientBed === 'none' ? 0 : 0.28,
          soundEffect: soundEffect || plan.soundEffect,
          soundEffectVolume: soundEffect === 'none' ? 0 : 0.36,
          audioMode,
          audioBlobKey,
          audioDuration,
          audioFileName,
          audioVolume: 1.0,
        },
        // Keep user's uploaded media when replacing, otherwise use clean procedural matching the exact visual prompt
        mediaType: targetMode === 'replace' ? activeScene.mediaType : 'procedural',
        mediaUrl: targetMode === 'replace' ? activeScene.mediaUrl : undefined,
        mediaBlobKey: targetMode === 'replace' ? activeScene.mediaBlobKey : undefined,
        mediaFileName: targetMode === 'replace' ? activeScene.mediaFileName : undefined,
        showCaptions: Boolean(vo),
        updatedAt: Date.now(),
      };

      setStageNotes(notes);
      setLastGeneratedScene(generatedScene);
      onApplyGeneratedScene(generatedScene, targetMode);

      // 5. Render actual MP4 with synced narration, SFX & music
      setStage('rendering');
      setStageMessage(`4/4 · Rendering real ${reqDims.width}×${reqDims.height} video file with audio…`);
      const exportResult = await onRenderSceneToMP4(generatedScene);

      if (exportResult === 'done') {
        setStage('done');
        setStageMessage('Complete MP4 rendered and ready to play or download.');
      } else if (exportResult === 'cancelled') {
        setStage('idle');
        setStageMessage('Export cancelled before video file finished.');
      } else {
        setStage('error');
        setPipelineError('Video export did not complete. Check the status details or try 720p HD on mobile devices.');
      }
    } catch (err) {
      setStage('error');
      setPipelineError(err instanceof Error ? err.message : 'Generation failed.');
    }
  };

  const mp4Ready = exportProgress.phase === 'done' && Boolean(exportProgress.outputBlobUrl);

  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#f1f5fb]">One-Click Video Generator</h2>
          <p className="text-[11px] text-[#94a3b8]">
            Paste your 3 prompts to plan, voice, animate & render a real MP4.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setVoiceover(SAMPLE_PRESET.voiceover);
              setVisualPrompt(SAMPLE_PRESET.visualPrompt);
              setMotionEdit(SAMPLE_PRESET.motionEdit);
              setLanguage('en-US');
            }}
            className="text-[11px] font-medium text-[#fcd378] hover:text-[#f5b942] whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            English sample
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setVoiceover(BENGALI_SAMPLE_PRESET.voiceover);
              setVisualPrompt(BENGALI_SAMPLE_PRESET.visualPrompt);
              setMotionEdit(BENGALI_SAMPLE_PRESET.motionEdit);
              setLanguage('bn-BD');
            }}
            className="text-[11px] font-medium text-[#fcd378] hover:text-[#f5b942] whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            বাংলা sample
          </button>
        </div>
      </div>

      {/* Input 1: [VOICEOVER] */}
      <label className="flex flex-col gap-1.5">
        <span className="font-mono text-[11px] font-semibold text-[#f5b942]">[VOICEOVER]</span>
        <textarea
          rows={3}
          disabled={isBusy}
          value={voiceover}
          onChange={(e) => setVoiceover(e.target.value)}
          placeholder="Paste your exact narration text. No words will be added or changed."
          className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y disabled:opacity-60"
        />
      </label>

      {/* Input 2: [AI VISUAL PROMPT] */}
      <label className="flex flex-col gap-1.5">
        <span className="font-mono text-[11px] font-semibold text-[#f5b942]">[AI VISUAL PROMPT]</span>
        <textarea
          rows={3}
          disabled={isBusy}
          value={visualPrompt}
          onChange={(e) => setVisualPrompt(e.target.value)}
          placeholder="Describe exact scenery, mood, style, lighting, characters, or landmarks..."
          className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y disabled:opacity-60"
        />
      </label>

      {/* Input 3: [MOTION / EDIT] */}
      <label className="flex flex-col gap-1.5">
        <span className="font-mono text-[11px] font-semibold text-[#f5b942]">[MOTION / EDIT]</span>
        <textarea
          rows={2}
          disabled={isBusy}
          value={motionEdit}
          onChange={(e) => setMotionEdit(e.target.value)}
          placeholder="Slow zoom in, pan right, walking character, route map, snow, fade transition..."
          className="w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2.5 text-sm leading-relaxed text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none resize-y disabled:opacity-60"
        />
      </label>

      {/* Compact generation options */}
      <div className="grid grid-cols-2 gap-2.5">
        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Visual style</span>
          <select
            disabled={isBusy}
            value={styleOverride}
            onChange={(e) => setStyleOverride(e.target.value as 'auto' | VisualStyleId)}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="auto" className="bg-[#0b111e]">Auto-detect from visual prompt</option>
            {VISUAL_STYLES.map((st) => (
              <option key={st.id} value={st.id} className="bg-[#0b111e]">
                {st.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Voice style</span>
          <select
            disabled={isBusy}
            value={voiceProfile}
            onChange={(e) => setVoiceProfile(e.target.value as VoiceProfileId)}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {VOICE_PROFILES.map((v) => (
              <option key={v.id} value={v.id} className="bg-[#0b111e]">
                {v.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Language</span>
          <select
            disabled={isBusy}
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="en-US" className="bg-[#0b111e]">English (US)</option>
            <option value="en-GB" className="bg-[#0b111e]">English (UK)</option>
            <option value="bn-BD" className="bg-[#0b111e]">Bengali (Bangladesh · বাংলা)</option>
            <option value="bn-IN" className="bg-[#0b111e]">Bengali (India · বাংলা)</option>
            <option value="hi-IN" className="bg-[#0b111e]">Hindi</option>
            <option value="es-ES" className="bg-[#0b111e]">Spanish</option>
            <option value="fr-FR" className="bg-[#0b111e]">French</option>
            <option value="de-DE" className="bg-[#0b111e]">German</option>
            <option value="pt-BR" className="bg-[#0b111e]">Portuguese</option>
            <option value="ja-JP" className="bg-[#0b111e]">Japanese</option>
            <option value="ar-SA" className="bg-[#0b111e]">Arabic</option>
          </select>
        </label>

        <button
          type="button"
          disabled={isBusy}
          onClick={handleAuditionVoice}
          className="col-span-2 flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] px-3 text-xs font-medium text-[#fcd378] hover:border-[#f5b942]/60 cursor-pointer disabled:opacity-40"
        >
          {isAuditioning ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" />
          )}
          <span>{isAuditioning ? 'Stop Voice Sample' : 'Preview Voice Style (Browser TTS)'}</span>
        </button>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Sound effects</span>
          <select
            disabled={isBusy}
            value={soundEffect}
            onChange={(e) => setSoundEffect(e.target.value as SoundEffectId)}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {SOUND_EFFECT_OPTIONS.map((s) => (
              <option key={s.id} value={s.id} className="bg-[#0b111e]">
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Background music</span>
          <select
            disabled={isBusy}
            value={ambientBed}
            onChange={(e) => setAmbientBed(e.target.value as AmbientBedId)}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {AMBIENT_BED_OPTIONS.map((m) => (
              <option key={m.id} value={m.id} className="bg-[#0b111e]">
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Resolution</span>
          <select
            disabled={isBusy}
            value={exportSettings.resolution}
            onChange={(e) => {
              const res = e.target.value as ResolutionId;
              const def = RESOLUTION_OPTIONS.find((r) => r.id === res);
              onUpdateExportSettings({
                resolution: res,
                bitrateMbps: def ? def.recommendedBitrateMbps : exportSettings.bitrateMbps,
              });
            }}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {RESOLUTION_OPTIONS.map((r) => (
              <option key={r.id} value={r.id} className="bg-[#0b111e]">
                {r.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-[#cbd5e1]">Aspect ratio</span>
          <select
            disabled={isBusy}
            value={exportSettings.aspectRatio}
            onChange={(e) => onUpdateExportSettings({ aspectRatio: e.target.value as AspectRatioId })}
            className="min-h-[42px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-2.5 text-xs text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {ASPECT_RATIOS.map((a) => (
              <option key={a.id} value={a.id} className="bg-[#0b111e]">
                {a.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Add to timeline vs replace active scene */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#080d18] p-1 border border-[#1d2942]">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setTargetMode('append')}
          className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
            targetMode === 'append' ? 'bg-[#142038] text-[#fcd378]' : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          Add as New Scene
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setTargetMode('replace')}
          className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
            targetMode === 'replace' ? 'bg-[#142038] text-[#fcd378]' : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          Update Active Scene
        </button>
      </div>

      {/* Honest Free-First Notice */}
      <p className="text-[11px] leading-relaxed text-[#94a3b8]">
        Free-first pipeline: visuals render locally using procedural canvas animation (never labeled as AI video footage). Optional paid cloud AI video/image models are never called without your explicit permission. Exports are watermark-free with no app-imposed daily limits.
      </p>

      {/* Primary Action CTA */}
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleGenerate(false)}
        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#f5b942] to-[#ea7c1e] px-4 text-sm font-bold text-[#060911] hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
      >
        {isBusy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Generating Video…</span>
          </>
        ) : (
          <>
            <Play className="w-4 h-4 fill-current" />
            <span>GENERATE VIDEO</span>
          </>
        )}
      </button>

      {pipelineError && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/35 px-3 py-2.5 text-xs text-red-200">
          {pipelineError}
        </div>
      )}

      {/* Live Generation Progress */}
      {(isBusy || stageNotes.length > 0) && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-[#1d2942] bg-[#080d18] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#fcd378] truncate">
              {isExportBusy ? exportProgress.message : stageMessage || 'Generation status'}
            </span>
            {isBusy && (
              <button
                type="button"
                onClick={onCancelExport}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#cbd5e1] hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {isExportBusy && (
            <>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1d2942]">
                <div
                  className="h-full bg-gradient-to-r from-[#ea7c1e] to-[#f5b942] transition-all duration-150"
                  style={{ width: `${Math.max(3, Math.min(100, exportProgress.percent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#94a3b8]">
                <span>
                  {exportProgress.percent}% · {exportProgress.currentFrame}/{exportProgress.totalFrames} frames
                </span>
                <span>
                  {exportProgress.etaSeconds !== null ? `ETA ${Math.ceil(exportProgress.etaSeconds)}s` : 'Working…'}
                </span>
              </div>
            </>
          )}

          {stageNotes.length > 0 && (
            <ul className="space-y-1 border-t border-[#1d2942] pt-2 text-[11px] text-[#94a3b8]">
              {stageNotes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Playable Rendered Video Result (ONLY shown once actual MP4/WebM Blob exists) */}
      {mp4Ready && exportProgress.outputBlobUrl && exportProgress.outputFileName && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#f5b942]/60 bg-[#121e33] p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#fcd378]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {exportProgress.container === 'webm'
                ? 'WebM Ready (browser fallback) — Play & Download'
                : 'MP4 Ready — Play & Download'}
            </span>
          </div>

          <video
            src={exportProgress.outputBlobUrl}
            controls
            playsInline
            preload="metadata"
            onError={() =>
              setVideoPlaybackError(
                'Inline video preview could not decode this codec on this browser. Tap Download to open the saved file directly.'
              )
            }
            className="w-full rounded-lg bg-black max-h-[260px]"
          />

          {videoPlaybackError && (
            <p className="text-[11px] text-[#fcd378]">{videoPlaybackError}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-[#cbd5e1]">
            <span>{exportProgress.actualResolution}</span>
            <span aria-hidden="true">·</span>
            <span>{exportProgress.actualCodec}</span>
            {exportProgress.outputSizeBytes && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(exportProgress.outputSizeBytes)}</span>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                void saveOrShareVideo(
                  exportProgress.outputBlobUrl!,
                  exportProgress.outputFileName!,
                  exportProgress.container
                )
              }
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#f5b942] px-2 text-xs font-semibold text-[#060911] hover:bg-[#fcd378] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Save {exportProgress.container === 'webm' ? 'WebM' : 'MP4'}
              </span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleGenerate(true)}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#080d18] text-xs font-medium text-[#f1f5fb] hover:border-[#f5b942]/60 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Regenerate</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onExportFullProject}
            className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#0b111e] text-xs font-medium text-[#fcd378] hover:border-[#f5b942]/60 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5" />
            <span>Export Complete Documentary</span>
          </button>
        </div>
      )}

      {lastGeneratedScene && !mp4Ready && !isBusy && (
        <button
          type="button"
          onClick={() => void handleGenerate(true)}
          className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] text-xs font-medium text-[#f1f5fb] hover:border-[#f5b942]/60 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry / Regenerate</span>
        </button>
      )}
    </div>
  );
};
