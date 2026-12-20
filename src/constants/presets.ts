import {
  AmbientBedId,
  AspectRatioId,
  CustomStylePalette,
  DetectedMotionDirective,
  EmotionId,
  ProjectRecord,
  ResolutionId,
  SceneItem,
  SoundEffectId,
  StudioDimensions,
  VisualStyleDefinition,
  VoiceProfileDefinition,
} from '../types/studio';

export const BUILTIN_ASSETS = {
  andesPeaks: '/src/assets/images/andes_golden_peaks_1797788796433.jpg',
  stoneCitadel: '/src/assets/images/ancient_stone_citadel_1797788796387.jpg',
};

export const VISUAL_STYLES: VisualStyleDefinition[] = [
  {
    id: 'cinematic-doc',
    name: 'Cinematic Documentary',
    description: 'Deep teal-navy shadows, golden sunlight beams, anamorphic depth.',
    swatches: ['#091526', '#f5b942', '#ea7c1e'],
    palette: {
      skyTop: '#071120',
      skyBottom: '#29405b',
      primary: '#0f1c30',
      secondary: '#1d324c',
      accent: '#f5b942',
      outline: false,
      grain: 0.14,
      vignette: 0.45,
      letterbox: true,
    },
  },
  {
    id: 'historical-doc',
    name: 'Historical Documentary',
    description: 'Archival warm sepia-gold grading, parchment texture, soft flicker.',
    swatches: ['#2b2117', '#b58d52', '#f1d39a'],
    palette: {
      skyTop: '#241c14',
      skyBottom: '#6a5235',
      primary: '#2c2218',
      secondary: '#4c3b29',
      accent: '#e0b36a',
      outline: false,
      grain: 0.28,
      vignette: 0.62,
      letterbox: true,
    },
  },
  {
    id: '2d-cartoon',
    name: '2D Cartoon',
    description: 'Clean cel outlines, vivid layered fills, playful readable shapes.',
    swatches: ['#2d6cb5', '#f9c74f', '#f3722c'],
    palette: {
      skyTop: '#1e5091',
      skyBottom: '#66a8e8',
      primary: '#245849',
      secondary: '#37826c',
      accent: '#f9c74f',
      outline: true,
      grain: 0.0,
      vignette: 0.1,
      letterbox: false,
    },
  },
  {
    id: '3d-cartoon',
    name: '3D Cartoon',
    description: 'Rounded shaded surfaces, warm studio rim lighting, soft atmosphere.',
    swatches: ['#1d3557', '#e9a13b', '#7bc4c4'],
    palette: {
      skyTop: '#162c4a',
      skyBottom: '#4b7fa3',
      primary: '#284a63',
      secondary: '#3d6f89',
      accent: '#f6bd60',
      outline: false,
      grain: 0.04,
      vignette: 0.22,
      letterbox: false,
    },
  },
  {
    id: 'anime',
    name: 'Anime',
    description: 'Vibrant twilight sky gradient, dramatic rim highlights, crisp horizon.',
    swatches: ['#131b4a', '#e86f51', '#f7d060'],
    palette: {
      skyTop: '#141c4a',
      skyBottom: '#d96b52',
      primary: '#1e2752',
      secondary: '#394178',
      accent: '#ffd166',
      outline: true,
      grain: 0.05,
      vignette: 0.2,
      letterbox: true,
    },
  },
  {
    id: 'pixar-3d',
    name: 'Pixar-like 3D',
    description: 'Warm subsurface lighting, soft bokeh orbs, rich storybook color.',
    swatches: ['#19284c', '#f4a261', '#ffd782'],
    palette: {
      skyTop: '#18284d',
      skyBottom: '#e78f5c',
      primary: '#253c63',
      secondary: '#40608a',
      accent: '#ffd375',
      outline: false,
      grain: 0.03,
      vignette: 0.26,
      letterbox: false,
    },
  },
  {
    id: 'realistic-human',
    name: 'Realistic Human',
    description: 'Naturalistic lighting & film grain; best paired with uploaded portraits.',
    swatches: ['#1b2432', '#c89b74', '#e8c49f'],
    palette: {
      skyTop: '#111824',
      skyBottom: '#3c4d63',
      primary: '#1e2736',
      secondary: '#354357',
      accent: '#e3b587',
      outline: false,
      grain: 0.16,
      vignette: 0.38,
      letterbox: false,
    },
    isStylizedHumanNote: true,
  },
  {
    id: 'isometric-info',
    name: 'Isometric Infographic',
    description: 'Precision isometric grid, geometric blocks, editorial data callouts.',
    swatches: ['#0a1628', '#38bdf8', '#f5b942'],
    palette: {
      skyTop: '#081221',
      skyBottom: '#132742',
      primary: '#172e4c',
      secondary: '#264973',
      accent: '#f5b942',
      outline: true,
      grain: 0.02,
      vignette: 0.18,
      letterbox: false,
    },
  },
  {
    id: 'watercolor',
    name: 'Watercolor',
    description: 'Soft translucent pigment washes, organic edges, warm paper texture.',
    swatches: ['#2b4560', '#c97b63', '#f4ede1'],
    palette: {
      skyTop: '#d7e3ec',
      skyBottom: '#f2e6d5',
      primary: '#3f5f7a',
      secondary: '#6b8aa3',
      accent: '#d98a5f',
      outline: false,
      grain: 0.2,
      vignette: 0.14,
      letterbox: false,
    },
  },
  {
    id: 'sketch',
    name: 'Sketch',
    description: 'Drafting paper canvas, charcoal linework, diagonal cross-hatching.',
    swatches: ['#ebe6dc', '#4a463f', '#1d1b18'],
    palette: {
      skyTop: '#f0ebe1',
      skyBottom: '#dfd7c8',
      primary: '#3a3731',
      secondary: '#6b655a',
      accent: '#b56e28',
      outline: true,
      grain: 0.18,
      vignette: 0.16,
      letterbox: false,
    },
  },
  {
    id: 'custom',
    name: 'Custom Style',
    description: 'Configure your own palette, outlines, film grain, and aspect framing.',
    swatches: ['#0d182b', '#f5b942', '#ea7c1e'],
    palette: {
      skyTop: '#0b1426',
      skyBottom: '#2b3e5c',
      primary: '#16243d',
      secondary: '#2c4266',
      accent: '#f5b942',
      outline: false,
      grain: 0.1,
      vignette: 0.35,
      letterbox: false,
    },
  },
];

