import React, { useMemo, useState } from 'react';
import {
  MapNode,
  RoadEdge,
  SimulationState,
  SUPPLY_META,
  SupplyType,
  Vehicle,
} from '@shared/types';
import { useTheme } from '../context/ThemeContext';
import {
  AlertTriangle,
  CloudLightning,
  Crosshair,
  Navigation,
  Plane,
  ShieldAlert,
  Truck,
  Warehouse,
  Waves,
} from 'lucide-react';

interface TacticalMapProps {
  state: SimulationState;
  focusedVehicleId: string | null;
  onSpawnFloodAt: (x: number, y: number) => void;
  onToggleEdge: (edgeId: string) => void;
  onDemandSpikeHub: (hubId: string) => void;
}

type Selection =
  | { kind: 'VEHICLE'; id: string }
  | { kind: 'NODE'; id: string }
  | { kind: 'EDGE'; id: string }
  | null;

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
  const [selection, setSelection] = useState<Selection>(null);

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
  }, [state.vehicles, selection]);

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

          {/* Road & Air Edges */}
          {state.edges.map((edge) => {
            if (edge.roadType === 'AIR_CORRIDOR' && !showAirCorridors) return null;
            const n1 = nodeMap.get(edge.from);
            const n2 = nodeMap.get(edge.to);
            if (!n1 || !n2) return null;

            const isActiveRoute = activeRouteEdgeIds.has(edge.id);
            const isSelected = selection?.kind === 'EDGE' && selection.id === edge.id;
            const mx = (n1.x + n2.x) / 2;
            const my = (n1.y + n2.y) / 2;

            let stroke = isLight ? '#94a3b8' : '#334155';
            let strokeWidth = 3;
            let dash: string | undefined = undefined;

            if (edge.roadType === 'AIR_CORRIDOR') {
              stroke = isActiveRoute ? '#0284c7' : '#0ea5e9';
              strokeWidth = isActiveRoute ? 2.5 : 1.3;
              dash = '5 5';
            } else if (edge.status === 'BLOCKED') {
              stroke = '#ef4444';
              strokeWidth = 3.2;
              dash = '6 4';
            } else if (edge.status === 'CAUTION') {
              stroke = '#d97706';
              strokeWidth = 3.2;
            } else if (edge.roadType === 'HIGHWAY') {
              stroke = isLight ? '#64748b' : '#475569';
              strokeWidth = 4;
            }

            return (
              <g
                key={edge.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'EDGE', id: edge.id });
                }}
              >
                {/* Hitbox */}
                <line
                  x1={n1.x}
                  y1={n1.y}
                  x2={n2.x}
                  y2={n2.y}
                  stroke="transparent"
                  strokeWidth={14}
                />
                {/* Base Line */}
                <line
                  x1={n1.x}
                  y1={n1.y}
                  x2={n2.x}
                  y2={n2.y}
                  stroke={isSelected ? '#f8fafc' : stroke}
                  strokeWidth={isSelected ? strokeWidth + 2 : strokeWidth}
                  strokeDasharray={dash}
                  strokeOpacity={edge.roadType === 'AIR_CORRIDOR' && !isActiveRoute ? 0.35 : 0.85}
                  strokeLinecap="round"
                />

                {/* Active Route Glow Overlay */}
                {isActiveRoute && edge.status !== 'BLOCKED' && (
                  <line
                    x1={n1.x}
                    y1={n1.y}
                    x2={n2.x}
                    y2={n2.y}
                    stroke="#22d3ee"
                    strokeWidth={3.2}
                    strokeDasharray="8 6"
                    filter="url(#glowCyan)"
                    strokeLinecap="round"
                  />
                )}

                {/* Blocked Hazard Badge */}
                {edge.status === 'BLOCKED' && edge.roadType !== 'AIR_CORRIDOR' && (
                  <g transform={`translate(${mx}, ${my})`}>
                    <circle r="8" fill="#450a0a" stroke="#ef4444" strokeWidth="1.5" />
                    <path
                      d="M -3 -3 L 3 3 M 3 -3 L -3 3"
                      stroke="#fca5a5"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </g>
                )}

                {/* Bridge Indicator */}
                {edge.roadType === 'BRIDGE' && edge.status !== 'BLOCKED' && (
                  <circle cx={mx} cy={my} r="3.5" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
                )}
              </g>
            );
          })}

          {/* Map Nodes (Depots, Shelters, Hospitals, Junctions) */}
          {state.nodes.map((node) => {
            const depot = depotByNode.get(node.id);
            const hub = hubByNode.get(node.id);
            const isSelected = selection?.kind === 'NODE' && selection.id === node.id;

            const hubRemainingNeed = hub
              ? Object.values(hub.needs).reduce((a, b) => a + b, 0)
              : 0;

            if (node.kind === 'JUNCTION') {
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelection({ kind: 'NODE', id: node.id });
                  }}
                >
                  <circle
                    r={isSelected ? 7 : 5}
                    fill={node.status === 'ISOLATED' ? '#ef4444' : '#1e293b'}
                    stroke={isSelected ? '#38bdf8' : '#64748b'}
                    strokeWidth="1.5"
                  />
                  <text
                    y={15}
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize="8.5"
                    fontWeight="500"
                  >
                    {node.id}
                  </text>
                </g>
              );
            }

            if (depot) {
              const totalStock = Object.values(depot.inventory).reduce((a, b) => a + b, 0);
              const fill = !depot.online
                ? '#7f1d1d'
                : node.kind === 'AIRSTRIP'
                  ? '#0369a1'
                  : '#0f766e';
              const stroke = !depot.online
                ? '#ef4444'
                : node.kind === 'AIRSTRIP'
                  ? '#38bdf8'
                  : '#2dd4bf';

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelection({ kind: 'NODE', id: node.id });
                  }}
                >
                  <rect
                    x="-13"
                    y="-13"
                    width="26"
                    height="26"
                    rx="6"
                    fill={fill}
                    stroke={isSelected ? '#ffffff' : stroke}
                    strokeWidth={isSelected ? 2.5 : 1.8}
                  />
                  <text
                    y="4"
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {node.kind === 'AIRSTRIP' ? 'AIR' : 'SUP'}
                  </text>
                  <text
                    y="-18"
                    textAnchor="middle"
                    fill={isLight ? '#0f172a' : '#e2e8f0'}
                    fontSize="10"
                    fontWeight="600"
                  >
                    {node.name}
                  </text>
                  <text
                    y="24"
                    textAnchor="middle"
                    fill={
                      depot.online
                        ? isLight
                          ? '#047857'
                          : '#5eead4'
                        : isLight
                          ? '#be123c'
                          : '#fca5a5'
                    }
                    fontSize="9"
                    fontWeight="600"
                  >
                    {depot.online ? `${totalStock} units` : 'OFFLINE'}
                  </text>
                </g>
              );
            }

            if (hub) {
              const ringColor =
                hubRemainingNeed === 0
                  ? '#10b981'
                  : hub.priority === 'CRITICAL'
                    ? '#f43f5e'
                    : hub.priority === 'HIGH'
                      ? '#f59e0b'
                      : '#38bdf8';

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelection({ kind: 'NODE', id: node.id });
                  }}
                >
                  {hubRemainingNeed > 0 && hub.priority === 'CRITICAL' && (
                    <circle
                      r="20"
                      fill="none"
                      stroke={ringColor}
                      strokeWidth="1.5"
                      className="animate-pulse-ring"
                    />
                  )}
                  <circle
                    r="13"
                    fill="#0f172a"
                    stroke={isSelected ? '#ffffff' : ringColor}
                    strokeWidth={isSelected ? 2.5 : 2}
                  />
                  <text
                    y="3.5"
                    textAnchor="middle"
                    fill={ringColor}
                    fontSize="10"
                    fontWeight="700"
                  >
                    {hub.type === 'FIELD_HOSPITAL' ? 'H+' : hub.type === 'TRIAGE_CENTER' ? 'TR' : 'EV'}
                  </text>
                  <text
                    y="-18"
                    textAnchor="middle"
                    fill={isLight ? '#0f172a' : '#f1f5f9'}
                    fontSize="10"
                    fontWeight="600"
                  >
                    {hub.name}
                  </text>
                  <text
                    y="24"
                    textAnchor="middle"
                    fill={
                      hubRemainingNeed === 0
                        ? isLight
                          ? '#047857'
                          : '#34d399'
                        : isLight
                          ? '#334155'
                          : '#cbd5e1'
                    }
                    fontSize="9"
                    fontWeight="600"
                  >
                    {node.status === 'ISOLATED'
                      ? 'ISOLATED • '
                      : ''}
                    {hubRemainingNeed === 0 ? 'SUPPLIED' : `${hubRemainingNeed} needed`}
                  </text>
                </g>
              );
            }

            return null;
          })}

          {/* Live Moving Vehicles */}
          {state.vehicles.map((v) => {
            const isSelected = selection?.kind === 'VEHICLE' && selection.id === v.id;
            const color =
              v.type === 'CARGO_UAV'
                ? '#38bdf8'
                : v.type === 'AMPHIBIOUS_CRAFT'
                  ? '#2dd4bf'
                  : v.type === 'REEFER_VAN'
                    ? '#a78bfa'
                    : '#facc15';

            const offsetX = v.status === 'IDLE' ? 14 : 0;
            const offsetY = v.status === 'IDLE' ? 10 : 0;

            return (
              <g
                key={v.id}
                transform={`translate(${v.x + offsetX}, ${v.y + offsetY})`}
                className="cursor-pointer transition-transform duration-300"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'VEHICLE', id: v.id });
                }}
              >
                {v.status === 'EN_ROUTE' && (
                  <circle r="13" fill={color} fillOpacity="0.16" />
                )}
                <circle
                  r={isSelected ? 10 : 8}
                  fill="#020617"
                  stroke={isSelected ? '#ffffff' : color}
                  strokeWidth={isSelected ? 2.5 : 2}
                />
                {v.canFly ? (
                  <polygon
                    points="0,-5 4.5,4 0,2 -4.5,4"
                    fill={color}
                    transform={`rotate(${v.headingDeg + 90})`}
                  />
                ) : (
                  <circle r="3.5" fill={color} />
                )}
                {(v.status === 'EN_ROUTE' || isSelected) && (
                  <g transform="translate(0, -14)">
                    <rect
                      x="-28"
                      y="-9"
                      width="56"
                      height="13"
                      rx="3"
                      fill="#020617"
                      fillOpacity="0.88"
                      stroke={color}
                      strokeOpacity="0.6"
                      strokeWidth="0.8"
                    />
                    <text
                      y="0.5"
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontSize="8"
                      fontWeight="700"
                    >
                      {v.callsign}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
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
        {selection && (
          <div className="absolute bottom-3 left-3 right-3 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-lg p-3 text-xs shadow-xl flex flex-wrap items-center justify-between gap-3">
            {selectedVehicle && (
              <>
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-cyan-500/15 text-cyan-300">
                    {selectedVehicle.canFly ? <Plane className="w-4 h-4" /> : <Truck className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100 flex items-center gap-2">
                      {selectedVehicle.callsign}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                        {selectedVehicle.type.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        {selectedVehicle.status}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      Fuel: {selectedVehicle.fuelPct}% • Speed: {selectedVehicle.speedKmh} km/h • Deliveries: {selectedVehicle.totalDeliveries}
                      {selectedVehicle.cargo.length > 0 && (
                        <> • Cargo: {selectedVehicle.cargo.map((c) => `${c.quantity} ${SUPPLY_META[c.supply].short}`).join(', ')}</>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setSelection(null)}
                  className="text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
                >
                  Close
                </button>
              </>
            )}

            {selectedEdge && (
              <>
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-2 rounded-lg ${
                      selectedEdge.status === 'BLOCKED'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {selectedEdge.status === 'BLOCKED' ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Waves className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">
                      Corridor {selectedEdge.id}: {selectedEdge.from} ↔ {selectedEdge.to}{' '}
                      <span className="text-[10px] ml-1 px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {selectedEdge.roadType}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      {selectedEdge.distanceKm} km • Status: {selectedEdge.status}
                      {selectedEdge.hazardReason ? ` • ${selectedEdge.hazardReason}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {selectedEdge.roadType !== 'AIR_CORRIDOR' && (
                    <button
                      onClick={() => onToggleEdge(selectedEdge.id)}
                      className={`px-2.5 py-1 rounded border cursor-pointer flex items-center gap-1 ${
                        selectedEdge.status === 'BLOCKED'
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30'
                          : 'bg-rose-500/20 border-rose-500/40 text-rose-200 hover:bg-rose-500/30'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {selectedEdge.status === 'BLOCKED' ? 'Reopen Corridor' : 'Simulate Road Collapse'}
                    </button>
                  )}
                  <button
                    onClick={() => setSelection(null)}
                    className="text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </>
            )}

            {selectedNode && (
              <>
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-slate-800 text-cyan-300">
                    {depotByNode.has(selectedNode.id) ? (
                      <Warehouse className="w-4 h-4" />
                    ) : (
                      <CloudLightning className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">
                      {selectedNode.name}{' '}
                      <span className="text-[10px] ml-1 px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {selectedNode.kind} • {selectedNode.status}
                      </span>
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      {(() => {
                        const hub = hubByNode.get(selectedNode.id);
                        if (hub) {
                          const needsList = (Object.entries(hub.needs) as [SupplyType, number][])
                            .filter(([, q]) => q > 0)
                            .map(([s, q]) => `${SUPPLY_META[s].short}:${q}`)
                            .join(' | ');
                          return `Pop: ${hub.population.toLocaleString()} • Reserve: ${hub.depletionHoursLeft}h • Needs: ${
                            needsList || 'All Met'
                          }`;
                        }
                        const dep = depotByNode.get(selectedNode.id);
                        if (dep) {
                          const stockList = (Object.entries(dep.inventory) as [SupplyType, number][])
                            .filter(([, q]) => q > 0)
                            .map(([s, q]) => `${SUPPLY_META[s].short}:${q - dep.reserved[s]}`)
                            .join(' | ');
                          return `Region: ${dep.region} • Cold-Chain: ${
                            dep.coldChainCapable ? 'Yes' : 'No'
                          } • Avail: ${stockList}`;
                        }
                        return `Elevation: ${selectedNode.elevationM}m`;
                      })()}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {hubByNode.has(selectedNode.id) && (
                    <button
                      onClick={() => onDemandSpikeHub(hubByNode.get(selectedNode.id)!.id)}
                      className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                    >
                      Trigger Surge Demand
                    </button>
                  )}
                  <button
                    onClick={() => setSelection(null)}
                    className="text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
