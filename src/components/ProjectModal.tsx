import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, FilePlus2, FolderPlus, Trash2, Upload, X } from 'lucide-react';
import { formatTimecode } from '../constants/presets';
import { estimateStorageUsage, exportProjectJson } from '../storage/projectStore';
import { ProjectRecord } from '../types/studio';

interface ProjectModalProps {
  isOpen: boolean;
  projects: ProjectRecord[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onCreateEmpty: () => void;
  onCreateDemo: () => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onImportProjectJson: (proj: ProjectRecord) => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onRenameProject,
  onCreateEmpty,
  onCreateDemo,
  onDuplicateProject,
  onDeleteProject,
  onImportProjectJson,
}) => {
  const [storageInfo, setStorageInfo] = useState<{ usageMB: number; quotaMB: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      void estimateStorageUsage().then(setStorageInfo);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProjectRecord;
      if (!parsed || !Array.isArray(parsed.scenes) || !parsed.name) {
        setImportError('Invalid project JSON file.');
        return;
      }
      onImportProjectJson({
        ...parsed,
        id: `proj_${Date.now().toString(36)}`,
        updatedAt: Date.now(),
      });
    } catch {
      setImportError('Could not read project JSON file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-2xl sm:rounded-xl border border-[#1d2942] bg-[#0b111e] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1d2942] px-5 py-4">
          <div>
            <h2 id="projects-modal-title" className="font-display text-lg font-semibold text-[#f1f5fb]">
              Local Projects
            </h2>
            {storageInfo && (
              <p className="text-[11px] font-mono tabular-nums text-[#94a3b8]">
                Browser storage: {storageInfo.usageMB} MB used of ~{storageInfo.quotaMB} MB
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#111a2d] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-[#1d2942] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onCreateEmpty();
              onClose();
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#f5b942] px-3.5 text-xs font-semibold text-[#060911] hover:bg-[#fcd378] cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Empty</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateDemo();
              onClose();
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] px-3.5 text-xs font-medium text-[#f1f5fb] hover:border-[#f5b942]/60 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Load Sample</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImport(e)}
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-xs font-medium text-[#cbd5e1] hover:border-[#2c3f63] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {importError && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {importError}
            </div>
          )}
          {projects.map((p) => {
            const isActive = p.id === activeProjectId;
            const totalDur = p.scenes.reduce((s, sc) => s + Math.max(0.5, sc.duration), 0);
            const isEditing = editingId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 ${
                  isActive ? 'border-[#f5b942] bg-[#131f36]' : 'border-[#1d2942] bg-[#080d18]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (draftName.trim()) onRenameProject(p.id, draftName.trim());
                        setEditingId(null);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => {
                          if (draftName.trim()) onRenameProject(p.id, draftName.trim());
                          setEditingId(null);
                        }}
                        className="w-full rounded border border-[#f5b942] bg-[#060911] px-2 py-1 text-sm text-white focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(p.id);
                        onClose();
                      }}
                      onDoubleClick={() => {
                        setEditingId(p.id);
                        setDraftName(p.name);
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className={`truncate text-sm font-semibold ${isActive ? 'text-[#fcd378]' : 'text-[#f1f5fb]'}`}>
                        {p.name}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#94a3b8]">
                        {p.scenes.length} {p.scenes.length === 1 ? 'scene' : 'scenes'} · {formatTimecode(totalDur)} · {p.exportSettings.aspectRatio}
                      </div>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(p.id);
                      setDraftName(p.name);
                    }}
                    className="rounded px-2 py-1.5 text-[11px] text-[#94a3b8] hover:bg-[#1d2942] hover:text-white cursor-pointer"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => exportProjectJson(p)}
                    title="Export project JSON backup"
                    aria-label="Export project JSON"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProject(p.id)}
                    title="Duplicate project"
                    aria-label="Duplicate project"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-[#1d2942] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={projects.length <= 1}
                    onClick={() => onDeleteProject(p.id)}
                    title="Delete project"
                    aria-label="Delete project"
                    className="flex h-8 w-8 items-center justify-center rounded text-[#94a3b8] hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
