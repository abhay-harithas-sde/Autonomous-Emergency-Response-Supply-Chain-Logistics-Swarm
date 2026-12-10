import React from 'react';
import {
  MapNode,
  ReliefHub,
  RoadEdge,
  SimulationState,
  SupplierDepot,
} from '@shared/types';

export type TacticalSelection =
  | { kind: 'VEHICLE'; id: string }
  | { kind: 'EDGE'; id: string }
  | { kind: 'NODE'; id: string }
  | null;

interface TacticalSvgLayersProps {
  state: SimulationState;
  nodeMap: Map<string, MapNode>;
  depotByNode: Map<string, SupplierDepot>;
  hubByNode: Map<string, ReliefHub>;
  activeRouteEdgeIds: Set<string>;
  showAirCorridors: boolean;
  selection: TacticalSelection;
  isLight: boolean;
  onSelect: (sel: TacticalSelection) => void;
}

function handleSvgKeyDown(
  e: React.KeyboardEvent<SVGGElement>,
  activate: () => void
): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    activate();
  }
}

/**
 * Renders keyboard-accessible SVG road/air corridors, depots, relief hubs,
 * junctions, and live vehicle markers on the tactical schematic grid.
 */
export const TacticalSvgLayers: React.FC<TacticalSvgLayersProps> = ({
  state,
  nodeMap,
  depotByNode,
  hubByNode,
  activeRouteEdgeIds,
  showAirCorridors,
  selection,
  isLight,
  onSelect,
}) => {
  return (
    <>
      {/* Edges / Corridors */}
      {state.edges.map((edge: RoadEdge) => {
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

        const selectEdge = () => onSelect({ kind: 'EDGE', id: edge.id });

        return (
          <g
            key={edge.id}
            role="button"
            tabIndex={0}
            aria-label={`Corridor ${edge.id} between ${edge.from} and ${edge.to}, ${edge.roadType}, status ${edge.status}`}
            className="cursor-pointer focus:outline-none"
            onClick={(e) => {
              e.stopPropagation();
              selectEdge();
            }}
            onKeyDown={(e) => handleSvgKeyDown(e, selectEdge)}
          >
            <line
              x1={n1.x}
              y1={n1.y}
              x2={n2.x}
              y2={n2.y}
              stroke="transparent"
              strokeWidth={14}
            />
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
        const selectNode = () => onSelect({ kind: 'NODE', id: node.id });

        if (node.kind === 'JUNCTION') {
          return (
            <g
              key={node.id}
              role="button"
              tabIndex={0}
              aria-label={`Junction ${node.name}, status ${node.status}`}
              transform={`translate(${node.x}, ${node.y})`}
              className="cursor-pointer focus:outline-none"
              onClick={(e) => {
                e.stopPropagation();
                selectNode();
              }}
              onKeyDown={(e) => handleSvgKeyDown(e, selectNode)}
            >
              <circle
                r={isSelected ? 7 : 5}
                fill={node.status === 'ISOLATED' ? '#ef4444' : '#1e293b'}
                stroke={isSelected ? '#38bdf8' : '#64748b'}
                strokeWidth="1.5"
              />
              <text y={15} textAnchor="middle" fill="#64748b" fontSize="8.5" fontWeight="500">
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
              role="button"
              tabIndex={0}
              aria-label={`Depot ${depot.name}, ${depot.online ? `${totalStock} units available` : 'Offline'}`}
              transform={`translate(${node.x}, ${node.y})`}
              className="cursor-pointer focus:outline-none"
              onClick={(e) => {
                e.stopPropagation();
                selectNode();
              }}
              onKeyDown={(e) => handleSvgKeyDown(e, selectNode)}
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
              <text y="4" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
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
              role="button"
              tabIndex={0}
              aria-label={`Relief hub ${hub.name}, priority ${hub.priority}, ${hubRemainingNeed} units needed`}
              transform={`translate(${node.x}, ${node.y})`}
              className="cursor-pointer focus:outline-none"
              onClick={(e) => {
                e.stopPropagation();
                selectNode();
              }}
              onKeyDown={(e) => handleSvgKeyDown(e, selectNode)}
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
              <text y="3.5" textAnchor="middle" fill={ringColor} fontSize="10" fontWeight="700">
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
                {node.status === 'ISOLATED' ? 'ISOLATED • ' : ''}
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
        const selectVehicle = () => onSelect({ kind: 'VEHICLE', id: v.id });

        return (
          <g
            key={v.id}
            role="button"
            tabIndex={0}
            aria-label={`Vehicle ${v.callsign}, ${v.type.replace('_', ' ')}, status ${v.status}`}
            transform={`translate(${v.x + offsetX}, ${v.y + offsetY})`}
            className="cursor-pointer transition-transform duration-300 focus:outline-none"
            onClick={(e) => {
              e.stopPropagation();
              selectVehicle();
            }}
            onKeyDown={(e) => handleSvgKeyDown(e, selectVehicle)}
          >
            {v.status === 'EN_ROUTE' && <circle r="13" fill={color} fillOpacity="0.16" />}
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
                <text y="0.5" textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="700">
                  {v.callsign}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </>
  );
};
