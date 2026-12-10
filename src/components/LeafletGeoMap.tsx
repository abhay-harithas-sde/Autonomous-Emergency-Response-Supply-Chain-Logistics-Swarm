import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { SimulationState } from '@shared/types';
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
import {
  applyLeafletBaseLayers,
  renderLeafletTacticalEntities,
  type DeviceGnssFix,
  type TileStyle,
} from './leafletLayers';
import { GoogleMapsEmbedFrame } from './GoogleMapsEmbedFrame';

interface LeafletGeoMapProps {
  state: SimulationState;
  focusedVehicleId: string | null;
  onSpawnFloodAt: (x: number, y: number) => void;
  onToggleEdge: (edgeId: string) => void;
}

/** Live Leaflet GIS map with Bhuvan satellite/OSM layers, radar overlays, and GNSS vehicle pins. */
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
  const [customTile, setCustomTile] = useState<TileStyle | null>(null);
  const tileStyle = customTile ?? (theme === 'light' ? 'OSM' : 'DARK');
  const initialAnchorRef = useRef(state.geoAnchor);
  const [showRadarLayer, setShowRadarLayer] = useState(true);
  const [showBhuvanRoads, setShowBhuvanRoads] = useState(false);
  const [deviceFix, setDeviceFix] = useState<DeviceGnssFix | null>(null);
  const [locating, setLocating] = useState(false);
  const [showGoogleEmbed, setShowGoogleEmbed] = useState(false);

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

    applyLeafletBaseLayers(
      map,
      tileStyle,
      showRadarLayer,
      showBhuvanRoads,
      state.satelliteTelemetry?.radarTilePath,
      state.indiaGovTelemetry
    );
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
    renderLeafletTacticalEntities(group, state, focusedVehicleId, deviceFix, onToggleEdge);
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
          <button
            type="button"
            aria-pressed={showGoogleEmbed}
            onClick={() => setShowGoogleEmbed((v) => !v)}
            className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition ${
              showGoogleEmbed
                ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200'
            }`}
            title="Toggle Embedded Google Maps Disaster View"
          >
            {showGoogleEmbed ? 'Leaflet Overlays' : 'Google Maps Live'}
          </button>
          <a
            href={googleMapsTheaterUrl}
            target="_blank"
            rel="noreferrer"
            className="px-2 py-1 rounded-md border bg-slate-800/80 border-slate-700 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 text-[11px] font-medium flex items-center gap-1"
            title="Open Active Theater in Google Maps Satellite"
          >
            Open Maps <ExternalLink className="w-3 h-3" />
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

      {showGoogleEmbed && (
        <GoogleMapsEmbedFrame
          anchor={state.geoAnchor}
          regionLabel={state.geoAnchor.regionLabel}
        />
      )}
      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive geospatial disaster relief map"
        className={
          showGoogleEmbed
            ? 'hidden'
            : `flex-1 min-h-[320px] w-full ${dropFloodMode ? 'cursor-crosshair' : ''}`
        }
      />
    </div>
  );
};
