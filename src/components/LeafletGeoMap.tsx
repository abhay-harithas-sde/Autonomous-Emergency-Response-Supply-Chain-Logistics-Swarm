import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { SimulationState, SUPPLY_META } from '@shared/types';
import { xyToLatLng } from '@shared/scenarios';
import {
  Crosshair,
  ExternalLink,
  Globe2,
  Landmark,
  Layers,
  LocateFixed,
  Radio,
  Satellite,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface LeafletGeoMapProps {
  state: SimulationState;
  focusedVehicleId: string | null;
  onSpawnFloodAt: (x: number, y: number) => void;
  onToggleEdge: (edgeId: string) => void;
}

export const LeafletGeoMap: React.FC<LeafletGeoMapProps> = ({
  state,
  focusedVehicleId,
  onSpawnFloodAt,
  onToggleEdge,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const scenarioRef = useRef<string>(state.scenarioId);
  const dropFloodRef = useRef(false);
  const anchorRef = useRef(state.geoAnchor);

  const { theme } = useTheme();
  const [dropFloodMode, setDropFloodMode] = useState(false);
  const [customTile, setCustomTile] = useState<'DARK' | 'OSM' | 'SATELLITE' | 'BHUVAN_GOV' | null>(
    null
  );
  const tileStyle = customTile ?? (theme === 'light' ? 'OSM' : 'DARK');
  const initialAnchorRef = useRef(state.geoAnchor);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showBhuvanRoads, setShowBhuvanRoads] = useState(false);
  const [deviceFix, setDeviceFix] = useState<{ lat: number; lng: number; accuracyM: number } | null>(
    null
  );
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    dropFloodRef.current = dropFloodMode;
    anchorRef.current = state.geoAnchor;
  }, [dropFloodMode, state.geoAnchor]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [initialAnchorRef.current.lat, initialAnchorRef.current.lng],
      zoom: initialAnchorRef.current.zoom,
      zoomControl: true,
      attributionControl: true,
    });

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!dropFloodRef.current) return;
      const anchor = anchorRef.current;
      const x = ((ev.latlng.lng - anchor.lng) / anchor.lngSpan + 0.5) * 1000;
      const y = (0.5 - (ev.latlng.lat - anchor.lat) / anchor.latSpan) * 640;
      onSpawnFloodAt(
        Math.max(40, Math.min(960, Math.round(x))),
        Math.max(40, Math.min(600, Math.round(y)))
      );
      setDropFloodMode(false);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [onSpawnFloodAt]);

  // Swap base & optional live precipitation radar tile layers cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existingTiles: L.Layer[] = [];
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) existingTiles.push(layer);
    });
    existingTiles.forEach((t) => map.removeLayer(t));

    if (tileStyle === 'SATELLITE') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Orbital Satellite Imagery',
          maxZoom: 18,
        }
      ).addTo(map);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
        maxZoom: 18,
        opacity: 0.9,
      }).addTo(map);
    } else if (tileStyle === 'BHUVAN_GOV') {
      // Base + Official ISRO NRSC Bhuvan WMS Layers (india4 + roads/waterbody overlays)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: 'ISRO NRSC Bhuvan WMS • India Govt',
        maxZoom: 18,
        opacity: 0.45,
      }).addTo(map);

      const bhuvanUrl =
        state.indiaGovTelemetry?.bhuvanWmsUrl ?? 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms';
      L.tileLayer
        .wms(bhuvanUrl, {
          layers: state.indiaGovTelemetry?.bhuvanBaseLayer ?? 'india4',
          format: 'image/png',
          transparent: true,
          version: '1.3.0',
          attribution: 'ISRO Bhuvan NRSC',
        })
        .addTo(map);

      if (showBhuvanRoads) {
        L.tileLayer
          .wms(bhuvanUrl, {
            layers: `${state.indiaGovTelemetry?.bhuvanRoadLayer ?? 'mmi:india_roads'},${
              state.indiaGovTelemetry?.bhuvanWaterLayer ?? 'basemap:waterbody_DEM'
            }`,
            format: 'image/png',
            transparent: true,
            version: '1.3.0',
          })
          .addTo(map);
      }
    } else {
      const url =
        tileStyle === 'DARK'
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      L.tileLayer(url, {
        attribution: 'Civic Geospatial Tiles',
        maxZoom: 18,
      }).addTo(map);
    }

    const radarTilePath = state.satelliteTelemetry?.radarTilePath;
    if (showRadarLayer && radarTilePath) {
      L.tileLayer(radarTilePath, {
        maxZoom: 18,
        opacity: 0.55,
      }).addTo(map);
    }
  }, [
    tileStyle,
    showRadarLayer,
    showBhuvanRoads,
    state.satelliteTelemetry?.radarTilePath,
    state.indiaGovTelemetry,
  ]);

  // Recenter when scenario changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (scenarioRef.current !== state.scenarioId) {
      scenarioRef.current = state.scenarioId;
      map.setView([state.geoAnchor.lat, state.geoAnchor.lng], state.geoAnchor.zoom, {
        animate: true,
      });
    }
  }, [state.scenarioId, state.geoAnchor]);

  // Pan to focused vehicle when selected from Fleet Carousel
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedVehicleId) return;
    const v = state.vehicles.find((veh) => veh.id === focusedVehicleId);
    if (!v) return;
    const [lat, lng] = xyToLatLng(v.x, v.y, state.geoAnchor);
    map.panTo([lat, lng], { animate: true });
  }, [focusedVehicleId, state.vehicles, state.geoAnchor]);

  // Render weather, corridors, nodes, and moving vehicles
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));
    const depotByNode = new Map(state.depots.map((d) => [d.nodeId, d]));
    const hubByNode = new Map(state.hubs.map((h) => [h.nodeId, h]));

    const activeEdges = new Set<string>();
    for (const v of state.vehicles) {
      if (v.status !== 'EN_ROUTE') continue;
      if (focusedVehicleId && v.id !== focusedVehicleId) continue;
      for (const eid of v.routeEdgeIds.slice(v.routeIndex)) activeEdges.add(eid);
    }

    // 1. Weather Hazard Circles
    for (const cell of state.weatherCells) {
      if (!cell.active) continue;
      const [lat, lng] = xyToLatLng(cell.x, cell.y, state.geoAnchor);
      const metersPerPx = (state.geoAnchor.latSpan * 111320) / 640;
      const color =
        cell.type === 'LANDSLIDE_ZONE' || cell.type === 'AFTERSHOCK_ZONE'
          ? '#fb923c'
          : cell.type === 'CYCLONE_CELL'
            ? '#e879f9'
            : '#38bdf8';

      L.circle([lat, lng], {
        radius: cell.radius * metersPerPx,
        color,
        weight: 1.5,
        dashArray: '6 6',
        fillColor: color,
        fillOpacity: 0.18,
      })
        .bindTooltip(`${cell.name}: ${cell.rainfallMmHr}mm/h • ${cell.windKmh}km/h`)
        .addTo(group);
    }

    // 1b. Live Satellite & Seismic Orbital Sensor Alerts
    for (const satEv of state.satelliteTelemetry?.events ?? []) {
      if (satEv.distanceKm > 1500) continue;
      L.circleMarker([satEv.lat, satEv.lng], {
        radius: 7,
        color: '#f59e0b',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 0.45,
      })
        .bindTooltip(`${satEv.category}: ${satEv.title} (${satEv.distanceKm} km away)`)
        .addTo(group);
    }

    // 1c. Live Browser GNSS / NavIC Device Fix
    if (deviceFix) {
      L.circle([deviceFix.lat, deviceFix.lng], {
        radius: Math.max(120, Math.min(2500, deviceFix.accuracyM)),
        color: '#38bdf8',
        weight: 1.5,
        fillColor: '#38bdf8',
        fillOpacity: 0.14,
      }).addTo(group);
      L.circleMarker([deviceFix.lat, deviceFix.lng], {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0284c7',
        fillOpacity: 1,
      })
        .bindTooltip(`Commander GNSS Fix (±${Math.round(deviceFix.accuracyM)}m)`)
        .addTo(group);
    }

    // 2. Road & Air Corridors
    for (const edge of state.edges) {
      const n1 = nodeMap.get(edge.from);
      const n2 = nodeMap.get(edge.to);
      if (!n1 || !n2) continue;

      const p1 = xyToLatLng(n1.x, n1.y, state.geoAnchor);
      const p2 = xyToLatLng(n2.x, n2.y, state.geoAnchor);
      const isRoute = activeEdges.has(edge.id);

      let color = '#64748b';
      let weight = 3;
      let dashArray: string | undefined = undefined;
      let opacity = 0.75;

      if (edge.roadType === 'AIR_CORRIDOR') {
        color = isRoute ? '#38bdf8' : '#0284c7';
        weight = isRoute ? 3 : 1.5;
        dashArray = '5 6';
        opacity = isRoute ? 0.95 : 0.4;
      } else if (edge.status === 'BLOCKED') {
        color = '#ef4444';
        weight = 3.5;
        dashArray = '6 5';
        opacity = 0.9;
      } else if (edge.status === 'CAUTION') {
        color = '#f59e0b';
        weight = 3.5;
      } else if (isRoute) {
        color = '#22d3ee';
        weight = 4.5;
        opacity = 0.95;
      }

      const line = L.polyline([p1, p2], { color, weight, dashArray, opacity });
      line.bindTooltip(
        `${edge.id} (${edge.roadType}): ${edge.status}${
          edge.hazardReason ? ` — ${edge.hazardReason}` : ''
        } • Click to toggle`
      );
      if (edge.roadType !== 'AIR_CORRIDOR') {
        line.on('click', () => onToggleEdge(edge.id));
      }
      line.addTo(group);
    }

    // 3. Nodes (Depots & Relief Hubs)
    for (const node of state.nodes) {
      const [lat, lng] = xyToLatLng(node.x, node.y, state.geoAnchor);
      const depot = depotByNode.get(node.id);
      const hub = hubByNode.get(node.id);

      if (depot) {
        L.circleMarker([lat, lng], {
          radius: 8,
          color: depot.online ? '#2dd4bf' : '#ef4444',
          weight: 2.5,
          fillColor: '#0f172a',
          fillOpacity: 0.95,
        })
          .bindTooltip(`${depot.name} (${depot.online ? 'ONLINE' : 'OFFLINE'})`)
          .addTo(group);
      } else if (hub) {
        const rem = Object.values(hub.needs).reduce((a, b) => a + b, 0);
        const color =
          rem === 0 ? '#10b981' : hub.priority === 'CRITICAL' ? '#f43f5e' : '#f59e0b';
        L.circleMarker([lat, lng], {
          radius: 8.5,
          color,
          weight: 2.5,
          fillColor: '#020617',
          fillOpacity: 0.95,
        })
          .bindTooltip(`${hub.name} • ${rem} units needed • ${hub.depletionHoursLeft}h reserve`)
          .addTo(group);
      } else {
        L.circleMarker([lat, lng], {
          radius: 4,
          color: node.status === 'ISOLATED' ? '#ef4444' : '#64748b',
          weight: 1.5,
          fillColor: '#1e293b',
          fillOpacity: 0.9,
        }).addTo(group);
      }
    }

    // 4. Live Vehicles
    for (const v of state.vehicles) {
      const [lat, lng] = xyToLatLng(v.x, v.y, state.geoAnchor);
      const isFocused = focusedVehicleId === v.id;
      const color =
        v.type === 'CARGO_UAV'
          ? '#38bdf8'
          : v.type === 'AMPHIBIOUS_CRAFT'
            ? '#2dd4bf'
            : v.type === 'REEFER_VAN'
              ? '#a78bfa'
              : '#facc15';

      const marker = L.circleMarker([lat, lng], {
        radius: isFocused ? 9 : 6.5,
        color: isFocused ? '#ffffff' : color,
        weight: isFocused ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.9,
      });
      const cargoStr =
        v.cargo.length > 0
          ? ` | ${v.cargo.map((c) => `${c.quantity} ${SUPPLY_META[c.supply].short}`).join(', ')}`
          : '';
      marker.bindTooltip(`${v.callsign} (${v.status})${cargoStr}`, {
        permanent: v.status === 'EN_ROUTE' || isFocused,
        direction: 'top',
        offset: [0, -8],
      });
      marker.addTo(group);
    }
  }, [state, focusedVehicleId, onToggleEdge, deviceFix]);

  const handleCaptureDeviceFix = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        };
        setDeviceFix(nextFix);
        mapRef.current?.setView([nextFix.lat, nextFix.lng], 12, { animate: true });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const googleMapsTheaterUrl = `https://www.google.com/maps/@?api=1&map_action=map&center=${state.geoAnchor.lat},${state.geoAnchor.lng}&zoom=${state.geoAnchor.zoom}&basemap=satellite`;

  return (
    <div className="relative flex flex-col h-full bg-slate-950 border border-slate-800/80 rounded-xl overflow-hidden shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900/90 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 tracking-wide uppercase">
            <Globe2 className="w-3.5 h-3.5" />
            Live Geo Map ({state.geoAnchor.regionLabel})
          </span>
          {state.navicTelemetry && (
            <span
              className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-cyan-300"
              title={state.navicTelemetry.dualFrequencyBand}
            >
              NavIC {state.navicTelemetry.lockedCount}/{state.navicTelemetry.totalTracked} •{' '}
              {state.navicTelemetry.coverageZone === 'PRIMARY_INDIA' ? 'IN-PRIMARY' : 'REGIONAL'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            aria-label="Cycle map imagery style"
            onClick={() =>
              setCustomTile((prev) => {
                const s = prev ?? (theme === 'light' ? 'OSM' : 'DARK');
                return s === 'DARK'
                  ? 'SATELLITE'
                  : s === 'SATELLITE'
                    ? 'BHUVAN_GOV'
                    : s === 'BHUVAN_GOV'
                      ? 'OSM'
                      : 'DARK';
              })
            }
            className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition ${
              tileStyle === 'BHUVAN_GOV'
                ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                : tileStyle === 'SATELLITE'
                  ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Cycle Tactical Dark, Satellite, Indian Govt (Bhuvan WMS), and Civic Street Maps"
          >
            {tileStyle === 'SATELLITE' ? (
              <Satellite className="w-3 h-3" />
            ) : tileStyle === 'BHUVAN_GOV' ? (
              <Landmark className="w-3 h-3" />
            ) : (
              <Layers className="w-3 h-3" />
            )}
            {tileStyle === 'SATELLITE'
              ? 'Satellite'
              : tileStyle === 'BHUVAN_GOV'
                ? 'India Govt (Bhuvan)'
                : tileStyle === 'DARK'
                  ? 'Tactical Dark'
                  : 'Civic Street'}
          </button>
          {tileStyle === 'BHUVAN_GOV' && (
            <button
              aria-pressed={showBhuvanRoads}
              onClick={() => setShowBhuvanRoads((v) => !v)}
              className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition ${
                showBhuvanRoads
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                  : 'bg-slate-800/80 border-slate-700 text-slate-400'
              }`}
              title="Overlay ISRO Bhuvan India Roads & Waterbodies WMS"
            >
              Roads+Water
            </button>
          )}
          <button
            aria-pressed={showRadarLayer}
            onClick={() => setShowRadarLayer((r) => !r)}
            className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition ${
              showRadarLayer
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400'
            }`}
            title="Toggle Live Precipitation Radar Overlay"
          >
            <Radio className="w-3 h-3" />
            Radar {showRadarLayer ? 'On' : 'Off'}
          </button>
          <button
            onClick={handleCaptureDeviceFix}
            disabled={locating}
            className="px-2 py-1 rounded-md border bg-slate-800/80 border-slate-700 text-sky-300 hover:border-sky-500/50 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            title="Capture Live Device GNSS / NavIC Location Fix"
          >
            <LocateFixed className={`w-3 h-3 ${locating ? 'animate-spin' : ''}`} />
            GNSS Fix
          </button>
          <a
            href={googleMapsTheaterUrl}
            target="_blank"
            rel="noreferrer"
            className="px-2 py-1 rounded-md border bg-slate-800/80 border-slate-700 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 text-[11px] font-medium flex items-center gap-1"
            title="Open Active Theater in Google Maps Satellite"
          >
            Google Maps
            <ExternalLink className="w-3 h-3" />
          </a>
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
            {dropFloodMode ? 'Click Map to Drop Flood' : 'Drop Flood Cell'}
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive geospatial disaster relief map"
        className={`flex-1 min-h-[320px] w-full ${dropFloodMode ? 'cursor-crosshair' : ''}`}
      />
    </div>
  );
};
