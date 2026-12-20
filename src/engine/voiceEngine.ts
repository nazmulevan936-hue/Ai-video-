import { EMOTION_OPTIONS, VOICE_PROFILES } from '../constants/presets';
import { SceneItem, SceneVoiceConfig, VoiceProfileId } from '../types/studio';

export interface BrowserVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function getAvailableVoices(): BrowserVoiceOption[] {
  if (!isSpeechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices().map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
      default: v.default,
    }));
  } catch {
    return [];
  }
}

export function subscribeVoicesChanged(onChange: (voices: BrowserVoiceOption[]) => void): () => void {
  if (!isSpeechSupported()) return () => {};
  const load = () => onChange(getAvailableVoices());
  load();
  const synth = window.speechSynthesis;
  synth.addEventListener?.('voiceschanged', load);
  // iOS Safari often populates voices shortly after initial interaction
  const timer = window.setTimeout(load, 450);
  const timer2 = window.setTimeout(load, 1400);
  return () => {
    synth.removeEventListener?.('voiceschanged', load);
    clearTimeout(timer);
    clearTimeout(timer2);
  };
}

export function getAvailableLanguages(voices: BrowserVoiceOption[]): Array<{ code: string; label: string }> {
  const seen = new Map<string, string>();
  const defaultList: Array<[string, string]> = [
    ['en-US', 'English (US)'],
    ['en-GB', 'English (UK)'],
    ['bn-BD', 'Bengali (Bangladesh · বাংলা)'],
    ['bn-IN', 'Bengali (India · বাংলা)'],
    ['es-ES', 'Spanish'],
    ['fr-FR', 'French'],
    ['de-DE', 'German'],
    ['pt-BR', 'Portuguese'],
    ['it-IT', 'Italian'],
    ['hi-IN', 'Hindi'],
    ['ja-JP', 'Japanese'],
    ['ar-SA', 'Arabic'],
  ];
  for (const [code, label] of defaultList) {
    seen.set(code, label);
  }
  for (const v of voices) {
    if (!seen.has(v.lang)) {
      let label = v.lang;
      try {
        const display = new Intl.DisplayNames(['en'], { type: 'language' });
        const langName = display.of(v.lang);
        if (langName) label = `${langName} (${v.lang})`;
      } catch {
        label = v.lang;
      }
      seen.set(v.lang, label);
    }
  }
  return Array.from(seen.entries()).map(([code, label]) => ({ code, label }));
}

function findBestSpeechVoice(profileId: VoiceProfileId, lang: string, explicitURI?: string): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const all = window.speechSynthesis.getVoices();
  if (all.length === 0) return null;

  if (explicitURI) {
    const exact = all.find((v) => v.voiceURI === explicitURI);
    if (exact) return exact;
  }

  const profile = VOICE_PROFILES.find((p) => p.id === profileId) ?? VOICE_PROFILES[0];
  const langPrefix = lang.split('-')[0].toLowerCase();
  const matchingLang = all.filter((v) => v.lang.toLowerCase() === lang.toLowerCase() || v.lang.toLowerCase().startsWith(langPrefix));
  const pool = matchingLang.length > 0 ? matchingLang : all;

  const maleRegex = /male|david|mark|daniel|george|alex|aaron|fred|gordon|thomas|guy|eric/i;
  const femaleRegex = /female|samantha|victoria|karen|moira|tessa|aria|jenny|zira|susan|ellen|fiona/i;

  if (profile.preferGender === 'male') {
    const hit = pool.find((v) => maleRegex.test(v.name));
    if (hit) return hit;
  } else if (profile.preferGender === 'female') {
    const hit = pool.find((v) => femaleRegex.test(v.name));
    if (hit) return hit;
  }
  return pool[0];
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakPreview(
  text: string,
  voiceConfig: SceneVoiceConfig,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (msg: string) => void
): boolean {
  if (!isSpeechSupported()) {
    onError?.('Browser speech synthesis is not supported on this device.');
    return false;
  }
  const clean = text.trim();
  if (!clean) {
    onError?.('Enter voiceover narration text first to preview speech.');
    return false;
  }

  stopSpeaking();

  const profile = VOICE_PROFILES.find((p) => p.id === voiceConfig.profile) ?? VOICE_PROFILES[0];
  const emotion = EMOTION_OPTIONS.find((e) => e.id === voiceConfig.emotion) ?? EMOTION_OPTIONS[0];
  const utterance = new SpeechSynthesisUtterance(clean);

  utterance.lang = voiceConfig.language || 'en-US';
  const matchedVoice = findBestSpeechVoice(voiceConfig.profile, utterance.lang, voiceConfig.voiceURI);
  if (matchedVoice) {
    utterance.voice = matchedVoice;
    utterance.lang = matchedVoice.lang;
  }

  utterance.rate = Math.max(0.5, Math.min(2.0, voiceConfig.speed * profile.rateFactor + emotion.rateDelta));
  utterance.pitch = Math.max(0.2, Math.min(2.0, profile.pitch + emotion.pitchDelta));
  utterance.volume = Math.max(0, Math.min(1, voiceConfig.audioVolume));

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = (ev) => {
    if (ev.error === 'interrupted' || ev.error === 'canceled') {
      onEnd?.();
      return;
    }
    onError?.(`Speech preview failed (${ev.error}). Check device audio permissions.`);
    onEnd?.();
  };

  try {
    window.speechSynthesis.speak(utterance);
    return true;
  } catch (err) {
    onError?.(err instanceof Error ? err.message : 'Unable to start speech synthesis.');
    return false;
  }
}

