import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client for text planning
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.8 TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const VOICE_MAP: Record<string, { voice: string; styleHint: string }> = {
  male: { voice: 'Fenrir', styleHint: 'Clear, natural male narrator voice' },
  female: { voice: 'Kore', styleHint: 'Clear, articulate female narrator voice' },
  'deep-narrator': { voice: 'Charon', styleHint: 'Deep, authoritative documentary narrator with measured pacing' },
  'warm-storyteller': { voice: 'Zephyr', styleHint: 'Warm, expressive storyteller with gentle cadence' },
  cartoon: { voice: 'Puck', styleHint: 'Playful, energetic cartoon character voice with bright inflection' },
  childlike: { voice: 'Puck', styleHint: 'Light, youthful, curious childlike voice' },
};

const EMOTION_STYLE: Record<string, string> = {
  neutral: 'balanced and natural tone',
  calm: 'calm, serene, unhurried delivery',
  dramatic: 'dramatic, cinematic documentary gravity',
  joyful: 'bright, uplifting, joyful energy',
  urgent: 'focused, urgent, brisk pacing',
  mysterious: 'mysterious, atmospheric, hushed intrigue',
};

const app = express();
app.use(express.json({ limit: '1mb' }));

// Health & capability endpoint (never exposes secrets)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'andes-ai-video-studio' });
});

app.get('/manifest.webmanifest', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.json({
    id: '/',
    name: 'Andes AI Video Studio',
    short_name: 'Andes Studio',
    description:
      'Mobile-first AI & procedural video studio with 11 visual styles, English & Bengali narration, timeline editor, and real MP4 export.',
    start_url: '/',
    display: 'standalone',
    background_color: '#060911',
    theme_color: '#060911',
    lang: 'en',
    scope: '/',
    orientation: 'any',
    icons: [
      { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  });
});

app.get('/api/studio/capabilities', (_req, res) => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  res.json({
    plannerAvailable: hasKey,
    ttsAvailable: hasKey,
    cloudVideoAvailable: false,
    supportedLanguages: ['en-US', 'en-GB', 'bn-BD', 'bn-IN', 'hi-IN', 'es-ES', 'fr-FR', 'de-DE', 'pt-BR', 'ja-JP', 'ar-SA'],
    cloudVideoNote: 'Procedural animation is used by default in free-first mode. Paid cloud video generation is never invoked without explicit user permission.',
  });
});

