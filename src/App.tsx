import { useCallback, useEffect, useRef, useState } from 'react';
import { Clapperboard, Download, Layers, Mic, Wand2 } from 'lucide-react';
import { AnimationPanel } from './components/AnimationPanel';
import { ExportPanel } from './components/ExportPanel';
import { OneClickGeneratorPanel } from './components/OneClickGeneratorPanel';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProjectModal } from './components/ProjectModal';
import { SceneInspector } from './components/SceneInspector';
import { StudioHeader } from './components/StudioHeader';
import { TimelineStrip } from './components/TimelineStrip';
import { VideoPreview } from './components/VideoPreview';
import { VoicePanel } from './components/VoicePanel';
import {
  createBlankScene,
  createEmptyProject,
  createStarterProject,
  makeProjectId,
  makeSceneId,
} from './constants/presets';
import { exportVideo } from './engine/videoExporter';
import { speakPreview, stopSpeaking } from './engine/voiceEngine';
import {
  deleteProject,
  getActiveProjectId,
  getMediaBlob,
  listProjects,
  saveProject,
  setActiveProjectId,
} from './storage/projectStore';
import {
  ActivePanelTab,
  ExportProgressState,
  ExportSettings,
  ProjectRecord,
  SceneItem,
} from './types/studio';

const INITIAL_EXPORT_PROGRESS: ExportProgressState = {
  phase: 'idle',
  percent: 0,
  currentFrame: 0,
  totalFrames: 0,
  currentSceneIndex: 0,
  totalScenes: 0,
  elapsedSeconds: 0,
  etaSeconds: null,
  message: '',
};

