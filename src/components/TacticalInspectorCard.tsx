import React from 'react';
import {
  AlertTriangle,
  CloudLightning,
  Plane,
  ShieldAlert,
  Truck,
  Warehouse,
  Waves,
} from 'lucide-react';
import {
  MapNode,
  ReliefHub,
  RoadEdge,
  SUPPLY_META,
  SupplyType,
  SupplierDepot,
  Vehicle,
} from '@shared/types';

interface TacticalInspectorCardProps {
  selectedVehicle?: Vehicle;
  selectedEdge?: RoadEdge;
  selectedNode?: MapNode;
  hubByNode: Map<string, ReliefHub>;
  depotByNode: Map<string, SupplierDepot>;
  onToggleEdge: (edgeId: string) => void;
  onDemandSpikeHub: (hubId: string) => void;
  onClose: () => void;
}

/**
 * Floating bottom detail card for inspecting selected vehicles, corridors,
 * supplier depots, or relief hubs on the tactical schematic grid.
 */
export const TacticalInspectorCard: React.FC<TacticalInspectorCardProps> = ({
  selectedVehicle,
  selectedEdge,
  selectedNode,
  hubByNode,
  depotByNode,
  onToggleEdge,
  onDemandSpikeHub,
  onClose,
}) => {
  if (!selectedVehicle && !selectedEdge && !selectedNode) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Selected tactical entity details"
      className="absolute bottom-3 left-3 right-3 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-lg p-3 text-xs shadow-xl flex flex-wrap items-center justify-between gap-3"
    >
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
                Fuel: {selectedVehicle.fuelPct}% • Speed: {selectedVehicle.speedKmh} km/h • Deliveries:{' '}
                {selectedVehicle.totalDeliveries}
                {selectedVehicle.cargo.length > 0 && (
                  <>
                    {' '}
                    • Cargo:{' '}
                    {selectedVehicle.cargo
                      .map((c) => `${c.quantity} ${SUPPLY_META[c.supply].short}`)
                      .join(', ')}
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close inspector"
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
              onClick={onClose}
              aria-label="Close inspector"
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
              onClick={onClose}
              aria-label="Close inspector"
              className="text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
            >
              Close
            </button>
          </div>
        </>
      )}
    </div>
  );
};
