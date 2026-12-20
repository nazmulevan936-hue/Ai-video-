import React from 'react';
import { FolderOpen } from 'lucide-react';
import { ActivePanelTab } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';

interface StudioHeaderProps {
  activeTab: ActivePanelTab;
  onSelectTab: (tab: ActivePanelTab) => void;
  onOpenProjects: () => void;
  onQuickExport: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  activeTab,
  onSelectTab,
  onOpenProjects,
  onQuickExport,
}) => {
  const navItems: Array<{ id: ActivePanelTab; label: string }> = [
    { id: 'generate', label: 'Generate' },
    { id: 'scene', label: 'Scene' },
    { id: 'voice', label: 'Voice' },
    { id: 'animate', label: 'Animate' },
    { id: 'export', label: 'Export' },
  ];

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#1d2942] bg-[#060911]/95 px-4 lg:px-6 backdrop-blur-md pt-safe">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('generate')}
        className="font-display text-lg font-bold tracking-tight text-[#f1f5fb] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#fcd378] transition-colors"
      >
        Andes Studio
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-sm font-medium" aria-label="Workspace sections">
        <button
          type="button"
          onClick={onOpenProjects}
          className="text-[#94a3b8] hover:text-[#f1f5fb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Projects
        </button>
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-[#f5b942]' : 'text-[#94a3b8] hover:text-[#f1f5fb]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute -bottom-[17px] left-0 right-0 h-[2px] bg-[#f5b942]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Mobile project trigger + PWA install + single primary action */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenProjects}
          aria-label="Open projects"
          className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-[#1d2942] bg-[#0b111e] text-[#cbd5e1] hover:text-[#f5b942] cursor-pointer"
        >
          <FolderOpen className="w-4 h-4" />
        </button>
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={onQuickExport}
          className="min-h-[38px] rounded-lg bg-[#f5b942] px-2.5 sm:px-4 text-xs font-semibold text-[#060911] hover:bg-[#fcd378] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="sm:hidden">Export</span>
          <span className="hidden sm:inline">Export MP4</span>
        </button>
      </div>
    </header>
  );
};
