import { useState } from 'react';
import { ArrowLeft, Check, Play } from 'lucide-react';
import {
  BODY_KIT_STYLES,
  PAINT_FINISHES,
  PAINT_SWATCHES,
  RIM_COLORS,
  RIM_STYLES,
  SPOILER_STYLES,
  UPGRADE_COST,
  VEHICLES,
  getEffectivePerformance,
} from '../game/catalog';
import { CarCustomization, SavedProgress, UpgradeLevels } from '../game/types';

interface GarageModalProps {
  progress: SavedProgress;
  onSelectVehicle: (vehicleId: string) => void;
  onUpdateCustomization: (vehicleId: string, partial: Partial<CarCustomization>) => void;
  onPurchaseUpgrade: (vehicleId: string, key: keyof UpgradeLevels, cost: number) => boolean;
  onDrive: () => void;
  onBack: () => void;
}

type GarageTab = 'paint' | 'aero' | 'wheels' | 'upgrades';

const UPGRADE_ITEMS: { key: keyof UpgradeLevels; label: string; desc: string }[] = [
  { key: 'engine', label: 'Engine', desc: 'Horsepower & top speed' },
  { key: 'turbo', label: 'Turbocharger', desc: 'Boost thrust & reserve' },
  { key: 'tires', label: 'Tires', desc: 'Cornering grip & off-road bite' },
  { key: 'suspension', label: 'Suspension', desc: 'Stability & turn-in response' },
  { key: 'brakes', label: 'Brakes', desc: 'Stopping power' },
];

