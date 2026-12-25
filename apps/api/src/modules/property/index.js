// Public entry of the Property module.
// Other code must import from here only – never from the module's internal files.
import { propertyRouter } from './property.routes.js';
import { propertyService } from './property.service.js';

export const propertyModule = {
  name: 'property',
  basePath: '/properties',
  router: propertyRouter,
  runMaintenance: () => propertyService.expireStaleListings(),
};
