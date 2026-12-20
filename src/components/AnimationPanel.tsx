import React from 'react';
import {
  AnimationConfig,
  CameraPan,
  CameraTilt,
  CameraZoom,
  CharacterAnim,
  MapAnim,
  ObjectAnim,
  ParticleAnim,
  SceneItem,
  TextAnim,
  TransitionId,
  WalkAnim,
} from '../types/studio';

interface AnimationPanelProps {
  scene: SceneItem;
  onUpdateScene: (patch: Partial<SceneItem>) => void;
}

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (val: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-[#cbd5e1]">{label}</span>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`min-h-[40px] rounded-lg border px-2 text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                active
                  ? 'border-[#f5b942] bg-[#f5b942]/15 text-[#fcd378]'
                  : 'border-[#1d2942] bg-[#080d18] text-[#cbd5e1] hover:border-[#2c3f63]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const AnimationPanel: React.FC<AnimationPanelProps> = ({ scene, onUpdateScene }) => {
  const anim = scene.animation;
  const updateAnim = (patch: Partial<AnimationConfig>) => {
    onUpdateScene({ animation: { ...anim, ...patch } });
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      <div className="flex flex-col gap-4">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Camera motion</span>

        <SegmentedRow<CameraZoom>
          label="Camera Zoom"
          value={anim.zoom}
          onChange={(zoom) => updateAnim({ zoom })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'in', label: 'Zoom In' },
            { id: 'out', label: 'Zoom Out' },
            { id: 'pulse', label: 'Pulse' },
          ]}
        />

        <SegmentedRow<CameraPan>
          label="Pan Left / Right"
          value={anim.pan}
          onChange={(pan) => updateAnim({ pan })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'left', label: 'Pan Left' },
            { id: 'right', label: 'Pan Right' },
          ]}
        />

        <SegmentedRow<CameraTilt>
          label="Tilt"
          value={anim.tilt}
          onChange={(tilt) => updateAnim({ tilt })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'up', label: 'Tilt Up' },
            { id: 'down', label: 'Tilt Down' },
          ]}
        />
      </div>

      <div className="flex flex-col gap-4 border-t border-[#1d2942] pt-4">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Characters & objects</span>

        <SegmentedRow<CharacterAnim>
          label="Character Animation"
          value={anim.character}
          onChange={(character) => updateAnim({ character })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'idle', label: 'Idle' },
            { id: 'wave', label: 'Wave' },
            { id: 'present', label: 'Present' },
          ]}
        />

        <SegmentedRow<WalkAnim>
          label="Walking Animation"
          value={anim.walking}
          onChange={(walking) => updateAnim({ walking })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'left-to-right', label: 'Left → Right' },
            { id: 'right-to-left', label: 'Right → Left' },
          ]}
        />

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Object Movement</span>
          <select
            value={anim.objectMotion}
            onChange={(e) => updateAnim({ objectMotion: e.target.value as ObjectAnim })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="none" className="bg-[#0b111e]">Off</option>
            <option value="birds" className="bg-[#0b111e]">Soaring Birds / Condors</option>
            <option value="orbit" className="bg-[#0b111e]">Orbital Track</option>
            <option value="float" className="bg-[#0b111e]">Floating Markers</option>
            <option value="cross" className="bg-[#0b111e]">Light Streak Across Frame</option>
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-4 border-t border-[#1d2942] pt-4">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Graphics & atmosphere</span>

        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#cbd5e1]">Animated title text</span>
            <input
              type="text"
              value={anim.titleText}
              onChange={(e) => updateAnim({ titleText: e.target.value })}
              placeholder="Optional scene headline overlay"
              className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] placeholder:text-[#475569] focus:border-[#f5b942] focus:outline-none"
            />
          </label>
          <select
            aria-label="Animated text style"
            value={anim.animatedText}
            onChange={(e) => updateAnim({ animatedText: e.target.value as TextAnim })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="none" className="bg-[#0b111e]">No title animation</option>
            <option value="fade-up" className="bg-[#0b111e]">Fade Up</option>
            <option value="typewriter" className="bg-[#0b111e]">Typewriter Reveal</option>
            <option value="slide" className="bg-[#0b111e]">Cinematic Slide</option>
            <option value="zoom" className="bg-[#0b111e]">Kinetic Zoom</option>
          </select>
        </div>

        <SegmentedRow<MapAnim>
          label="Map Animation"
          value={anim.mapAnimation}
          onChange={(mapAnimation) => updateAnim({ mapAnimation })}
          options={[
            { id: 'none', label: 'Off' },
            { id: 'route-draw', label: 'Route' },
            { id: 'radar-ping', label: 'Radar' },
            { id: 'globe-grid', label: 'Globe' },
          ]}
        />

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Particles</span>
          <select
            value={anim.particles}
            onChange={(e) => updateAnim({ particles: e.target.value as ParticleAnim })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="none" className="bg-[#0b111e]">Off</option>
            <option value="dust" className="bg-[#0b111e]">Golden Dust Motes</option>
            <option value="mist" className="bg-[#0b111e]">Drifting Mountain Mist</option>
            <option value="snow" className="bg-[#0b111e]">Snowfall</option>
            <option value="rain" className="bg-[#0b111e]">Rain Streaks</option>
            <option value="embers" className="bg-[#0b111e]">Warm Embers</option>
            <option value="stars" className="bg-[#0b111e]">Twinkling Stars</option>
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-4 border-t border-[#1d2942] pt-4">
        <span className="text-xs font-semibold tracking-wide text-[#f5b942]">Transitions & captions</span>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[#cbd5e1]">Cinematic Transition In</span>
          <select
            value={anim.transitionIn}
            onChange={(e) => updateAnim({ transitionIn: e.target.value as TransitionId })}
            className="min-h-[44px] w-full rounded-lg border border-[#1d2942] bg-[#080d18] px-3 text-sm text-[#f1f5fb] focus:border-[#f5b942] focus:outline-none"
          >
            <option value="cut" className="bg-[#0b111e]">Hard Cut</option>
            <option value="fade" className="bg-[#0b111e]">Fade from Black</option>
            <option value="dissolve" className="bg-[#0b111e]">Cross Dissolve</option>
            <option value="wipe-left" className="bg-[#0b111e]">Gold Wipe Left</option>
            <option value="iris" className="bg-[#0b111e]">Iris Reveal</option>
            <option value="zoom-blur" className="bg-[#0b111e]">Soft Zoom Fade</option>
          </select>
        </label>

        {anim.transitionIn !== 'cut' && (
          <label className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
              <span>Transition duration</span>
              <span className="font-mono tabular-nums text-[#f5b942]">
                {anim.transitionDuration.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.5}
              step={0.1}
              value={anim.transitionDuration}
              onChange={(e) => updateAnim({ transitionDuration: Number(e.target.value) })}
            />
          </label>
        )}

        <label className="flex min-h-[44px] items-center justify-between rounded-lg border border-[#1d2942] bg-[#080d18] px-3 cursor-pointer">
          <span className="text-xs font-medium text-[#f1f5fb]">Show captions on this scene</span>
          <input
            type="checkbox"
            checked={scene.showCaptions}
            onChange={(e) => onUpdateScene({ showCaptions: e.target.checked })}
            className="h-4 w-4 accent-[#f5b942]"
          />
        </label>
      </div>
    </div>
  );
};