export const VOICE_PROFILES: VoiceProfileDefinition[] = [
  {
    id: 'male',
    name: 'Male Voice',
    description: 'Clear, balanced baritone presentation.',
    rateFactor: 1.0,
    pitch: 0.92,
    preferGender: 'male',
    sampleLine: 'Welcome to Andes AI Video Studio. Every frame is crafted directly on your device.',
  },
  {
    id: 'female',
    name: 'Female Voice',
    description: 'Crisp, articulate studio narration.',
    rateFactor: 1.0,
    pitch: 1.06,
    preferGender: 'female',
    sampleLine: 'Above the cloud line, golden light reveals valleys carved over millions of years.',
  },
  {
    id: 'deep-narrator',
    name: 'Deep Narrator',
    description: 'Low, measured documentary authority.',
    rateFactor: 0.88,
    pitch: 0.72,
    preferGender: 'male',
    sampleLine: 'Long before modern roads crossed these passes, travelers followed ancient trails of stone.',
  },
  {
    id: 'warm-storyteller',
    name: 'Warm Storyteller',
    description: 'Gentle pacing with soft inflection.',
    rateFactor: 0.93,
    pitch: 1.02,
    preferGender: 'female',
    sampleLine: 'Listen closely as morning wind sweeps down the ridge and wakes the sleeping valley.',
  },
  {
    id: 'cartoon',
    name: 'Cartoon Voice',
    description: 'Energetic, lifted animation delivery.',
    rateFactor: 1.12,
    pitch: 1.38,
    preferGender: 'any',
    sampleLine: 'Hold on tight! We are zooming straight over the tallest peaks in the Andes!',
  },
  {
    id: 'childlike',
    name: 'Childlike Voice',
    description: 'Bright, curious, higher pitch tone.',
    rateFactor: 1.05,
    pitch: 1.52,
    preferGender: 'female',
    sampleLine: 'Look up at the clouds! Do you think a condor can fly all the way to the sun?',
  },
];

