import L from 'leaflet';
import { xyToLatLng } from '@shared/scenarios';
import { SUPPLY_META, type IndiaGovTelemetry, type SimulationState } from '@shared/types';

export type TileStyle = 'DARK' | 'OSM' | 'SATELLITE' | 'BHUVAN_GOV';

export interface DeviceGnssFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

/**
 * Replaces active Leaflet base tile layers with orbital, Bhuvan WMS,
 * dark tactical, or civic cartography plus live precipitation radar overlays.
 */
export function applyLeafletBaseLayers(
  map: L.Map,
  tileStyle: TileStyle,
  showRadarLayer: boolean,
  showBhuvanRoads: boolean,
  radarTilePath?: string | null,
  indiaGov?: IndiaGovTelemetry
): void {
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
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: 'ISRO NRSC Bhuvan WMS • India Govt',
      maxZoom: 18,
      opacity: 0.45,
    }).addTo(map);

    const bhuvanUrl = indiaGov?.bhuvanWmsUrl ?? 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms';
    L.tileLayer
      .wms(bhuvanUrl, {
        layers: indiaGov?.bhuvanBaseLayer ?? 'india4',
        format: 'image/png',
        transparent: true,
        version: '1.3.0',
        attribution: 'ISRO Bhuvan NRSC',
      })
      .addTo(map);

    if (showBhuvanRoads) {
      L.tileLayer
        .wms(bhuvanUrl, {
          layers: `${indiaGov?.bhuvanRoadLayer ?? 'mmi:india_roads'},${
            indiaGov?.bhuvanWaterLayer ?? 'basemap:waterbody_DEM'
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

  if (showRadarLayer && radarTilePath) {
    L.tileLayer(radarTilePath, {
      maxZoom: 18,
      opacity: 0.55,
    }).addTo(map);
  }
}

function getVehicleMarkerColor(type: SimulationState['vehicles'][number]['type']): string {
  if (type === 'CARGO_UAV') return '#38bdf8';
  if (type === 'AMPHIBIOUS_CRAFT') return '#2dd4bf';
  if (type === 'REEFER_VAN') return '#a78bfa';
  return '#facc15';
}

/**
 * Renders live weather hazard circles, orbital satellite markers, GNSS fix, corridors,
 * depots, relief hubs, and moving vehicles onto the Leaflet overlay layer group.
 */
export function renderLeafletTacticalEntities(
  group: L.LayerGroup,
  state: SimulationState,
  focusedVehicleId: string | null,
  deviceFix: DeviceGnssFix | null,
  onToggleEdge: (edgeId: string) => void
): void {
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
      continue;
    }

    if (hub) {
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
      continue;
    }

    L.circleMarker([lat, lng], {
      radius: 4,
      color: node.status === 'ISOLATED' ? '#ef4444' : '#64748b',
      weight: 1.5,
      fillColor: '#1e293b',
      fillOpacity: 0.9,
    }).addTo(group);
  }

  for (const v of state.vehicles) {
    const [lat, lng] = xyToLatLng(v.x, v.y, state.geoAnchor);
    const isFocused = focusedVehicleId === v.id;
    const color = getVehicleMarkerColor(v.type);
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
}