export function estimateSpeechDurationSeconds(text: string, speed: number): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 6;
  const wpm = 142 * Math.max(0.5, Math.min(2, speed || 1));
  return Math.max(3, Math.ceil((words / wpm) * 60 + 1.2));
}

export interface PlannedSceneResult {
  title: string;
  style: SceneItem['style'];
  zoom: SceneItem['animation']['zoom'];
  pan: SceneItem['animation']['pan'];
  tilt: SceneItem['animation']['tilt'];
  character: SceneItem['animation']['character'];
  walking: SceneItem['animation']['walking'];
  objectMotion: SceneItem['animation']['objectMotion'];
  animatedText: SceneItem['animation']['animatedText'];
  mapAnimation: SceneItem['animation']['mapAnimation'];
  particles: SceneItem['animation']['particles'];
  transitionIn: SceneItem['animation']['transitionIn'];
  emotion: SceneItem['voice']['emotion'];
  soundEffect: SceneItem['voice']['soundEffect'];
  ambientBed: SceneItem['voice']['ambientBed'];
  summary: string;
  source: 'gemini-helium' | 'local-parser';
}

function localPlanFromInputs(voiceover: string, visualPrompt: string, motionEdit: string): PlannedSceneResult {
  const combined = `${visualPrompt} ${motionEdit} ${voiceover}`.toLowerCase();
  let style: SceneItem['style'] = 'cinematic-doc';
  if (/pixar/.test(combined)) style = 'pixar-3d';
  else if (/3d cartoon/.test(combined)) style = '3d-cartoon';
  else if (/2d cartoon|cartoon/.test(combined)) style = '2d-cartoon';
  else if (/anime/.test(combined)) style = 'anime';
  else if (/watercolor/.test(combined)) style = 'watercolor';
  else if (/sketch|drawing|pencil/.test(combined)) style = 'sketch';
  else if (/isometric|infographic|chart/.test(combined)) style = 'isometric-info';
  else if (/history|historical|ancient|temple|citadel|ruin/.test(combined)) style = 'historical-doc';
  else if (/portrait|human|person|interview/.test(combined)) style = 'realistic-human';

  const zoom: SceneItem['animation']['zoom'] = /zoom out|pull back/.test(combined)
    ? 'out'
    : /pulse/.test(combined)
    ? 'pulse'
    : /static|still|locked camera|no zoom/.test(combined)
    ? 'none'
    : /zoom/.test(combined)
    ? 'in'
    : 'in';
  const pan: SceneItem['animation']['pan'] = /pan left/.test(combined)
    ? 'left'
    : /pan right/.test(combined)
    ? 'right'
    : 'none';
  const tilt: SceneItem['animation']['tilt'] = /tilt up/.test(combined)
    ? 'up'
    : /tilt down/.test(combined)
    ? 'down'
    : 'none';
  const walking: SceneItem['animation']['walking'] = /walk/.test(combined)
    ? /left/.test(combined)
      ? 'right-to-left'
      : 'left-to-right'
    : 'none';
  const character: SceneItem['animation']['character'] = walking !== 'none'
    ? 'idle'
    : /wave/.test(combined)
    ? 'wave'
    : /present|host|speaker/.test(combined)
    ? 'present'
    : /person|character|explorer|traveler/.test(combined)
    ? 'idle'
    : 'none';
  const objectMotion: SceneItem['animation']['objectMotion'] = /bird|condor|eagle/.test(combined)
    ? 'birds'
    : /orbit|planet|satellite/.test(combined)
    ? 'orbit'
    : /float/.test(combined)
    ? 'float'
    : /meteor|streak|cross/.test(combined)
    ? 'cross'
    : 'none';
  const mapAnimation: SceneItem['animation']['mapAnimation'] = /route|trail|journey|map/.test(combined)
    ? 'route-draw'
    : /radar|ping/.test(combined)
    ? 'radar-ping'
    : /globe|world/.test(combined)
    ? 'globe-grid'
    : 'none';
  const particles: SceneItem['animation']['particles'] = /snow/.test(combined)
    ? 'snow'
    : /rain|storm/.test(combined)
    ? 'rain'
    : /mist|fog|cloud/.test(combined)
    ? 'mist'
    : /ember|fire|spark/.test(combined)
    ? 'embers'
    : /star|space|night/.test(combined)
    ? 'stars'
    : 'dust';
  const transitionIn: SceneItem['animation']['transitionIn'] = /dissolve/.test(combined)
    ? 'dissolve'
    : /wipe/.test(combined)
    ? 'wipe-left'
    : /iris/.test(combined)
    ? 'iris'
    : /cut/.test(combined)
    ? 'cut'
    : 'fade';
  const animatedText: SceneItem['animation']['animatedText'] = /typewriter/.test(combined)
    ? 'typewriter'
    : /slide/.test(combined)
    ? 'slide'
    : /kinetic/.test(combined)
    ? 'zoom'
    : 'fade-up';
  const emotion: SceneItem['voice']['emotion'] = /urgent|fast|danger/.test(combined)
    ? 'urgent'
    : /joy|happy|bright|celebrate/.test(combined)
    ? 'joyful'
    : /mystery|secret|ancient|whisper/.test(combined)
    ? 'mysterious'
    : /calm|peace|quiet|serene/.test(combined)
    ? 'calm'
    : 'dramatic';
  const soundEffect: SceneItem['voice']['soundEffect'] = walking !== 'none'
    ? 'footsteps'
    : /rain|storm/.test(combined)
    ? 'rain-ambience'
    : /wind|mountain|ridge|andes/.test(combined)
    ? 'wind-gusts'
    : /photo|camera|archive/.test(combined)
    ? 'camera-shutter'
    : /epic|boom|reveal|drama/.test(combined)
    ? 'cinematic-boom'
    : 'whoosh';
  const ambientBed: SceneItem['voice']['ambientBed'] = /epic|majestic|rise|triumph/.test(combined)
    ? 'epic-horizon'
    : /mountain|wind|andes|desert/.test(combined)
    ? 'wind-highland'
    : /pulse|tension|tech|modern|city/.test(combined)
    ? 'cinematic-pulse'
    : 'warm-pad';

  const titleWords = (visualPrompt || voiceover || 'Untitled Scene')
    .replace(/[^\w\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');

  return {
    title: titleWords || 'Generated Scene',
    style,
    zoom,
    pan,
    tilt,
    character,
    walking,
    objectMotion,
    animatedText,
    mapAnimation,
    particles,
    transitionIn,
    emotion,
    soundEffect,
    ambientBed,
    summary: `Configured ${style} scene using local prompt parser.`,
    source: 'local-parser',
  };
}

export async function planSceneFromInputs(
  voiceover: string,
  visualPrompt: string,
  motionEdit: string
): Promise<PlannedSceneResult> {
  try {
    const resp = await fetch('/api/studio/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceover, visualPrompt, motionEdit }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { plan?: Omit<PlannedSceneResult, 'source'> };
      if (data.plan && data.plan.style) {
        return { ...data.plan, source: 'gemini-helium' };
      }
    }
  } catch {
    // Graceful offline / local fallback
  }
  return localPlanFromInputs(voiceover, visualPrompt, motionEdit);
}

export async function generateNarrationWav(params: {
  text: string;
  profile: VoiceProfileId;
  emotion: SceneItem['voice']['emotion'];
  language: string;
}): Promise<{ blob: Blob; duration: number; voiceName: string; model: string }> {
  const resp = await fetch('/api/studio/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    voiceName?: string;
    model?: string;
    error?: string;
  };
  if (!resp.ok || !data.audioBase64) {
    throw new Error(data.error || `Narration synthesis failed (${resp.status}).`);
  }
  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
  const duration = await measureAudioBlobDuration(blob);
  return {
    blob,
    duration,
    voiceName: data.voiceName || 'Studio Voice',
    model: data.model || 'gemini-3.8-flash-lite-tts',
  };
}

function scheduleSoundEffect(
  offline: OfflineAudioContext,
  sfx: SceneItem['voice']['soundEffect'],
  start: number,
  dur: number,
  vol: number
): void {
  if (!sfx || sfx === 'none' || vol <= 0.01) return;
  const sr = offline.sampleRate;
  const gain = offline.createGain();
  gain.connect(offline.destination);
  const v = Math.min(0.42, vol * 0.38);

  if (sfx === 'whoosh') {
    const len = Math.floor(Math.min(1.1, dur * 0.4) * sr);
    const buf = offline.createBuffer(1, Math.max(1, len), sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = offline.createBufferSource();
    src.buffer = buf;
    const filter = offline.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(180, start);
    filter.frequency.exponentialRampToValueAtTime(1400, start + (len / sr) * 0.45);
    filter.frequency.exponentialRampToValueAtTime(220, start + len / sr);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(v, start + (len / sr) * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + len / sr);
    src.connect(filter);
    filter.connect(gain);
    src.start(start);
    src.stop(start + len / sr);
  } else if (sfx === 'cinematic-boom') {
    const osc = offline.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, start);
    osc.frequency.exponentialRampToValueAtTime(34, start + Math.min(1.6, dur));
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(v * 1.15, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.min(1.9, dur));
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + Math.min(1.95, dur));
  } else if (sfx === 'camera-shutter') {
    for (const offset of [0.05, 0.14]) {
      const len = Math.floor(0.045 * sr);
      const buf = offline.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = offline.createBufferSource();
      src.buffer = buf;
      const g = offline.createGain();
      g.gain.value = v * 0.7;
      src.connect(g);
      g.connect(offline.destination);
      src.start(start + offset);
    }
  } else if (sfx === 'footsteps') {
    const stepInterval = 0.56;
    for (let t = 0.2; t < dur - 0.3; t += stepInterval) {
      const osc = offline.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(120, start + t);
      osc.frequency.exponentialRampToValueAtTime(48, start + t + 0.09);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.0001, start + t);
      g.gain.linearRampToValueAtTime(v * 0.55, start + t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + t + 0.11);
      osc.connect(g);
      g.connect(offline.destination);
      osc.start(start + t);
      osc.stop(start + t + 0.12);
    }
  } else if (sfx === 'rain-ambience' || sfx === 'wind-gusts') {
    const len = Math.ceil(dur * sr);
    const buf = offline.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.06 * w) / 1.06;
      d[i] = sfx === 'rain-ambience' ? w * 0.35 + last * 0.8 : last * 2.1;
    }
    const src = offline.createBufferSource();
    src.buffer = buf;
    const filter = offline.createBiquadFilter();
    filter.type = sfx === 'rain-ambience' ? 'highpass' : 'bandpass';
    filter.frequency.value = sfx === 'rain-ambience' ? 1400 : 420;
    if (sfx === 'wind-gusts') {
      filter.frequency.setValueAtTime(260, start);
      filter.frequency.linearRampToValueAtTime(760, start + dur * 0.45);
      filter.frequency.linearRampToValueAtTime(300, start + dur);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(v * 0.5, start + Math.min(0.6, dur * 0.2));
    gain.gain.setValueAtTime(v * 0.5, Math.max(start + 0.1, start + dur - Math.min(0.6, dur * 0.2)));
    gain.gain.linearRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    src.start(start);
    src.stop(start + dur);
  }
}