export const EMOTION_OPTIONS: Array<{
  id: EmotionId;
  label: string;
  rateDelta: number;
  pitchDelta: number;
}> = [
  { id: 'neutral', label: 'Neutral', rateDelta: 0, pitchDelta: 0 },
  { id: 'calm', label: 'Calm', rateDelta: -0.1, pitchDelta: -0.05 },
  { id: 'dramatic', label: 'Dramatic', rateDelta: -0.14, pitchDelta: -0.12 },
  { id: 'joyful', label: 'Joyful', rateDelta: 0.08, pitchDelta: 0.14 },
  { id: 'urgent', label: 'Urgent', rateDelta: 0.16, pitchDelta: 0.06 },
  { id: 'mysterious', label: 'Mysterious', rateDelta: -0.12, pitchDelta: -0.16 },
];

export const ASPECT_RATIOS: Array<{ id: AspectRatioId; label: string; w: number; h: number }> = [
  { id: '16:9', label: '16:9 Landscape', w: 16, h: 9 },
  { id: '9:16', label: '9:16 Portrait', w: 9, h: 16 },
  { id: '1:1', label: '1:1 Square', w: 1, h: 1 },
];

export const RESOLUTION_OPTIONS: Array<{
  id: ResolutionId;
  label: string;
  shortSide: number;
  longSide: number;
  recommendedBitrateMbps: number;
}> = [
  { id: '720p', label: '720p HD', shortSide: 720, longSide: 1280, recommendedBitrateMbps: 5 },
  { id: '1080p', label: '1080p Full HD', shortSide: 1080, longSide: 1920, recommendedBitrateMbps: 10 },
  { id: '4k', label: '4K Ultra HD', shortSide: 2160, longSide: 3840, recommendedBitrateMbps: 24 },
];

export function getExportDimensions(resolution: ResolutionId, aspect: AspectRatioId): StudioDimensions {
  const res = RESOLUTION_OPTIONS.find((r) => r.id === resolution) ?? RESOLUTION_OPTIONS[1];
  if (aspect === '16:9') {
    return { width: res.longSide, height: res.shortSide };
  }
  if (aspect === '9:16') {
    return { width: res.shortSide, height: res.longSide };
  }
  // 1:1 square uses shortSide × shortSide so dimensions stay exact standard tiers (720×720, 1080×1080, 2160×2160)
  return { width: res.shortSide, height: res.shortSide };
}

export function getStyleDefinition(styleId: string): VisualStyleDefinition {
  return VISUAL_STYLES.find((s) => s.id === styleId) ?? VISUAL_STYLES[0];
}

export function resolvePalette(scene: SceneItem): CustomStylePalette {
  if (scene.style === 'custom') {
    return scene.customStyle;
  }
  return getStyleDefinition(scene.style).palette;
}

