import { validateProperty, validatePropertyStatus } from '@uniihub/shared';

export const createPropertyRules = (body) => validateProperty(body);
export const updatePropertyRules = (body) => validateProperty(body, { partial: true });
export const propertyStatusRules = (body) => validatePropertyStatus(body);
