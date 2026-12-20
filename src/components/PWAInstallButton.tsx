import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center gap-1.5 rounded-lg border border-[#1d2942] bg-[#111a2d] text-[#f1f5fb] hover:border-[#f5b942]/60 hover:text-[#fcd378] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 text-xs font-medium' : 'min-h-[40px] px-3.5 text-xs font-medium'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-lg border border-[#f5b942]/50 bg-[#111a2d] min-h-[40px] px-3 text-xs font-semibold text-[#fcd378] hover:border-[#f5b942] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#1d2942] bg-[#0b111e] p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 id="ios-install-title" className="font-display text-base font-semibold text-[#f1f5fb]">
                  iPhone-এ Install করুন
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#111a2d] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#cbd5e1]">
                <li>
                  1. এই লিংকটি <strong className="text-[#fcd378]">Safari</strong> ব্রাউজারে খুলুন।
                </li>
                <li>
                  2. নিচের <strong className="text-[#fcd378]">Share (⬆︎)</strong> বাটনে ট্যাপ করুন।
                </li>
                <li>
                  3. নিচে স্ক্রল করে <strong className="text-[#fcd378]">Add to Home Screen</strong> সিলেক্ট করুন।
                </li>
                <li>
                  4. উপরের ডানদিকে <strong className="text-[#fcd378]">Add</strong> ট্যাপ করলেই iPhone-এ অ্যাপ হিসেবে যুক্ত হয়ে যাবে।
                </li>
              </ol>
              <p className="mt-4 rounded-lg border border-[#1d2942] bg-[#080d18] px-3 py-2 text-[11px] leading-relaxed text-[#94a3b8]">
                Open in Safari → tap Share → <strong className="text-[#cbd5e1]">Add to Home Screen</strong> → Add. (Messenger/WhatsApp in-app browser থেকে হবে না।)
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-lg bg-[#f5b942] text-[#060911] text-sm font-semibold hover:bg-[#fcd378] transition-colors cursor-pointer"
              >
                বুঝেছি / Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div
      role="status"
      className="fixed top-16 right-4 z-40 flex items-center gap-2 rounded-lg border border-[#ea7c1e]/50 bg-[#1d140a] px-3 py-2 text-xs font-medium text-[#fcd378]"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline mode — local rendering remains active</span>
    </div>
  );
};
