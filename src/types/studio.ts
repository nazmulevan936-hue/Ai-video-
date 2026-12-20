export type VisualStyleId =
  | '2d-cartoon'
  | '3d-cartoon'
  | 'anime'
  | 'pixar-3d'
  | 'realistic-human'
  | 'historical-doc'
  | 'cinematic-doc'
  | 'isometric-info'
  | 'watercolor'
  | 'sketch'
  | 'custom';

export type VoiceProfileId =
  | 'male'
  | 'female'
  | 'deep-narrator'
  | 'warm-storyteller'
  | 'cartoon'
  | 'childlike';

export type EmotionId =
  | 'neutral'
  | 'calm'
  | 'dramatic'
  | 'joyful'
  | 'urgent'
  | 'mysterious';

export type CameraZoom = 'none' | 'in' | 'out' | 'pulse';
export type CameraPan = 'none' | 'left' | 'right';
export type CameraTilt = 'none' | 'up' | 'down';
export type CharacterAnim = 'none' | 'idle' | 'wave' | 'present';
export type WalkAnim = 'none' | 'left-to-right' | 'right-to-left';
export type ObjectAnim = 'none' | 'orbit' | 'float' | 'cross' | 'birds';
export type TextAnim = 'none' | 'fade-up' | 'typewriter' | 'slide' | 'zoom';
export type MapAnim = 'none' | 'route-draw' | 'radar-ping' | 'globe-grid';
export type ParticleAnim = 'none' | 'dust' | 'snow' | 'rain' | 'embers' | 'stars' | 'mist';
export type TransitionId = 'cut' | 'fade' | 'dissolve' | 'wipe-left' | 'iris' | 'zoom-blur';

export type AspectRatioId = '16:9' | '9:16' | '1:1';
export type ResolutionId = '720p' | '1080p' | '4k';

export interface CustomStylePalette {
  skyTop: string;
  skyBottom: string;
  primary: string;
  secondary: string;
  accent: string;
  outline: boolean;
  grain: number; // 0..1
  vignette: number; // 0..1
  letterbox: boolean;
}

export interface AnimationConfig {
  zoom: CameraZoom;
  pan: CameraPan;
  tilt: CameraTilt;
  character: CharacterAnim;
  walking: WalkAnim;
  objectMotion: ObjectAnim;
  animatedText: TextAnim;
  titleText: string;
  mapAnimation: MapAnim;
  particles: ParticleAnim;
  transitionIn: TransitionId;
  transitionDuration: number; // seconds
}

export type SoundEffectId =
  | 'none'
  | 'whoosh'
  | 'cinematic-boom'
  | 'rain-ambience'
  | 'wind-gusts'
  | 'footsteps'
  | 'camera-shutter';

export type AmbientBedId =
  | 'none'
  | 'warm-pad'
  | 'wind-highland'
  | 'cinematic-pulse'
  | 'epic-horizon';

export interface SceneVoiceConfig {
  profile: VoiceProfileId;
  language: string;
  voiceURI: string;
  speed: number; // 0.5..2.0
  emotion: EmotionId;
  ambientBed: AmbientBedId;
  ambientVolume: number; // 0..1
  soundEffect: SoundEffectId;
  soundEffectVolume: number; // 0..1
  audioMode: 'tts-preview' | 'ai-tts' | 'recorded' | 'uploaded' | 'ambient-only';
  audioBlobKey?: string;
  audioDuration?: number;
  audioFileName?: string;
  audioVolume: number; // 0..1
}

export interface SceneItem {
  id: string;
  title: string;
  voiceover: string;
  visualPrompt: string;
  motionEdit: string;
  style: VisualStyleId;
  customStyle: CustomStylePalette;
  duration: number; // seconds (2..180)
  animation: AnimationConfig;
  voice: SceneVoiceConfig;
  seed: number; // regenerated when user hits Regenerate Scene
  mediaType: 'procedural' | 'image' | 'video';
  mediaUrl?: string; // built-in local asset path (same-origin)
  mediaBlobKey?: string; // IndexedDB key for user-uploaded image/video
  mediaFileName?: string;
  mediaNaturalWidth?: number;
  mediaNaturalHeight?: number;
  showCaptions: boolean;
  updatedAt: number;
}

export interface ExportSettings {
  resolution: ResolutionId;
  aspectRatio: AspectRatioId;
  fps: 24 | 30 | 60;
  includeCaptions: boolean;
  includeAmbient: boolean;
  bitrateMbps: number;
}

export interface ProjectRecord {
  id: string;
  name: string;
  scenes: SceneItem[];
  exportSettings: ExportSettings;
  createdAt: number;
  updatedAt: number;
}

export interface StudioDimensions {
  width: number;
  height: number;
}

export interface VisualStyleDefinition {
  id: VisualStyleId;
  name: string;
  description: string;
  palette: CustomStylePalette;
  swatches: [string, string, string];
  isStylizedHumanNote?: boolean;
}

export interface VoiceProfileDefinition {
  id: VoiceProfileId;
  name: string;
  description: string;
  rateFactor: number;
  pitch: number;
  preferGender: 'male' | 'female' | 'any';
  sampleLine: string;
}

export interface ExportCapabilityReport {
  method: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm' | 'unsupported';
  container: 'mp4' | 'webm' | 'none';
  videoCodecLabel: string;
  audioCodecLabel: string;
  requestedWidth: number;
  requestedHeight: number;
  actualWidth: number;
  actualHeight: number;
  supportsRequestedResolution: boolean;
  supports4K: boolean;
  supportsAAC: boolean;
  supportsH264: boolean;
  notes: string[];
  estimatedMemoryMB: number;
  isMemoryRisky: boolean;
}

export interface ExportProgressState {
  phase: 'idle' | 'preparing' | 'audio' | 'encoding' | 'muxing' | 'done' | 'error' | 'cancelled';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  currentSceneIndex: number;
  totalScenes: number;
  elapsedSeconds: number;
  etaSeconds: number | null;
  message: string;
  actualResolution?: string;
  actualCodec?: string;
  container?: 'mp4' | 'webm';
  outputBlobUrl?: string;
  outputFileName?: string;
  outputSizeBytes?: number;
  error?: string;
}

export interface DetectedMotionDirective {
  label: string;
  patch: Partial<AnimationConfig>;
}

export type ActivePanelTab = 'generate' | 'scene' | 'voice' | 'animate' | 'export';
