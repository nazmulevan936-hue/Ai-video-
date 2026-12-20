import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Play, Square, Trash2, Upload, Volume2, Wand2 } from 'lucide-react';
import {
  AMBIENT_BED_OPTIONS,
  EMOTION_OPTIONS,
  SOUND_EFFECT_OPTIONS,
  VOICE_PROFILES,
} from '../constants/presets';
import {
  BrowserVoiceOption,
  generateNarrationWav,
  getAvailableLanguages,
  getSupportedRecorderAudioMime,
  isSpeechSupported,
  measureAudioBlobDuration,
  speakPreview,
  stopSpeaking,
  subscribeVoicesChanged,
} from '../engine/voiceEngine';
import { deleteMediaBlob, getMediaBlob, saveMediaBlob } from '../storage/projectStore';
import { SceneItem, SceneVoiceConfig } from '../types/studio';

interface VoicePanelProps {
  scene: SceneItem;
  onUpdateScene: (patch: Partial<SceneItem>) => void;
}

export const VoicePanel: React.FC<VoicePanelProps> = ({ scene, onUpdateScene }) => {
  const [voices, setVoices] = useState<BrowserVoiceOption[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeVoicesChanged(setVoices);
    return () => {
      unsub();
      stopSpeaking();
    };
  }, []);

  // Load saved recorded/uploaded audio preview URL cleanly
  useEffect(() => {
    let url: string | null = null;
    let active = true;
    const load = async () => {
      if (!scene.voice.audioBlobKey) {
        setAudioPreviewUrl(null);
        return;
      }
      const blob = await getMediaBlob(scene.voice.audioBlobKey);
      if (!blob || !active) return;
      url = URL.createObjectURL(blob);
      setAudioPreviewUrl(url);
    };
    void load();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [scene.voice.audioBlobKey]);

  const updateVoice = (patch: Partial<SceneVoiceConfig>) => {
    onUpdateScene({ voice: { ...scene.voice, ...patch } });
  };

  const languages = getAvailableLanguages(voices);
  const filteredVoices = voices.filter(
    (v) =>
      v.lang.toLowerCase() === scene.voice.language.toLowerCase() ||
      v.lang.toLowerCase().startsWith(scene.voice.language.split('-')[0].toLowerCase())
  );

  const handlePreviewVoice = () => {
    setErrorMsg(null);
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    const profile = VOICE_PROFILES.find((p) => p.id === scene.voice.profile) ?? VOICE_PROFILES[0];
    const line = scene.voiceover.trim() || profile.sampleLine;
    speakPreview(
      line,
      scene.voice,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false),
      (msg) => {
        setErrorMsg(msg);
        setIsSpeaking(false);
      }
    );
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microphone recording is unavailable in this browser or requires HTTPS.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = getSupportedRecorderAudioMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (timerRef.current) clearInterval(timerRef.current);
        setRecordingSec(0);
        setIsRecording(false);

        const key = `audio_${scene.id}_${Date.now()}`;
        try {
          await saveMediaBlob(key, blob);
          if (scene.voice.audioBlobKey) void deleteMediaBlob(scene.voice.audioBlobKey);
          const dur = await measureAudioBlobDuration(blob);
          const nextDur = dur > 1 ? Math.ceil(dur * 10) / 10 : scene.duration;
          onUpdateScene({
            duration: Math.max(scene.duration, nextDur),
            voice: {
              ...scene.voice,
              audioBlobKey: key,
              audioDuration: dur || undefined,
              audioFileName: `Recording (${dur ? `${dur.toFixed(1)}s` : 'mic'})`,
              audioMode: 'recorded',
            },
          });
        } catch {
          setErrorMsg('Could not save recording locally (storage quota exceeded).');
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Microphone permission was denied. Allow microphone access to record narration.');
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const key = `audio_${scene.id}_${Date.now()}`;
    try {
      await saveMediaBlob(key, file);
      if (scene.voice.audioBlobKey) void deleteMediaBlob(scene.voice.audioBlobKey);
      const dur = await measureAudioBlobDuration(file);
      onUpdateScene({
        duration: dur > 1 ? Math.ceil(dur * 10) / 10 : scene.duration,
        voice: {
          ...scene.voice,
          audioBlobKey: key,
          audioDuration: dur || undefined,
          audioFileName: file.name,
          audioMode: 'uploaded',
        },
      });
    } catch {
      setErrorMsg('Failed to store audio file in local storage.');
    }
  };

  const handleClearAudio = () => {
    if (scene.voice.audioBlobKey) {
      void deleteMediaBlob(scene.voice.audioBlobKey);
    }
    updateVoice({
      audioBlobKey: undefined,
      audioDuration: undefined,
      audioFileName: undefined,
      audioMode: 'tts-preview',
    });
  };

  const handleGenerateNarrationWav = async () => {
    setErrorMsg(null);
    const text = scene.voiceover.trim();
    if (!text) {
      setErrorMsg('Enter exact voiceover text in the Scene or Generate tab first.');
      return;
    }
    setIsSynthesizing(true);
    try {
      const tts = await generateNarrationWav({
        text,
        profile: scene.voice.profile,
        emotion: scene.voice.emotion,
        language: scene.voice.language || 'en-US',
      });
      const key = `audio_${scene.id}_${Date.now()}`;
      await saveMediaBlob(key, tts.blob);
      if (scene.voice.audioBlobKey) void deleteMediaBlob(scene.voice.audioBlobKey);
      const nextDuration =
        tts.duration > 1.2 ? Math.max(3, Math.ceil((tts.duration + 0.8) * 10) / 10) : scene.duration;
      onUpdateScene({
        duration: nextDuration,
        voice: {
          ...scene.voice,
          audioBlobKey: key,
          audioDuration: tts.duration || undefined,
          audioFileName: `Narration · ${tts.voiceName}`,
          audioMode: 'ai-tts',
        },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Cloud narration is unavailable right now. You can record with your mic or upload audio.'
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  const speechOk = isSpeechSupported();

  return (
    <div className="flex flex-col gap-5 pb-6">
      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2.5 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Voice Profile Grid */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Voice profile</span>
        <div className="grid grid-cols-2 gap-2">
          {VOICE_PROFILES.map((profile) => {
            const active = scene.voice.profile === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => updateVoice({ profile: profile.id })}
                className={`flex min-h-[52px] flex-col justify-center rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#f5b942] bg-[#142038]'
                    : 'border-[#1d2942] bg-[#080d18] hover:border-[#2c3f63]'
                }`}
              >
                <span className={`text-xs font-semibold ${active ? 'text-[#fcd378]' : 'text-[#f1f5fb]'}`}>
                  {profile.name}
                </span>
                <span className="truncate text-[10px] text-[#94a3b8]">{profile.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Language + Installed Browser Voice */}
      <div className="grid grid-cols-1 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Language</span>
          <select
            value={scene.voice.language}
            onChange={(e) => updateVoice({ language: e.target.value, voiceURI: '' })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code} className="bg-[#0b111e]">
                {l.label}
              </option>
            ))}
          </select>
        </label>

        {voices.length > 0 && (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#cbd5e1]">System voice ({filteredVoices.length || voices.length} available)</span>
            <select
              value={scene.voice.voiceURI}
              onChange={(e) => updateVoice({ voiceURI: e.target.value })}
              className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
            >
              <option value="" className="bg-[#0b111e]">Auto-match profile</option>
              {(filteredVoices.length > 0 ? filteredVoices : voices).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI} className="bg-[#0b111e]">
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Speed & Emotional Expression */}
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#cbd5e1]">Speaking speed</span>
            <span className="font-mono tabular-nums text-[#f5b942]">{scene.voice.speed.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={scene.voice.speed}
            onChange={(e) => updateVoice({ speed: Number(e.target.value) })}
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Emotional expression</span>
          <div className="grid grid-cols-3 gap-2">
            {EMOTION_OPTIONS.map((em) => {
              const active = scene.voice.emotion === em.id;
              return (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => updateVoice({ emotion: em.id })}
                  className={`min-h-[40px] rounded-lg border px-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[#f5b942] bg-[#f5b942]/15 text-[#fcd378]'
                      : 'border-[#1d2942] bg-[#080d18] text-[#cbd5e1] hover:border-[#2c3f63]'
                  }`}
                >
                  {em.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Free Browser TTS Preview CTA */}
      <button
        type="button"
        disabled={!speechOk}
        onClick={handlePreviewVoice}
        className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
          isSpeaking
            ? 'bg-[#ea7c1e] text-[#060911]'
            : 'bg-[#f5b942] text-[#060911] hover:bg-[#fcd378]'
        }`}
      >
        {isSpeaking ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
        <span>{isSpeaking ? 'Stop Voice Preview' : 'Preview Free Voiceover'}</span>
      </button>

      {/* Honest Audio-for-Export Section */}
      <div className="flex flex-col gap-3 border-t border-[#1d2942] pt-4">
        <div>
          <h3 className="text-xs font-semibold text-[#f1f5fb]">Narration track for MP4 export</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-[#94a3b8]">
            Generate a real WAV narration track from your exact voiceover, or record with your mic / upload audio to embed synced narration inside your exported MP4.
          </p>
        </div>

        <button
          type="button"
          disabled={isSynthesizing}
          onClick={() => void handleGenerateNarrationWav()}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#f5b942]/50 bg-[#142038] px-3 text-xs font-semibold text-[#fcd378] hover:border-[#f5b942] transition-colors cursor-pointer disabled:opacity-50"
        >
          {isSynthesizing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          <span>{isSynthesizing ? 'Synthesizing Narration WAV…' : 'Generate Narration WAV'}</span>
        </button>

        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => void handleUploadAudio(e)}
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={isRecording ? handleStopRecording : () => void handleStartRecording()}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
              isRecording
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-[#1d2942] bg-[#111a2d] text-[#f1f5fb] hover:border-[#f5b942]/60'
            }`}
          >
            {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{isRecording ? `Stop (${recordingSec}s)` : 'Record Mic'}</span>
          </button>
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] px-3 text-xs font-medium text-[#f1f5fb] hover:border-[#f5b942]/60 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Audio</span>
          </button>
        </div>

        {audioPreviewUrl && (
          <div className="flex flex-col gap-2 rounded-lg border border-[#1d2942] bg-[#080d18] p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 truncate text-[#fcd378]">
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{scene.voice.audioFileName || 'Attached narration'}</span>
              </span>
              <button
                type="button"
                onClick={handleClearAudio}
                aria-label="Remove attached audio"
                className="flex items-center gap-1 text-[11px] text-red-300 hover:text-red-200 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            </div>
            <audio src={audioPreviewUrl} controls className="h-9 w-full" />
          </div>
        )}

        {/* Sound Effects (baked into MP4) */}
        <div className="flex flex-col gap-2 pt-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#cbd5e1]">Sound effect (baked into MP4)</span>
            <select
              value={scene.voice.soundEffect ?? 'none'}
              onChange={(e) =>
                updateVoice({ soundEffect: e.target.value as SceneVoiceConfig['soundEffect'] })
              }
              className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
            >
              {SOUND_EFFECT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#0b111e]">
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {(scene.voice.soundEffect ?? 'none') !== 'none' && (
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
                <span>SFX level</span>
                <span className="font-mono tabular-nums text-[#f5b942]">
                  {Math.round((scene.voice.soundEffectVolume ?? 0.35) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={scene.voice.soundEffectVolume ?? 0.35}
                onChange={(e) => updateVoice({ soundEffectVolume: Number(e.target.value) })}
              />
            </label>
          )}
        </div>

        {/* Background Music / Ambient documentary soundtrack */}
        <div className="flex flex-col gap-2 pt-1">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#cbd5e1]">Background music (baked into MP4)</span>
            <select
              value={scene.voice.ambientBed}
              onChange={(e) =>
                updateVoice({ ambientBed: e.target.value as SceneVoiceConfig['ambientBed'] })
              }
              className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
            >
              {AMBIENT_BED_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#0b111e]">
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {scene.voice.ambientBed !== 'none' && (
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
                <span>Music level</span>
                <span className="font-mono tabular-nums text-[#f5b942]">
                  {Math.round(scene.voice.ambientVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={scene.voice.ambientVolume}
                onChange={(e) => updateVoice({ ambientVolume: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
};
