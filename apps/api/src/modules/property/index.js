// Public entry of the Property module.
// Other code must import from here only – never from the module's internal files.
import { plotMapRouter } from './map/plotMap.routes.js';
import { plotMapService } from './map/plotMap.service.js';
import { propertyRouter } from './property.routes.js';
import { propertyService } from './property.service.js';

export const propertyModule = {
  name: 'property',
  basePath: '/properties',
  router: propertyRouter,
  runMaintenance: async () => {
    await propertyService.expireStaleListings();
    await plotMapService.expireStalePlotHolds();
  },
};

export const plotMapModule = {
  name: 'plotMap',
  basePath: '/layouts',
  router: plotMapRouter,
};