/**
 * Generates a real 48kHz stereo documentary soundtrack for one or more scenes using Web Audio OfflineAudioContext.
 * Combines narration AudioBuffers (AI TTS, mic recording, or upload), optional background music, and procedural SFX.
 */
export async function buildDocumentaryAudioBuffer(
  scenes: SceneItem[],
  sceneAudioBlobs: Map<string, Blob>,
  includeAmbient: boolean
): Promise<AudioBuffer | null> {
  const sampleRate = 48000;
  const totalDuration = scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration), 0);
  if (totalDuration <= 0) return null;

  const hasAnyVoiceBlob = scenes.some((s) => s.voice.audioBlobKey && sceneAudioBlobs.has(s.voice.audioBlobKey));
  const hasAnyAmbient = includeAmbient && scenes.some((s) => s.voice.ambientBed !== 'none' && s.voice.ambientVolume > 0.01);
  const hasAnySfx = scenes.some((s) => s.voice.soundEffect && s.voice.soundEffect !== 'none' && (s.voice.soundEffectVolume ?? 0) > 0.01);

  const OfflineCtx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  if (!hasAnyVoiceBlob && !hasAnyAmbient && !hasAnySfx) {
    const silentLen = Math.max(sampleRate, Math.floor(totalDuration * sampleRate));
    const ctx = new OfflineCtx(2, silentLen, sampleRate);
    return ctx.createBuffer(2, silentLen, sampleRate);
  }

  const totalFrames = Math.ceil(totalDuration * sampleRate);
  const offline = new OfflineCtx(2, totalFrames, sampleRate);

  let cursor = 0;
  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.duration);

    // 1. Optional procedural background music bed (ducks gently under narration when voice blob exists)
    const hasNarration = Boolean(scene.voice.audioBlobKey && sceneAudioBlobs.has(scene.voice.audioBlobKey));
    if (includeAmbient && scene.voice.ambientBed !== 'none' && scene.voice.ambientVolume > 0.01) {
      const bedGain = offline.createGain();
      const targetVol = scene.voice.ambientVolume * (hasNarration ? 0.14 : 0.24);
      bedGain.gain.setValueAtTime(0.0001, cursor);
      bedGain.gain.linearRampToValueAtTime(targetVol, cursor + Math.min(0.8, dur * 0.25));
      bedGain.gain.setValueAtTime(targetVol, Math.max(cursor + 0.1, cursor + dur - Math.min(0.8, dur * 0.25)));
      bedGain.gain.linearRampToValueAtTime(0.0001, cursor + dur);
      bedGain.connect(offline.destination);

      if (scene.voice.ambientBed === 'wind-highland') {
        const noiseLen = Math.ceil(dur * sampleRate);
        const noiseBuf = offline.createBuffer(1, noiseLen, sampleRate);
        const data = noiseBuf.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < noiseLen; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 2.2;
        }
        const noiseSrc = offline.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        const filter = offline.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(320, cursor);
        filter.frequency.linearRampToValueAtTime(580, cursor + dur * 0.5);
        filter.frequency.linearRampToValueAtTime(280, cursor + dur);
        filter.Q.value = 1.6;
        noiseSrc.connect(filter);
        filter.connect(bedGain);
        noiseSrc.start(cursor);
        noiseSrc.stop(cursor + dur);
      } else if (scene.voice.ambientBed === 'warm-pad') {
        const chord = [110, 164.81, 220, 277.18];
        for (const freq of chord) {
          const osc = offline.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const oscGain = offline.createGain();
          oscGain.gain.value = 0.24 / chord.length;
          osc.connect(oscGain);
          oscGain.connect(bedGain);
          osc.start(cursor);
          osc.stop(cursor + dur);
        }
      } else if (scene.voice.ambientBed === 'cinematic-pulse') {
        const osc = offline.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 65.41;
        const lfo = offline.createOscillator();
        lfo.frequency.value = 1.0;
        const lfoGain = offline.createGain();
        lfoGain.gain.value = 0.25;
        const amp = offline.createGain();
        amp.gain.value = 0.4;
        lfo.connect(lfoGain);
        lfoGain.connect(amp.gain);
        osc.connect(amp);
        amp.connect(bedGain);
        osc.start(cursor);
        lfo.start(cursor);
        osc.stop(cursor + dur);
        lfo.stop(cursor + dur);
      } else if (scene.voice.ambientBed === 'epic-horizon') {
        const prog = [
          [130.81, 196.0, 261.63, 329.63], // C major
          [110.0, 164.81, 220.0, 261.63],  // A minor
          [87.31, 130.81, 174.61, 220.0],  // F major
          [98.0, 146.83, 196.0, 246.94],   // G major
        ];
        const segDur = Math.max(2.0, dur / 4);
        prog.forEach((chord, idx) => {
          const st = cursor + idx * segDur;
          if (st >= cursor + dur) return;
          const end = Math.min(cursor + dur, st + segDur + 0.4);
          for (const freq of chord) {
            const osc = offline.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.value = freq;
            const filter = offline.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 620;
            const cg = offline.createGain();
            cg.gain.setValueAtTime(0.0001, st);
            cg.gain.linearRampToValueAtTime(0.11 / chord.length, st + 0.5);
            cg.gain.linearRampToValueAtTime(0.0001, end);
            osc.connect(filter);
            filter.connect(cg);
            cg.connect(bedGain);
            osc.start(st);
            osc.stop(end);
          }
        });
      }
    }

    // 2. Real procedural Sound Effects
    scheduleSoundEffect(
      offline,
      scene.voice.soundEffect ?? 'none',
      cursor,
      dur,
      scene.voice.soundEffectVolume ?? 0.35
    );

    // 3. Synchronized narration audio blob (AI TTS WAV, mic recording, or uploaded audio)
    const key = scene.voice.audioBlobKey;
    const blob = key ? sceneAudioBlobs.get(key) : undefined;
    if (blob) {
      try {
        const arrayBuf = await blob.arrayBuffer();
        const decoded = await offline.decodeAudioData(arrayBuf.slice(0));
        const src = offline.createBufferSource();
        src.buffer = decoded;
        const vGain = offline.createGain();
        vGain.gain.value = Math.max(0, Math.min(1.5, scene.voice.audioVolume ?? 1));
        src.connect(vGain);
        vGain.connect(offline.destination);
        src.start(cursor, 0, Math.min(dur, decoded.duration));
      } catch (err) {
        console.warn(`Could not decode audio for scene "${scene.title}":`, err);
      }
    }

    cursor += dur;
  }

  return await offline.startRendering();
}

export function getSupportedRecorderAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

function parseWavDurationSeconds(buffer: ArrayBuffer): number {
  if (buffer.byteLength < 44) return 0;
  const view = new DataView(buffer);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== 'RIFF' || wave !== 'WAVE') return 0;

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && offset + 20 <= buffer.byteLength) {
      byteRate = view.getUint32(offset + 16, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (byteRate > 0 && dataSize > 0) {
    return dataSize / byteRate;
  }
  return 0;
}

export async function measureAudioBlobDuration(blob: Blob): Promise<number> {
  // Fast, zero-hang binary RIFF/WAVE parsing (critical for iPhone Safari where Audio metadata may stall)
  if (blob.type.includes('wav') || blob.size >= 44) {
    try {
      const header = await blob.slice(0, Math.min(blob.size, 4096)).arrayBuffer();
      const wavDur = parseWavDurationSeconds(header);
      if (wavDur > 0.05 && Number.isFinite(wavDur)) {
        return wavDur;
      }
    } catch {
      // fall through to HTMLAudioElement metadata probe
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (dur: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    const timer = window.setTimeout(() => done(0), 2500);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      done(dur);
    };
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

