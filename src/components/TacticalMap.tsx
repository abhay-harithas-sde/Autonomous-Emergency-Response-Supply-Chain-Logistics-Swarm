import React, { useMemo, useState } from 'react';
import {
  MapNode,
  RoadEdge,
  SimulationState,
  Vehicle,
} from '@shared/types';
import { useTheme } from '../context/ThemeContext';
import {
  Crosshair,
  Navigation,
  Plane,
} from 'lucide-react';
import { TacticalInspectorCard } from './TacticalInspectorCard';
import { TacticalSvgLayers, type TacticalSelection } from './TacticalSvgLayers';

interface TacticalMapProps {
  state: SimulationState;
  focusedVehicleId: string | null;
  onSpawnFloodAt: (x: number, y: number) => void;
  onToggleEdge: (edgeId: string) => void;
  onDemandSpikeHub: (hubId: string) => void;
}

/** Interactive tactical topology canvas rendering road edges, hazard cells, hubs, depots, and convoys. */
export const TacticalMap: React.FC<TacticalMapProps> = ({
  state,
  focusedVehicleId,
  onSpawnFloodAt,
  onToggleEdge,
  onDemandSpikeHub,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [dropFloodMode, setDropFloodMode] = useState(false);
  const [showAirCorridors, setShowAirCorridors] = useState(true);
  const [selection, setSelection] = useState<TacticalSelection>(null);

  const nodeMap = useMemo(
    () => new Map(state.nodes.map((n) => [n.id, n])),
    [state.nodes]
  );

  const depotByNode = useMemo(
    () => new Map(state.depots.map((d) => [d.nodeId, d])),
    [state.depots]
  );

  const hubByNode = useMemo(
    () => new Map(state.hubs.map((h) => [h.nodeId, h])),
    [state.hubs]
  );

  const activeRouteEdgeIds = useMemo(() => {
    const set = new Set<string>();
    const selectedVehicleId =
      focusedVehicleId ?? (selection?.kind === 'VEHICLE' ? selection.id : null);
    for (const v of state.vehicles) {
      if (v.status !== 'EN_ROUTE') continue;
      if (selectedVehicleId && v.id !== selectedVehicleId) continue;
      for (const eid of v.routeEdgeIds.slice(v.routeIndex)) {
        set.add(eid);
      }
    }
    return set;
  }, [state.vehicles, selection, focusedVehicleId]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dropFloodMode) return;
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 640;
    onSpawnFloodAt(Math.round(x), Math.round(y));
    setDropFloodMode(false);
  };

  const selectedVehicle: Vehicle | undefined =
    selection?.kind === 'VEHICLE'
      ? state.vehicles.find((v) => v.id === selection.id)
      : undefined;
  const selectedNode: MapNode | undefined =
    selection?.kind === 'NODE'
      ? state.nodes.find((n) => n.id === selection.id)
      : undefined;
  const selectedEdge: RoadEdge | undefined =
    selection?.kind === 'EDGE'
      ? state.edges.find((e) => e.id === selection.id)
      : undefined;

  return (
    <div className="relative flex flex-col h-full bg-slate-950 border border-slate-800/80 rounded-xl overflow-hidden shadow-2xl">
      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900/90 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 tracking-wide uppercase">
            <Navigation className="w-3.5 h-3.5" />
            Live Tactical Grid
          </span>
          <span className="text-slate-500">|</span>
          <span className="text-slate-400 hidden sm:inline">
            Click roads/nodes/vehicles to inspect • Active hazard avoidance via A*
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            aria-pressed={showAirCorridors}
            onClick={() => setShowAirCorridors((s) => !s)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
              showAirCorridors
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Plane className="w-3 h-3" />
            Air Corridors
          </button>

          <button
            aria-pressed={dropFloodMode}
            onClick={() => setDropFloodMode((m) => !m)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
              dropFloodMode
                ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            {dropFloodMode ? 'Click Map to Drop Flash Flood' : 'Drop Flood Cell'}
          </button>
        </div>
      </div>

      {/* Interactive SVG Map */}
      <div
        role="region"
        aria-label="Interactive tactical disaster logistics network"
        className={`relative flex-1 min-h-[340px] overflow-hidden ${
          isLight ? 'bg-[#eaf0f6]' : 'bg-[#040914]'
        }`}
      >
        <svg
          viewBox="0 0 1000 640"
          onClick={handleSvgClick}
          className={`w-full h-full select-none ${
            dropFloodMode ? 'cursor-crosshair' : 'cursor-default'
          }`}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <pattern id="tacGrid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke={isLight ? '#cbd5e1' : '#0f172a'}
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="cycloneGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ec4899" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#6366f1" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="floodGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
              <stop offset="65%" stopColor="#0284c7" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="seismicGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f97316" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#dc2626" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
            </radialGradient>
            <filter id="glowCyan" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Tactical Background Grid */}
          <rect width="1000" height="640" fill="url(#tacGrid)" />

          {/* Subtle Terrain Contours */}
          <path
            d="M 40 580 Q 250 490 480 530 T 940 480"
            fill="none"
            stroke={isLight ? '#cbd5e1' : '#0f2942'}
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <path
            d="M 60 190 Q 320 140 560 220 T 960 150"
            fill="none"
            stroke={isLight ? '#cbd5e1' : '#0f2942'}
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />

          {/* Weather & Hazard Cells */}
          {state.weatherCells
            .filter((w) => w.active)
            .map((cell) => {
              const grad =
                cell.type === 'CYCLONE_CELL' || cell.type === 'STORM_FRONT'
                  ? 'url(#cycloneGrad)'
                  : cell.type === 'LANDSLIDE_ZONE' || cell.type === 'AFTERSHOCK_ZONE'
                    ? 'url(#seismicGrad)'
                    : 'url(#floodGrad)';
              const strokeColor =
                cell.type === 'LANDSLIDE_ZONE' || cell.type === 'AFTERSHOCK_ZONE'
                  ? '#fb923c'
                  : cell.type === 'CYCLONE_CELL'
                    ? '#e879f9'
                    : '#38bdf8';

              return (
                <g key={cell.id} pointerEvents="none">
                  <circle cx={cell.x} cy={cell.y} r={cell.radius * 1.25} fill={grad} />
                  <circle
                    cx={cell.x}
                    cy={cell.y}
                    r={cell.radius}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity="0.45"
                    strokeWidth="1.5"
                    strokeDasharray="5 5"
                  />
                  <circle
                    cx={cell.x}
                    cy={cell.y}
                    r={cell.radius * 0.45}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity="0.3"
                    strokeWidth="1"
                  />
                  <text
                    x={cell.x}
                    y={cell.y - cell.radius - 6}
                    textAnchor="middle"
                    fill={strokeColor}
                    fontSize="10"
                    fontWeight="600"
                    opacity="0.9"
                  >
                    {cell.name} ({cell.rainfallMmHr}mm/h • {cell.windKmh}km/h)
                  </text>
                </g>
              );
            })}

          {/* Road & Air Edges, Depots, Hubs, Junctions & Live Vehicles */}
          <TacticalSvgLayers
            state={state}
            nodeMap={nodeMap}
            depotByNode={depotByNode}
            hubByNode={hubByNode}
            activeRouteEdgeIds={activeRouteEdgeIds}
            showAirCorridors={showAirCorridors}
            selection={selection}
            isLight={isLight}
            onSelect={setSelection}
          />
        </svg>

        {/* Legend Overlay */}
        <div className="absolute top-3 left-3 bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-2 text-[10px] text-slate-300 space-y-1 pointer-events-none">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Active Route</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-amber-400 inline-block" /> Caution</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-rose-500 inline-block" /> Severed</span>
          </div>
          <div className="flex items-center gap-3 text-slate-400">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" /> Truck</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-violet-400 inline-block" /> Reefer</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-teal-400 inline-block" /> Amphib</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400 inline-block" /> UAV</span>
          </div>
        </div>

        {/* Bottom Inspector Card */}
        <TacticalInspectorCard
          selectedVehicle={selectedVehicle}
          selectedEdge={selectedEdge}
          selectedNode={selectedNode}
          hubByNode={hubByNode}
          depotByNode={depotByNode}
          onToggleEdge={onToggleEdge}
          onDemandSpikeHub={onDemandSpikeHub}
          onClose={() => setSelection(null)}
        />
      </div>
    </div>
  );
};
