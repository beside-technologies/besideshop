export const SOURCING_COUNTRIES = [
  'China',
  'India',
  'Vietnam',
  'Indonesia',
  'Turkey',
  'Bangladesh',
] as const;

export type SourcingCountry = (typeof SOURCING_COUNTRIES)[number];

export const SOURCING_COUNTRIES_TEXT =
  'China, India, Vietnam, Indonesia, Turkey, and Bangladesh';

export const SOURCING_CATEGORIES = [
  'Heavy-Duty Machines',
  'Construction Equipment',
  'Gadget Stores',
  'Car Spare Parts',
  'Solar & Power',
  'Household Items',
  'Fashion',
  'Hospitality & Packaging',
  'Fast-Moving Consumer Goods (FMCG)',
  'Other Custom Sourcing',
] as const;

export type SourcingCategory = (typeof SOURCING_CATEGORIES)[number];
