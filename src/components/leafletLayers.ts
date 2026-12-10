import L from 'leaflet';
import type { IndiaGovTelemetry } from '@shared/types';

export type TileStyle = 'DARK' | 'OSM' | 'SATELLITE' | 'BHUVAN_GOV';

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
