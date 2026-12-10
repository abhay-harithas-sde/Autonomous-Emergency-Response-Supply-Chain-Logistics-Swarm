import type { ScenarioId } from './types';
import {
  SCENARIO_GEO_ANCHORS,
  xyToLatLng,
  SCENARIO_CATALOG,
  type ScenarioBlueprint,
} from './scenarios/catalog';
import { buildCoastalCyclone } from './scenarios/coastalCyclone';
import { buildMountainSeismic } from './scenarios/mountainSeismic';
import { buildUrbanGridCollapse } from './scenarios/urbanGridCollapse';
import { buildRiverDamBreach } from './scenarios/riverDamBreach';

export { SCENARIO_GEO_ANCHORS, xyToLatLng, SCENARIO_CATALOG };
export type { ScenarioBlueprint };

/**
 * Instantiates a clean scenario blueprint (nodes, corridors, weather, depots, hubs, fleet)
 * for the requested disaster theater.
 */
export function buildScenario(id: ScenarioId): ScenarioBlueprint {
  if (id === 'mountain-seismic') {
    return buildMountainSeismic();
  }
  if (id === 'urban-grid-collapse') {
    return buildUrbanGridCollapse();
  }
  if (id === 'river-dam-breach') {
    return buildRiverDamBreach();
  }
  return buildCoastalCyclone();
}