// Free-tier prompt interpreter: converts [VOICEOVER], [AI VISUAL PROMPT], [MOTION / EDIT] into studio settings
// Never alters or adds to the user's voiceover narration text.
app.post('/api/studio/plan', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Server planning API is unavailable. Using local parser.' });
      return;
    }

    const voiceover = typeof req.body?.voiceover === 'string' ? req.body.voiceover.slice(0, 4000) : '';
    const visualPrompt = typeof req.body?.visualPrompt === 'string' ? req.body.visualPrompt.slice(0, 2000) : '';
    const motionEdit = typeof req.body?.motionEdit === 'string' ? req.body.motionEdit.slice(0, 2000) : '';

    if (!voiceover.trim() && !visualPrompt.trim() && !motionEdit.trim()) {
      res.status(400).json({ error: 'Provide at least one input before planning.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a video studio director that maps a user scene description (in English, Bengali, or any language) into structured JSON settings for a procedural video editor. Never translate, rewrite, expand, or invent voiceover dialogue. Choose exact allowed enum values only.',
      input: [
        'Analyze these three inputs and choose the best matching visual style, camera motion, animation, particles, sound effect, background music mood, emotion, transition, and a short 2-5 word title.',
        `[VOICEOVER]\n${voiceover || '(empty)'}`,
        `[AI VISUAL PROMPT]\n${visualPrompt || '(empty)'}`,
        `[MOTION / EDIT]\n${motionEdit || '(empty)'}`,
      ].join('\n\n'),
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            style: {
              type: 'string',
              enum: [
                'cinematic-doc',
                'historical-doc',
                '2d-cartoon',
                '3d-cartoon',
                'anime',
                'pixar-3d',
                'realistic-human',
                'isometric-info',
                'watercolor',
                'sketch',
              ],
            },
            zoom: { type: 'string', enum: ['none', 'in', 'out', 'pulse'] },
            pan: { type: 'string', enum: ['none', 'left', 'right'] },
            tilt: { type: 'string', enum: ['none', 'up', 'down'] },
            character: { type: 'string', enum: ['none', 'idle', 'wave', 'present'] },
            walking: { type: 'string', enum: ['none', 'left-to-right', 'right-to-left'] },
            objectMotion: { type: 'string', enum: ['none', 'orbit', 'float', 'cross', 'birds'] },
            animatedText: { type: 'string', enum: ['none', 'fade-up', 'typewriter', 'slide', 'zoom'] },
            mapAnimation: { type: 'string', enum: ['none', 'route-draw', 'radar-ping', 'globe-grid'] },
            particles: { type: 'string', enum: ['none', 'dust', 'snow', 'rain', 'embers', 'stars', 'mist'] },
            transitionIn: { type: 'string', enum: ['cut', 'fade', 'dissolve', 'wipe-left', 'iris', 'zoom-blur'] },
            emotion: { type: 'string', enum: ['neutral', 'calm', 'dramatic', 'joyful', 'urgent', 'mysterious'] },
            soundEffect: {
              type: 'string',
              enum: ['none', 'whoosh', 'cinematic-boom', 'rain-ambience', 'wind-gusts', 'footsteps', 'camera-shutter'],
            },
            ambientBed: {
              type: 'string',
              enum: ['none', 'wind-highland', 'warm-pad', 'cinematic-pulse', 'epic-horizon'],
            },
            summary: { type: 'string' },
          },
          required: [
            'title',
            'style',
            'zoom',
            'pan',
            'tilt',
            'character',
            'walking',
            'objectMotion',
            'animatedText',
            'mapAnimation',
            'particles',
            'transitionIn',
            'emotion',
            'soundEffect',
            'ambientBed',
            'summary',
          ],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Planner returned an empty response.' });
      return;
    }
    const plan = JSON.parse(raw);
    res.json({ plan, source: 'gemini-helium' });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : 'Unable to analyze scene inputs.';
    if (status === 429) {
      res.status(429).json({ error: 'Free planning quota temporarily reached. Falling back to local parser.' });
      return;
    }
    res.status(500).json({ error: message });
  }
});

// Free-tier neural TTS narration endpoint using gemini-3.8-flash-lite-tts (returns complete audio/wav)
app.post('/api/studio/tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Server narration TTS is unavailable.' });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 3500) : '';
    if (!text) {
      res.status(400).json({ error: 'Voiceover text is required to synthesize narration audio.' });
      return;
    }

    const profileId = typeof req.body?.profile === 'string' ? req.body.profile : 'deep-narrator';
    const emotionId = typeof req.body?.emotion === 'string' ? req.body.emotion : 'neutral';
    const language = typeof req.body?.language === 'string' ? req.body.language.slice(0, 16) : 'en-US';
    const voiceSpec = VOICE_MAP[profileId] ?? VOICE_MAP['deep-narrator'];
    const emotionHint = EMOTION_STYLE[emotionId] ?? EMOTION_STYLE.neutral;

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${voiceSpec.styleHint}, ${emotionHint}`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language,
            voice: voiceSpec.voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'TTS model returned no audio data.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      voiceName: voiceSpec.voice,
      model: 'gemini-3.8-flash-lite-tts',
    });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : 'TTS synthesis failed.';
    if (status === 429) {
      res.status(429).json({
        error: 'TTS rate limit reached. Try again shortly or use mic recording / uploaded audio.',
      });
      return;
    }
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Andes AI Video Studio running on http://localhost:${PORT}`);
  });
}

void startServer();