export function makeSceneId(): string {
  return `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeProjectId(): string {
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const SOUND_EFFECT_OPTIONS: Array<{ id: SoundEffectId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'whoosh', label: 'Transition Whoosh' },
  { id: 'cinematic-boom', label: 'Cinematic Intro Boom' },
  { id: 'wind-gusts', label: 'Highland Wind Gusts' },
  { id: 'rain-ambience', label: 'Soft Rain Texture' },
  { id: 'footsteps', label: 'Walking Footsteps' },
  { id: 'camera-shutter', label: 'Documentary Shutter' },
];

export const AMBIENT_BED_OPTIONS: Array<{ id: AmbientBedId; label: string }> = [
  { id: 'none', label: 'No Background Music' },
  { id: 'epic-horizon', label: 'Epic Horizon Chords' },
  { id: 'warm-pad', label: 'Warm Documentary Pad' },
  { id: 'wind-highland', label: 'Highland Wind Bed' },
  { id: 'cinematic-pulse', label: 'Cinematic Sub Pulse' },
];

export function createBlankScene(index: number): SceneItem {
  return {
    id: makeSceneId(),
    title: `Scene ${index}`,
    voiceover: '',
    visualPrompt: '',
    motionEdit: '',
    style: 'cinematic-doc',
    customStyle: { ...VISUAL_STYLES[10].palette },
    duration: 6,
    animation: {
      zoom: 'in',
      pan: 'none',
      tilt: 'none',
      character: 'none',
      walking: 'none',
      objectMotion: 'none',
      animatedText: 'fade-up',
      titleText: '',
      mapAnimation: 'none',
      particles: 'dust',
      transitionIn: 'fade',
      transitionDuration: 0.7,
    },
    voice: {
      profile: 'deep-narrator',
      language: 'en-US',
      voiceURI: '',
      speed: 1.0,
      emotion: 'calm',
      ambientBed: 'wind-highland',
      ambientVolume: 0.25,
      soundEffect: 'whoosh',
      soundEffectVolume: 0.35,
      audioMode: 'tts-preview',
      audioVolume: 1.0,
    },
    seed: Math.floor(Math.random() * 100000),
    mediaType: 'procedural',
    showCaptions: true,
    updatedAt: Date.now(),
  };
}

export function createStarterProject(): ProjectRecord {
  const now = Date.now();
  return {
    id: makeProjectId(),
    name: 'High Peaks Documentary',
    createdAt: now,
    updatedAt: now,
    exportSettings: {
      resolution: '1080p',
      aspectRatio: '16:9',
      fps: 30,
      includeCaptions: true,
      includeAmbient: true,
      bitrateMbps: 10,
    },
    scenes: [
      {
        id: makeSceneId(),
        title: 'Opening Ridge',
        voiceover: 'At dawn, the high ridges emerge above a silent sea of clouds as golden light sweeps across the valley.',
        visualPrompt: 'Snow-capped Andes mountains at golden hour, dramatic deep navy shadows, drifting low clouds and warm amber sunrise rays.',
        motionEdit: 'Slow camera zoom in, subtle pan right, drifting mist particles, fade in transition.',
        style: 'cinematic-doc',
        customStyle: { ...VISUAL_STYLES[10].palette },
        duration: 8,
        animation: {
          zoom: 'in',
          pan: 'right',
          tilt: 'none',
          character: 'none',
          walking: 'none',
          objectMotion: 'birds',
          animatedText: 'fade-up',
          titleText: 'Above the Cloud Line',
          mapAnimation: 'none',
          particles: 'mist',
          transitionIn: 'fade',
          transitionDuration: 1.0,
        },
        voice: {
          profile: 'deep-narrator',
          language: 'en-US',
          voiceURI: '',
          speed: 0.96,
          emotion: 'dramatic',
          ambientBed: 'wind-highland',
          ambientVolume: 0.28,
          soundEffect: 'cinematic-boom',
          soundEffectVolume: 0.35,
          audioMode: 'tts-preview',
          audioVolume: 1.0,
        },
        seed: 4219,
        mediaType: 'image',
        mediaUrl: BUILTIN_ASSETS.andesPeaks,
        mediaFileName: 'andes_golden_peaks.jpg',
        mediaNaturalWidth: 1376,
        mediaNaturalHeight: 768,
        showCaptions: true,
        updatedAt: now,
      },
      {
        id: makeSceneId(),
        title: 'Stone Citadel',
        voiceover: 'High on the eastern crest, terraced stone walls still trace the route between mountain sanctuaries.',
        visualPrompt: 'Ancient stone citadel on misty mountain ridge at sunrise, golden sunbeams, historical documentary atmosphere.',
        motionEdit: 'Slow zoom out, animated route map overlay, warm golden dust particles, cross-dissolve transition.',
        style: 'historical-doc',
        customStyle: { ...VISUAL_STYLES[10].palette },
        duration: 8,
        animation: {
          zoom: 'out',
          pan: 'left',
          tilt: 'up',
          character: 'none',
          walking: 'none',
          objectMotion: 'none',
          animatedText: 'slide',
          titleText: 'Terraces of Stone',
          mapAnimation: 'route-draw',
          particles: 'dust',
          transitionIn: 'dissolve',
          transitionDuration: 1.0,
        },
        voice: {
          profile: 'warm-storyteller',
          language: 'en-US',
          voiceURI: '',
          speed: 0.98,
          emotion: 'mysterious',
          ambientBed: 'warm-pad',
          ambientVolume: 0.26,
          soundEffect: 'whoosh',
          soundEffectVolume: 0.32,
          audioMode: 'tts-preview',
          audioVolume: 1.0,
        },
        seed: 8834,
        mediaType: 'image',
        mediaUrl: BUILTIN_ASSETS.stoneCitadel,
        mediaFileName: 'ancient_stone_citadel.jpg',
        mediaNaturalWidth: 1376,
        mediaNaturalHeight: 768,
        showCaptions: true,
        updatedAt: now,
      },
    ],
  };
}

export function createEmptyProject(): ProjectRecord {
  const now = Date.now();
  return {
    id: makeProjectId(),
    name: 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    exportSettings: {
      resolution: '1080p',
      aspectRatio: '16:9',
      fps: 30,
      includeCaptions: true,
      includeAmbient: true,
      bitrateMbps: 10,
    },
    scenes: [createBlankScene(1)],
  };
}

/**
 * Inspects free-text MOTION / EDIT notes and surfaces optional one-tap suggestions.
 * Never silently alters scene fields.
 */
export function detectMotionDirectives(text: string): DetectedMotionDirective[] {
  const lower = text.toLowerCase();
  const list: DetectedMotionDirective[] = [];

  if (lower.includes('zoom in') || lower.includes('push in')) {
    list.push({ label: 'Zoom In', patch: { zoom: 'in' } });
  } else if (lower.includes('zoom out') || lower.includes('pull back')) {
    list.push({ label: 'Zoom Out', patch: { zoom: 'out' } });
  }
  if (lower.includes('pan left')) {
    list.push({ label: 'Pan Left', patch: { pan: 'left' } });
  } else if (lower.includes('pan right')) {
    list.push({ label: 'Pan Right', patch: { pan: 'right' } });
  }
  if (lower.includes('tilt up')) {
    list.push({ label: 'Tilt Up', patch: { tilt: 'up' } });
  } else if (lower.includes('tilt down')) {
    list.push({ label: 'Tilt Down', patch: { tilt: 'down' } });
  }
  if (lower.includes('walk')) {
    list.push({
      label: lower.includes('left') ? 'Walk Right→Left' : 'Walk Left→Right',
      patch: { walking: lower.includes('left') ? 'right-to-left' : 'left-to-right', character: 'idle' },
    });
  }
  if (lower.includes('snow')) list.push({ label: 'Snow Particles', patch: { particles: 'snow' } });
  else if (lower.includes('rain')) list.push({ label: 'Rain Particles', patch: { particles: 'rain' } });
  else if (lower.includes('mist') || lower.includes('fog')) list.push({ label: 'Mist Particles', patch: { particles: 'mist' } });
  else if (lower.includes('ember') || lower.includes('spark') || lower.includes('fire')) list.push({ label: 'Embers', patch: { particles: 'embers' } });
  else if (lower.includes('star')) list.push({ label: 'Stars', patch: { particles: 'stars' } });
  else if (lower.includes('dust')) list.push({ label: 'Dust Motes', patch: { particles: 'dust' } });

  if (lower.includes('map') || lower.includes('route')) {
    list.push({ label: 'Route Map Overlay', patch: { mapAnimation: 'route-draw' } });
  }
  if (lower.includes('bird') || lower.includes('condor')) {
    list.push({ label: 'Soaring Birds', patch: { objectMotion: 'birds' } });
  }
  if (lower.includes('dissolve')) {
    list.push({ label: 'Cross Dissolve', patch: { transitionIn: 'dissolve' } });
  } else if (lower.includes('wipe')) {
    list.push({ label: 'Wipe Left', patch: { transitionIn: 'wipe-left' } });
  } else if (lower.includes('iris')) {
    list.push({ label: 'Iris Reveal', patch: { transitionIn: 'iris' } });
  } else if (lower.includes('fade')) {
    list.push({ label: 'Fade Transition', patch: { transitionIn: 'fade' } });
  }
  if (lower.includes('typewriter')) {
    list.push({ label: 'Typewriter Title', patch: { animatedText: 'typewriter' } });
  } else if (lower.includes('slide')) {
    list.push({ label: 'Slide Title', patch: { animatedText: 'slide' } });
  }

  return list;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