export function GarageModal({
  progress,
  onSelectVehicle,
  onUpdateCustomization,
  onPurchaseUpgrade,
  onDrive,
  onBack,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>('paint');
  const spec = VEHICLES.find((v) => v.id === progress.selectedVehicleId) ?? VEHICLES[0];
  const cust = progress.customizations[spec.id] ?? spec.defaultCustomization;
  const eff = getEffectivePerformance(spec, cust);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Subtle right-side & bottom gradient so live 3D car center stays bright and unobstructed */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 w-[440px] bg-gradient-to-l from-black/75 via-black/40 to-transparent pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 to-transparent pointer-events-none"
      />

      {/* Top-Left Header */}
      <div className="absolute top-5 left-5 flex items-center gap-4 pointer-events-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-950/75 hover:bg-zinc-900 border border-white/12 backdrop-blur-md text-xs text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
        <div>
          <div className="font-display text-2xl font-bold text-white leading-tight">{spec.name}</div>
          <div className="text-xs text-zinc-300 capitalize">
            {spec.vehicleClass} · Drag viewport to orbit
          </div>
        </div>
      </div>

      {/* Top-Right Credits + Drive */}
      <div className="absolute top-5 right-5 flex items-center gap-3 pointer-events-auto">
        <div className="px-3.5 py-2 rounded-lg bg-zinc-950/75 border border-white/12 backdrop-blur-md font-mono-num text-sm font-bold text-amber-400">
          ${progress.credits.toLocaleString()}
        </div>
        <button
          type="button"
          onClick={onDrive}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-sm transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Drive
        </button>
      </div>

      {/* Right-Side Customization Panel */}
      <div className="absolute top-20 right-5 bottom-32 w-[340px] rounded-2xl bg-zinc-950/82 border border-white/12 backdrop-blur-md flex flex-col overflow-hidden pointer-events-auto shadow-2xl">
        {/* Compact Performance Bars */}
        <div className="px-4 pt-4 pb-3 border-b border-white/10">
          <div className="grid grid-cols-3 gap-2 text-center font-mono-num mb-3">
            <div>
              <div className="text-[10px] text-zinc-400">Power</div>
              <div className="font-display text-base font-bold text-white">{eff.maxPowerHp} hp</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">Top Speed</div>
              <div className="font-display text-base font-bold text-white">{eff.topSpeedKmh}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">Mass</div>
              <div className="font-display text-base font-bold text-white">{eff.massKg} kg</div>
            </div>
          </div>

          <div className="space-y-1.5 text-[11px]">
            {[
              { label: 'Speed', val: Math.min(100, (eff.topSpeedKmh / 420) * 100) },
              { label: 'Launch', val: Math.min(100, (eff.acceleration / 30) * 100) },
              { label: 'Handling', val: Math.min(100, (eff.grip / 1.85) * 100) },
              { label: 'Off-Road', val: Math.min(100, eff.offroadGrip * 75) },
            ].map((bar) => (
              <div key={bar.label} className="flex items-center gap-2">
                <span className="w-16 text-zinc-400">{bar.label}</span>
                <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${bar.val}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="grid grid-cols-4 border-b border-white/10 text-xs font-medium">
          {(
            [
              { id: 'paint', label: 'Paint' },
              { id: 'aero', label: 'Aero' },
              { id: 'wheels', label: 'Wheels' },
              { id: 'upgrades', label: 'Tune' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'text-amber-400 border-b-2 border-amber-400 bg-white/5'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto solara-scroll p-4 space-y-4">
          {tab === 'paint' && (
            <>
              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Finish</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PAINT_FINISHES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onUpdateCustomization(spec.id, { finish: f.id })}
                      className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        cust.finish === f.id
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'bg-white/8 text-zinc-200 hover:bg-white/14'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Body Color</div>
                <div className="grid grid-cols-4 gap-2">
                  {PAINT_SWATCHES.map((sw) => {
                    const active = cust.colorHex.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() => onUpdateCustomization(spec.id, { colorHex: sw.hex })}
                        className={`h-9 rounded-lg border-2 transition-transform hover:scale-105 flex items-center justify-center cursor-pointer ${
                          active ? 'border-white scale-105' : 'border-white/15'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      >
                        {active && (
                          <Check
                            className={`w-4 h-4 ${
                              sw.hex === '#eceef1' || sw.hex === '#c2c8d1' ? 'text-zinc-900' : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'aero' && (
            <>
              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Body Kit</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {BODY_KIT_STYLES.map((bk) => (
                    <button
                      key={bk.id}
                      type="button"
                      onClick={() => onUpdateCustomization(spec.id, { bodyKit: bk.id })}
                      className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        cust.bodyKit === bk.id
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'bg-white/8 text-zinc-200 hover:bg-white/14'
                      }`}
                    >
                      {bk.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Rear Spoiler</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SPOILER_STYLES.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onUpdateCustomization(spec.id, { spoiler: sp.id })}
                      className={`py-2 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        cust.spoiler === sp.id
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'bg-white/8 text-zinc-200 hover:bg-white/14'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'wheels' && (
            <>
              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Rim Design</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {RIM_STYLES.map((rs) => (
                    <button
                      key={rs.id}
                      type="button"
                      onClick={() => onUpdateCustomization(spec.id, { rimStyle: rs.id })}
                      className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        cust.rimStyle === rs.id
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'bg-white/8 text-zinc-200 hover:bg-white/14'
                      }`}
                    >
                      {rs.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Rim Finish</div>
                <div className="grid grid-cols-2 gap-2">
                  {RIM_COLORS.map((rc) => {
                    const active = cust.rimColorHex.toLowerCase() === rc.hex.toLowerCase();
                    return (
                      <button
                        key={rc.hex}
                        type="button"
                        onClick={() => onUpdateCustomization(spec.id, { rimColorHex: rc.hex })}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-white/12 text-white'
                            : 'border-white/12 bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: rc.hex }}
                        />
                        <span className="truncate">{rc.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Brake Caliper</div>
                <div className="flex items-center gap-2">
                  {['#d97706', '#dc2626', '#06b6d4', '#16a34a', '#eceef1'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCustomization(spec.id, { caliperColorHex: hex })}
                      className={`w-8 h-8 rounded-lg border-2 cursor-pointer ${
                        cust.caliperColorHex === hex ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'upgrades' && (
            <div className="space-y-3">
              {UPGRADE_ITEMS.map((item) => {
                const lvl = cust.upgrades[item.key];
                const nextCost = lvl < 3 ? UPGRADE_COST[lvl + 1] : 0;
                const canAfford = lvl < 3 && progress.credits >= nextCost;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 pb-3 border-b border-white/8 last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">{item.label}</div>
                      <div className="text-[11px] text-zinc-400">{item.desc}</div>
                      <div className="mt-1.5 flex items-center gap-1">
                        {[0, 1, 2].map((pip) => (
                          <span
                            key={pip}
                            className={`h-1.5 w-6 rounded-full ${
                              pip < lvl ? 'bg-amber-500' : 'bg-white/15'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    {lvl >= 3 ? (
                      <span className="text-[11px] font-medium text-amber-400 whitespace-nowrap">
                        Maxed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onPurchaseUpgrade(spec.id, item.key, nextCost)}
                        className={`px-3 py-1.5 rounded-md text-xs font-mono-num font-bold whitespace-nowrap transition-colors ${
                          canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer'
                            : 'bg-white/8 text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        ${nextCost.toLocaleString()}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Vehicle Class Carousel Strip */}
      <div className="absolute bottom-5 inset-x-5 flex items-stretch gap-2.5 overflow-x-auto solara-scroll pb-1 pointer-events-auto">
        {VEHICLES.map((v) => {
          const active = v.id === spec.id;
          const vColor = progress.customizations[v.id]?.colorHex ?? v.defaultCustomization.colorHex;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelectVehicle(v.id)}
              className={`shrink-0 w-[190px] text-left rounded-xl p-3 border backdrop-blur-md transition-all cursor-pointer ${
                active
                  ? 'bg-zinc-900/92 border-amber-400 shadow-lg shadow-amber-500/15'
                  : 'bg-zinc-950/70 border-white/10 hover:border-white/25 hover:bg-zinc-900/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium capitalize text-zinc-400">
                  {v.vehicleClass}
                </span>
                <span
                  className="w-3 h-3 rounded-full border border-white/25"
                  style={{ backgroundColor: vColor }}
                />
              </div>
              <div className="mt-1 font-display text-sm font-bold text-white truncate">
                {v.name}
              </div>
              <div className="mt-1 text-[11px] font-mono-num text-zinc-300">
                {v.performance.maxPowerHp} hp · {v.performance.topSpeedKmh} km/h
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