export default function App() {
  const initialProjectRef = useRef<ProjectRecord | null>(null);
  if (!initialProjectRef.current) {
    initialProjectRef.current = createStarterProject();
  }
  const initialProject = initialProjectRef.current;

  const [projects, setProjects] = useState<ProjectRecord[]>(() => [initialProject]);
  const [activeProjectId, setActiveProjectIdState] = useState<string>(initialProject.id);
  const [activeSceneId, setActiveSceneId] = useState<string>(initialProject.scenes[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<ActivePanelTab>('generate');
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speechPreviewEnabled, setSpeechPreviewEnabled] = useState(true);
  const [exportProgress, setExportProgress] = useState<ExportProgressState>(INITIAL_EXPORT_PROGRESS);

  const rafRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const lastSpokenSceneRef = useRef<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioUrlRef = useRef<string | null>(null);
  const previewAudioKeyRef = useRef<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const loadedFromDbRef = useRef(false);

  const stopPreviewAudio = useCallback(() => {
    const el = previewAudioRef.current;
    if (el) {
      try {
        el.pause();
      } catch {
        // ignore
      }
    }
    if (previewAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(previewAudioUrlRef.current);
      } catch {
        // ignore
      }
      previewAudioUrlRef.current = null;
    }
    previewAudioKeyRef.current = null;
  }, []);

  useEffect(() => () => stopPreviewAudio(), [stopPreviewAudio]);

  // Hydrate projects from IndexedDB on boot with validation & safe fallback
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const saved = await listProjects();
        if (!active) return;
        const validSaved = Array.isArray(saved)
          ? saved
              .filter((p) => p && typeof p.id === 'string' && Array.isArray(p.scenes) && p.scenes.length > 0 && p.exportSettings)
              .map((p) => ({
                ...p,
                scenes: p.scenes.map((sc) => ({
                  ...sc,
                  voice: {
                    ...sc.voice,
                    soundEffect: sc.voice?.soundEffect ?? 'whoosh',
                    soundEffectVolume:
                      typeof sc.voice?.soundEffectVolume === 'number' ? sc.voice.soundEffectVolume : 0.35,
                  },
                })),
              }))
          : [];
        if (validSaved.length === 0) {
          loadedFromDbRef.current = true;
          try {
            await saveProject(initialProject);
          } catch {
            // keep working in memory when storage is blocked
          }
          return;
        }
        const preferredId = getActiveProjectId();
        const chosen = validSaved.find((p) => p.id === preferredId) ?? validSaved[0];
        setProjects(validSaved);
        setActiveProjectIdState(chosen.id);
        setActiveSceneId(chosen.scenes[0]?.id ?? '');
      } catch (err) {
        console.warn('Could not load saved local projects:', err);
      } finally {
        loadedFromDbRef.current = true;
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [initialProject]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const scenes = activeProject?.scenes ?? [];
  const activeSceneIndex = Math.max(
    0,
    scenes.findIndex((s) => s.id === activeSceneId)
  );
  const activeScene = scenes[activeSceneIndex] ?? scenes[0];

  const totalDuration = Math.max(
    0.5,
    scenes.reduce((acc, s) => acc + Math.max(0.5, s.duration), 0)
  );

  // Debounced auto-save active project to IndexedDB
  useEffect(() => {
    if (!loadedFromDbRef.current || !activeProject) return;
    setActiveProjectId(activeProject.id);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveProject(activeProject).catch(() => {});
    }, 350);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [activeProject]);

  // Playback loop with smooth rAF advancing and optional live TTS narration sync
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameMsRef.current = null;
      lastSpokenSceneRef.current = null;
      stopSpeaking();
      return;
    }

    const tick = (now: number) => {
      const last = lastFrameMsRef.current ?? now;
      const dt = Math.min(0.1, (now - last) / 1000);
      lastFrameMsRef.current = now;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          stopSpeaking();
          return 0;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, totalDuration]);

  // Trigger real synced WAV/recorded narration (or fallback browser TTS) during preview playback
  useEffect(() => {
    if (!isPlaying || !speechPreviewEnabled || scenes.length === 0) {
      stopPreviewAudio();
      stopSpeaking();
      lastSpokenSceneRef.current = null;
      return;
    }

    let acc = 0;
    let playingScene: SceneItem | null = null;
    let sceneTime = 0;
    for (const s of scenes) {
      const d = Math.max(0.5, s.duration);
      if (currentTime < acc + d) {
        playingScene = s;
        sceneTime = Math.max(0, currentTime - acc);
        break;
      }
      acc += d;
    }
    if (!playingScene) return;

    if (playingScene.id !== lastSpokenSceneRef.current) {
      lastSpokenSceneRef.current = playingScene.id;
      stopSpeaking();
      stopPreviewAudio();

      const blobKey = playingScene.voice.audioBlobKey;
      if (blobKey) {
        const targetSceneId = playingScene.id;
        const targetVol = Math.max(0, Math.min(1, playingScene.voice.audioVolume ?? 1));
        const startOffset = sceneTime;

        void getMediaBlob(blobKey).then((blob) => {
          if (!blob || lastSpokenSceneRef.current !== targetSceneId) return;
          stopPreviewAudio();
          const url = URL.createObjectURL(blob);
          const audio = previewAudioRef.current ?? new Audio();
          previewAudioRef.current = audio;
          previewAudioUrlRef.current = url;
          previewAudioKeyRef.current = blobKey;
          audio.src = url;
          audio.volume = targetVol;
          const applySeekAndPlay = () => {
            if (lastSpokenSceneRef.current !== targetSceneId) return;
            try {
              if (Number.isFinite(audio.duration) && startOffset < audio.duration) {
                audio.currentTime = startOffset;
              }
            } catch {
              // ignore seek before ready
            }
            void audio.play().catch(() => {
              // Autoplay may be gated by iOS Safari until direct user gesture
            });
          };
          if (audio.readyState >= 1) {
            applySeekAndPlay();
          } else {
            audio.onloadedmetadata = applySeekAndPlay;
            void audio.play().catch(() => {});
          }
        });
      } else if (playingScene.voiceover.trim()) {
        speakPreview(playingScene.voiceover, playingScene.voice);
      }
    } else if (
      playingScene.voice.audioBlobKey &&
      previewAudioRef.current &&
      previewAudioKeyRef.current === playingScene.voice.audioBlobKey &&
      !previewAudioRef.current.paused &&
      Math.abs(previewAudioRef.current.currentTime - sceneTime) > 0.85
    ) {
      try {
        if (sceneTime < (previewAudioRef.current.duration || Infinity)) {
          previewAudioRef.current.currentTime = sceneTime;
        }
      } catch {
        // ignore seek edge case
      }
    }
  }, [currentTime, isPlaying, speechPreviewEnabled, scenes, stopPreviewAudio]);

  const mutateActiveProject = useCallback(
    (updater: (proj: ProjectRecord) => ProjectRecord) => {
      if (!activeProject) return;
      const targetId = activeProject.id;
      setProjects((prev) =>
        prev.map((p) => (p.id === targetId ? { ...updater(p), updatedAt: Date.now() } : p))
      );
    },
    [activeProject]
  );

  const handleUpdateScene = useCallback(
    (patch: Partial<SceneItem>) => {
      if (!activeScene) return;
      mutateActiveProject((p) => ({
        ...p,
        scenes: p.scenes.map((s) =>
          s.id === activeScene.id ? { ...s, ...patch, updatedAt: Date.now() } : s
        ),
      }));
    },
    [activeScene, mutateActiveProject]
  );

  const handleUpdateExportSettings = useCallback(
    (patch: Partial<ExportSettings>) => {
      mutateActiveProject((p) => ({
        ...p,
        exportSettings: { ...p.exportSettings, ...patch },
      }));
    },
    [mutateActiveProject]
  );

  const jumpToSceneStart = useCallback(
    (sceneId: string) => {
      let acc = 0;
      for (const s of scenes) {
        if (s.id === sceneId) break;
        acc += Math.max(0.5, s.duration);
      }
      setCurrentTime(acc);
      lastSpokenSceneRef.current = null;
    },
    [scenes]
  );

  const handleSelectScene = (id: string, jump = false) => {
    setActiveSceneId(id);
    if (jump) jumpToSceneStart(id);
  };

  const handleAddScene = () => {
    const newScene = createBlankScene(scenes.length + 1);
    mutateActiveProject((p) => ({ ...p, scenes: [...p.scenes, newScene] }));
    setActiveSceneId(newScene.id);
    setCurrentTime(totalDuration);
    setActiveTab('scene');
  };

  const handleDuplicateScene = (id: string) => {
    const target = scenes.find((s) => s.id === id);
    if (!target) return;
    const copy: SceneItem = {
      ...target,
      id: makeSceneId(),
      title: `${target.title} Copy`,
      animation: { ...target.animation },
      voice: { ...target.voice },
      customStyle: { ...target.customStyle },
      updatedAt: Date.now(),
    };
    const idx = scenes.findIndex((s) => s.id === id);
    const nextScenes = [...scenes];
    nextScenes.splice(idx + 1, 0, copy);
    mutateActiveProject((p) => ({ ...p, scenes: nextScenes }));
    setActiveSceneId(copy.id);
  };

  const handleDeleteScene = (id: string) => {
    if (scenes.length <= 1) return;
    const nextScenes = scenes.filter((s) => s.id !== id);
    mutateActiveProject((p) => ({ ...p, scenes: nextScenes }));
    if (activeSceneId === id) {
      setActiveSceneId(nextScenes[0].id);
      setCurrentTime(0);
    }
  };

  const handleRegenerateScene = (id: string) => {
    mutateActiveProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) =>
        s.id === id ? { ...s, seed: Math.floor(Math.random() * 1000000), updatedAt: Date.now() } : s
      ),
    }));
  };

  const handleMoveScene = (id: string, dir: -1 | 1) => {
    const idx = scenes.findIndex((s) => s.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= scenes.length) return;
    const nextScenes = [...scenes];
    const [moved] = nextScenes.splice(idx, 1);
    nextScenes.splice(targetIdx, 0, moved);
    mutateActiveProject((p) => ({ ...p, scenes: nextScenes }));
  };

  const handleStepScene = (dir: -1 | 1) => {
    const nextIdx = Math.max(0, Math.min(scenes.length - 1, activeSceneIndex + dir));
    const target = scenes[nextIdx];
    if (target) {
      setActiveSceneId(target.id);
      jumpToSceneStart(target.id);
    }
  };

  const handleApplyGeneratedScene = useCallback(
    (generated: SceneItem, mode: 'replace' | 'append') => {
      setIsPlaying(false);
      stopSpeaking();
      lastSpokenSceneRef.current = null;

      if (mode === 'replace') {
        mutateActiveProject((p) => ({
          ...p,
          scenes: p.scenes.map((s) => (s.id === generated.id ? generated : s)),
        }));
        setActiveSceneId(generated.id);
        jumpToSceneStart(generated.id);
      } else {
        mutateActiveProject((p) => ({
          ...p,
          scenes: [...p.scenes, generated],
        }));
        setActiveSceneId(generated.id);
        setCurrentTime(totalDuration);
      }
    },
    [jumpToSceneStart, mutateActiveProject, totalDuration]
  );

  const runExport = async (
    targetScenes: SceneItem[],
    label: string,
    opts?: { switchToExportTab?: boolean }
  ): Promise<'done' | 'cancelled' | 'error'> => {
    setIsPlaying(false);
    stopSpeaking();
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    if (opts?.switchToExportTab !== false) {
      setActiveTab('export');
    }

    const safeBase =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'andes-video';

    const statusBox: { phase: ExportProgressState['phase'] } = { phase: 'error' };
    await exportVideo({
      scenes: targetScenes,
      settings: activeProject.exportSettings,
      outputFileBaseName: safeBase,
      signal: controller.signal,
      onProgress: (state) => {
        statusBox.phase = state.phase;
        setExportProgress(state);
      },
    });

    if (statusBox.phase === 'done') return 'done';
    if (statusBox.phase === 'cancelled' || controller.signal.aborted) return 'cancelled';
    return 'error';
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  // Project management handlers
  const handleCreateEmptyProject = () => {
    const next = createEmptyProject();
    setProjects((p) => [next, ...p]);
    setActiveProjectIdState(next.id);
    setActiveSceneId(next.scenes[0].id);
    setCurrentTime(0);
    setIsPlaying(false);
    void saveProject(next).catch(() => {});
  };

  const handleCreateDemoProject = () => {
    const next = createStarterProject();
    setProjects((p) => [next, ...p]);
    setActiveProjectIdState(next.id);
    setActiveSceneId(next.scenes[0].id);
    setCurrentTime(0);
    setIsPlaying(false);
    void saveProject(next).catch(() => {});
  };

  const handleDuplicateProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const copy: ProjectRecord = {
      ...target,
      id: makeProjectId(),
      name: `${target.name} Copy`,
      scenes: target.scenes.map((s) => ({ ...s, id: makeSceneId() })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setProjects((p) => [copy, ...p]);
    setActiveProjectIdState(copy.id);
    setActiveSceneId(copy.scenes[0]?.id ?? '');
    void saveProject(copy).catch(() => {});
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    const nextList = projects.filter((p) => p.id !== id);
    setProjects(nextList);
    void deleteProject(id).catch(() => {});
    if (activeProjectId === id) {
      setActiveProjectIdState(nextList[0].id);
      setActiveSceneId(nextList[0].scenes[0]?.id ?? '');
      setCurrentTime(0);
    }
  };

  const handleRenameProject = (id: string, name: string) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, name, updatedAt: Date.now() } : p)));
  };

  const handleImportProjectJson = (proj: ProjectRecord) => {
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectIdState(proj.id);
    setActiveSceneId(proj.scenes[0]?.id ?? '');
    setCurrentTime(0);
    void saveProject(proj).catch(() => {});
  };

  if (!activeProject || !activeScene) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060911] px-5 text-center text-[#f1f5fb]">
        <div className="w-full max-w-sm rounded-xl border border-[#1d2942] bg-[#0b111e] p-6">
          <h1 className="font-display text-lg font-semibold text-[#fcd378]">
            Andes AI Video Studio
          </h1>
          <p className="mt-2 text-xs text-[#94a3b8]">
            No active scene was found in this project. Load a sample project to start editing.
          </p>
          <button
            type="button"
            onClick={handleCreateDemoProject}
            className="mt-4 min-h-[44px] w-full rounded-lg bg-[#f5b942] text-sm font-semibold text-[#060911] hover:bg-[#fcd378] cursor-pointer"
          >
            Load Sample Project
          </button>
        </div>
      </div>
    );
  }

  const mobileTabs: Array<{ id: ActivePanelTab; label: string; icon: typeof Layers }> = [
    { id: 'generate', label: 'Generate', icon: Wand2 },
    { id: 'scene', label: 'Scene', icon: Layers },
    { id: 'voice', label: 'Voice', icon: Mic },
    { id: 'animate', label: 'Animate', icon: Clapperboard },
    { id: 'export', label: 'Export', icon: Download },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#060911] text-[#f1f5fb]">
      <StudioHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProjects={() => setProjectsModalOpen(true)}
        onQuickExport={() => {
          setActiveTab('export');
          if (window.innerWidth < 1024) {
            document.getElementById('studio-inspector-panel')?.scrollIntoView({ behavior: 'smooth' });
          }
        }}
      />

      <OfflineIndicator />

      {/* Main Responsive Workspace: Desktop 2-column NLE / Mobile stacked preview + thumb tabs */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_430px] gap-4 lg:gap-5 px-3 sm:px-5 lg:px-6 pt-4 pb-24 lg:pb-6">
        {/* Center Column: Large Video Preview + Multi-Scene Timeline */}
        <div className="flex min-w-0 flex-col gap-4">
          <VideoPreview
            scenes={scenes}
            activeSceneIndex={activeSceneIndex}
            currentTime={currentTime}
            isPlaying={isPlaying}
            aspectRatio={activeProject.exportSettings.aspectRatio}
            resolution={activeProject.exportSettings.resolution}
            includeCaptions={activeProject.exportSettings.includeCaptions}
            speechPreviewEnabled={speechPreviewEnabled}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeek={(t) => {
              setCurrentTime(t);
              lastSpokenSceneRef.current = null;
            }}
            onStepScene={handleStepScene}
            onToggleCaptions={() =>
              handleUpdateExportSettings({ includeCaptions: !activeProject.exportSettings.includeCaptions })
            }
            onToggleSpeechPreview={() => setSpeechPreviewEnabled((v) => !v)}
          />

          <TimelineStrip
            scenes={scenes}
            activeSceneId={activeScene.id}
            currentTime={currentTime}
            onSelectScene={handleSelectScene}
            onAddScene={handleAddScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onRegenerateScene={handleRegenerateScene}
            onMoveScene={handleMoveScene}
            onExportSingleScene={(sc) => void runExport([sc], `${activeProject.name}-${sc.title}`)}
          />

          {/* Compact Free-First Footer Note on Desktop */}
          <footer className="hidden lg:flex items-center justify-between gap-4 border-t border-[#1d2942] pt-3 text-[11px] text-[#64748b]">
            <span>{activeProject.name} · Saved locally in browser storage</span>
            <span>Local procedural rendering & Web Speech synthesis · No subscription</span>
          </footer>
        </div>

        {/* Right Column (Desktop) / Scroll Section (Mobile): Active Studio Inspector */}
        <aside
          id="studio-inspector-panel"
          aria-label="Studio inspector"
          className="flex flex-col rounded-xl border border-[#1d2942] bg-[#0b111e] overflow-hidden lg:max-h-[calc(100vh-5.5rem)] lg:sticky lg:top-[4.25rem]"
        >
          {/* Inspector Segmented Tab Switcher */}
          <div className="grid grid-cols-5 border-b border-[#1d2942] bg-[#080d18] p-1 gap-1 shrink-0">
            {mobileTabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex min-h-[40px] items-center justify-center rounded-md px-1 text-[11px] font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-[#142038] text-[#fcd378]'
                      : 'text-[#94a3b8] hover:text-[#f1f5fb]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto px-4 pt-4">
            {activeTab === 'generate' && (
              <OneClickGeneratorPanel
                activeScene={activeScene}
                exportSettings={activeProject.exportSettings}
                exportProgress={exportProgress}
                onUpdateExportSettings={handleUpdateExportSettings}
                onApplyGeneratedScene={handleApplyGeneratedScene}
                onRenderSceneToMP4={(sc) =>
                  runExport([sc], `${activeProject.name}-${sc.title}`, { switchToExportTab: false })
                }
                onExportFullProject={() => void runExport(scenes, activeProject.name)}
                onCancelExport={handleCancelExport}
              />
            )}
            {activeTab === 'scene' && (
              <SceneInspector
                scene={activeScene}
                sceneIndex={activeSceneIndex}
                onUpdateScene={handleUpdateScene}
                onRegenerateSeed={() => handleRegenerateScene(activeScene.id)}
              />
            )}
            {activeTab === 'voice' && (
              <VoicePanel scene={activeScene} onUpdateScene={handleUpdateScene} />
            )}
            {activeTab === 'animate' && (
              <AnimationPanel scene={activeScene} onUpdateScene={handleUpdateScene} />
            )}
            {activeTab === 'export' && (
              <ExportPanel
                projectName={activeProject.name}
                scenes={scenes}
                activeScene={activeScene}
                settings={activeProject.exportSettings}
                progress={exportProgress}
                onUpdateSettings={handleUpdateExportSettings}
                onExportFull={() => void runExport(scenes, activeProject.name)}
                onExportActiveScene={() =>
                  void runExport([activeScene], `${activeProject.name}-${activeScene.title}`)
                }
                onCancelExport={handleCancelExport}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Mobile Bottom Thumb-Zone Tab Bar (hidden on lg+) */}
      <nav
        aria-label="Studio tools"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 items-center border-t border-[#1d2942] bg-[#060911]/95 backdrop-blur-md lg:hidden pb-safe"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                document
                  .getElementById('studio-inspector-panel')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'text-[#f5b942]' : 'text-[#94a3b8]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <ProjectModal
        isOpen={projectsModalOpen}
        projects={projects}
        activeProjectId={activeProject.id}
        onClose={() => setProjectsModalOpen(false)}
        onSelectProject={(id) => {
          const chosen = projects.find((p) => p.id === id);
          if (chosen) {
            setActiveProjectIdState(chosen.id);
            setActiveSceneId(chosen.scenes[0]?.id ?? '');
            setCurrentTime(0);
            setIsPlaying(false);
          }
        }}
        onRenameProject={handleRenameProject}
        onCreateEmpty={handleCreateEmptyProject}
        onCreateDemo={handleCreateDemoProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onImportProjectJson={handleImportProjectJson}
      />
    </div>
  );
}
