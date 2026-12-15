/**
 * M3.1-C explicit adapter for the pre-existing organicAgents controller.
 * IDs are retained from M3-D; coordinates were re-laid out in metres.
 * Do not bake previous lane or crossing positions into agent state on merge.
 */
import { M3_ROAD_GRAPH, type XYZ } from "./roadGraph";
import { M3_PEDESTRIAN_NAV_GRAPH,M3_VEHICLE_NAV_GRAPH } from "./navigation";
export type CityNavigationExport={
  schemaVersion:"m31c-navigation/1.0";
  roadGraphSchema:"m3d-roadgraph/1.0";
  coordinateSystem:"right-handed-X-east-Y-up-Z-south";
  lanePoints:Record<string,XYZ[]>;
  walkingPoints:Record<string,XYZ[]>;
  laneIds:string[];walkArcIds:string[];
  migration:{idsPreserved:true;geometryChanged:true;
    resetAgentProgressOnGraphChange:true;reinitializeAgentPathLength:true;
    legacyStraightEdgeId:string};
};
export function exportCityNavigation():CityNavigationExport{
  return {
    schemaVersion:"m31c-navigation/1.0",
    roadGraphSchema:M3_ROAD_GRAPH.schemaVersion,
    coordinateSystem:M3_ROAD_GRAPH.coordinateSystem,
    lanePoints:Object.fromEntries(M3_ROAD_GRAPH.lanes.map(x=>[x.id,x.centerline])),
    walkingPoints:Object.fromEntries(M3_PEDESTRIAN_NAV_GRAPH.arcs.map(x=>[x.id,x.centerline])),
    laneIds:M3_VEHICLE_NAV_GRAPH.arcs.map(x=>x.id),
    walkArcIds:M3_PEDESTRIAN_NAV_GRAPH.arcs.map(x=>x.id),
    migration:{idsPreserved:true,geometryChanged:true,resetAgentProgressOnGraphChange:true,
      reinitializeAgentPathLength:true,
      legacyStraightEdgeId:M3_ROAD_GRAPH.compatibility.legacyStraightEdgeId},
  };
}
export const M31_CITY_NAVIGATION=exportCityNavigation();
