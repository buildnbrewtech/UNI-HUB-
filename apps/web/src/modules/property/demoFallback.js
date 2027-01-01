// Development-only placeholder demo listings & plotted projects.
// Strictly guarded behind import.meta.env.DEV — never active in production builds
// and never persisted to or overwriting MongoDB records.

export const IS_DEV_MODE = Boolean(import.meta.env?.DEV);

export const DEV_DEMO_SELLERS = [
  {
    id: 'demo-seller-owner-1',
    name: 'Sample Sneha Kulkarni',
    roleLabel: 'Owner',
    locality: 'Dharampeth, Nagpur',
    photo: '/images/profile-owner-1.jpg',
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    note: 'Demo Owner Profile',
  },
  {
    id: 'demo-seller-broker-1',
    name: 'Sample Amit Joshi (Orange City Realty)',
    roleLabel: 'Broker · Premium',
    locality: 'Wardha Road & Manish Nagar, Nagpur',
    photo: '/images/profile-broker-1.jpg',
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    note: 'Demo Broker Profile',
  },
  {
    id: 'demo-seller-broker-2',
    name: 'Sample Vikram Nemade (Nagpur Homes)',
    roleLabel: 'Broker · Free Plan',
    locality: 'Pratap Nagar & Civil Lines, Nagpur',
    photo: null,
    initials: 'VN',
    verificationBadges: { mobile: true, identity: false, documents: true, siteVisit: false },
    note: 'Demo Broker Profile',
  },
];

const RAW_DEMO_PROPERTIES = [
  // Apartments & Flats
  {
    id: 'demo-apt-1',
    shareSlug: 'demo-apt-1',
    title: 'Sample 3 BHK Sunlit Apartment in Manish Nagar',
    type: 'apartment',
    listingType: 'sale',
    price: 7800000,
    area: 1450,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    city: 'Nagpur',
    locality: 'Manish Nagar',
    facing: 'east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isFeaturedDemo: true,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['East Facing', 'Covered Parking', 'Gated Society'],
    amenities: [
      'Covered Car Parking',
      'High-Speed Lift',
      '24x7 Power Backup',
      'CCTV Security',
      'Children Play Area',
      'Rainwater Harvesting',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample east-facing 3 BHK apartment in a gated society with covered car parking, lift, power backup, CCTV security, and landscaped children play area.',
    photos: [
      { id: 'd-apt-1a', url: '/images/apartment.jpg' },
      { id: 'd-apt-1b', url: '/images/interior.jpg' },
      { id: 'd-apt-1c', url: '/images/interior-2.jpg' },
    ],
    createdAt: '2026-12-28T10:00:00.000Z',
  },
  {
    id: 'demo-apt-2',
    shareSlug: 'demo-apt-2',
    title: 'Sample 2 BHK Garden Flat in Trimurti Nagar',
    type: 'apartment',
    listingType: 'rent',
    price: 22000,
    deposit: 60000,
    area: 1120,
    bedrooms: 2,
    bathrooms: 2,
    furnishing: 'fully_furnished',
    city: 'Nagpur',
    locality: 'Trimurti Nagar',
    facing: 'north',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Near IT Park', 'Modular Kitchen', 'Ready to Move'],
    amenities: [
      'Modular Kitchen',
      'Split Air Conditioning',
      'Dedicated Car Parking',
      '24x7 Water Supply',
      'Intercom Facility',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample furnished 2 BHK family flat near IT Park with modular kitchen, split ACs, dedicated two-wheeler & car parking, and 24x7 water supply.',
    photos: [
      { id: 'd-apt-2a', url: '/images/apartment-2.jpg' },
      { id: 'd-apt-2b', url: '/images/interior-2.jpg' },
    ],
    createdAt: '2026-12-29T09:30:00.000Z',
  },
  {
    id: 'demo-apt-3',
    shareSlug: 'demo-apt-3',
    title: 'Sample 3 BHK Sky-View Residence in Pratap Nagar',
    type: 'apartment',
    listingType: 'sale',
    price: 9200000,
    area: 1620,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    city: 'Nagpur',
    locality: 'Pratap Nagar',
    facing: 'north_east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: false,
    isFeaturedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Corner Balcony', 'Clubhouse Access', 'Solar Water'],
    amenities: [
      'Clubhouse & Gym',
      'Rooftop Walking Track',
      'Solar Water Heating',
      'Intercom Security',
      'Visitor Parking',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample corner apartment with wide balcony, clubhouse access, rooftop walking track, solar water heating, and intercom security.',
    photos: [
      { id: 'd-apt-3a', url: '/images/apartment-3.jpg' },
      { id: 'd-apt-3b', url: '/images/interior.jpg' },
    ],
    createdAt: '2026-12-30T14:20:00.000Z',
  },
  {
    id: 'demo-apt-4',
    shareSlug: 'demo-apt-4',
    title: 'Sample 3 BHK Parkfront Residence in Baner',
    type: 'apartment',
    listingType: 'sale',
    price: 13500000,
    area: 1740,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    city: 'Pune',
    locality: 'Baner',
    facing: 'east',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Park View Deck', 'EV Charging Bay', 'Direct Owner'],
    amenities: [
      'EV Charging Point',
      'Swimming Pool',
      'Co-Working Lounge',
      '24x7 Security',
      'Dual Elevators',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample bright 3 BHK apartment overlooking landscaped greens in Baner with wide deck balcony, EV charging bay, and low-density floor plate.',
    photos: [
      { id: 'd-apt-4a', url: '/images/apartment-4.jpg' },
      { id: 'd-apt-4b', url: '/images/interior.jpg' },
    ],
    createdAt: '2026-12-31T08:15:00.000Z',
  },

  // Villas
  {
    id: 'demo-villa-1',
    shareSlug: 'demo-villa-1',
    title: 'Sample 4 BHK Courtyard Villa on Koradi Road',
    type: 'villa',
    listingType: 'sale',
    price: 18000000,
    area: 3500,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'fully_furnished',
    city: 'Nagpur',
    locality: 'Koradi Road',
    facing: 'north',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isFeaturedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Private Lawn', 'Double-Height Living', 'Solar Backup'],
    amenities: [
      'Private Landscaped Lawn',
      '5 kW Rooftop Solar',
      'Two Covered Car Bays',
      'Rainwater Harvesting',
      'Video Door Phone',
      'Gated Perimeter Security',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample luxury duplex villa featuring private lawn, double-height living room, solar backup, rainwater harvesting, and two covered parking bays.',
    photos: [
      { id: 'd-vil-1a', url: '/images/villa.jpg' },
      { id: 'd-vil-1b', url: '/images/interior.jpg' },
      { id: 'd-vil-1c', url: '/images/interior-2.jpg' },
    ],
    createdAt: '2026-12-27T11:00:00.000Z',
  },
  {
    id: 'demo-villa-2',
    shareSlug: 'demo-villa-2',
    title: 'Sample 4 BHK Duplex Villa in Besa',
    type: 'villa',
    listingType: 'sale',
    price: 14500000,
    area: 2800,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'semi_furnished',
    city: 'Nagpur',
    locality: 'Besa',
    facing: 'east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Gated Enclave', 'Teakwood Finishes', 'Clubhouse Gym'],
    amenities: [
      'Courtyard Garden',
      'Clubhouse & Fitness Studio',
      '24-Hour Security',
      'Underground Cabling',
      'Solar Street Lights',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample gated-community duplex villa with teakwood finishes, manicured courtyard garden, clubhouse gym access, and 24-hour perimeter security.',
    photos: [
      { id: 'd-vil-2a', url: '/images/villa-2.jpg' },
      { id: 'd-vil-2b', url: '/images/interior-2.jpg' },
    ],
    createdAt: '2026-12-30T17:45:00.000Z',
  },
  {
    id: 'demo-villa-3',
    shareSlug: 'demo-villa-3',
    title: 'Sample 3 BHK Garden Villa for Rent in Civil Lines',
    type: 'villa',
    listingType: 'rent',
    price: 55000,
    deposit: 165000,
    area: 2600,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'fully_furnished',
    city: 'Nagpur',
    locality: 'Civil Lines',
    facing: 'south_east',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isFeaturedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Heritage Green Zone', 'Private Porch', 'Staff Quarter'],
    amenities: [
      'Shaded Garden Lawn',
      'Modular Kitchen',
      'Staff Room',
      'Power Backup Inverter',
      'Covered Porch Parking',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample quiet residential villa in Civil Lines with private porch, modular kitchen, servant quarter, and shaded garden lawn.',
    photos: [
      { id: 'd-vil-3a', url: '/images/villa-3.jpg' },
      { id: 'd-vil-3b', url: '/images/interior.jpg' },
    ],
    createdAt: '2026-12-31T10:10:00.000Z',
  },

  // Independent Houses
  {
    id: 'demo-house-1',
    shareSlug: 'demo-house-1',
    title: 'Sample 3 BHK Independent House in Dharampeth',
    type: 'house',
    listingType: 'sale',
    price: 12500000,
    area: 2200,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    city: 'Nagpur',
    locality: 'Dharampeth',
    facing: 'north_east',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isFeaturedDemo: true,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Freehold Plot', 'Tree-Lined Lane', 'Direct Owner'],
    amenities: [
      'Private Compound Gate',
      'Front Garden',
      'Terrace Solar Provision',
      'Municipal + Borewell Water',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample independent house on a quiet tree-lined lane in Dharampeth with compound gate, front garden, and terrace solar provision.',
    photos: [
      { id: 'd-hse-1a', url: '/images/house-1.jpg' },
      { id: 'd-hse-1b', url: '/images/interior.jpg' },
    ],
    createdAt: '2026-12-26T12:00:00.000Z',
  },
  {
    id: 'demo-house-2',
    shareSlug: 'demo-house-2',
    title: 'Sample Two-Floor Bungalow in Ramdaspeth',
    type: 'house',
    listingType: 'sale',
    price: 16200000,
    area: 2950,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'unfurnished',
    city: 'Nagpur',
    locality: 'Ramdaspeth',
    facing: 'east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Prime Central Location', 'Dual Car Parking', 'Open Terrace'],
    amenities: [
      'Dual Covered Parking',
      'NMC + Borewell Water',
      'Large Open Terrace',
      'Teak Main Entrance',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample spacious two-floor bungalow close to schools and hospitals with dual car parking, borewell + NMC water connection, and open terrace.',
    photos: [
      { id: 'd-hse-2a', url: '/images/house-2.jpg' },
      { id: 'd-hse-2b', url: '/images/interior-2.jpg' },
    ],
    createdAt: '2026-12-25T15:00:00.000Z',
  },
  {
    id: 'demo-house-3',
    shareSlug: 'demo-house-3',
    title: 'Sample 2 BHK Independent Home for Rent in Laxmi Nagar',
    type: 'house',
    listingType: 'rent',
    price: 28000,
    deposit: 84000,
    area: 1550,
    bedrooms: 2,
    bathrooms: 2,
    furnishing: 'semi_furnished',
    city: 'Nagpur',
    locality: 'Laxmi Nagar',
    facing: 'west',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Ground Floor', 'Covered Porch', 'Family Friendly'],
    amenities: ['Covered Car Porch', 'Sit-Out Balcony', 'Wardrobes Included', '24x7 Water'],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample ground-floor independent home with covered car porch, balcony sit-out, and peaceful neighbourhood.',
    photos: [
      { id: 'd-hse-3a', url: '/images/house-3.jpg' },
      { id: 'd-hse-3b', url: '/images/interior.jpg' },
    ],
    createdAt: '2026-12-31T11:30:00.000Z',
  },

  // Residential Plots / Land
  {
    id: 'demo-plot-1',
    shareSlug: 'demo-plot-1',
    title: 'Sample NA Residential Plot on Wardha Road',
    type: 'plot',
    listingType: 'sale',
    price: 4250000,
    area: 2000,
    city: 'Nagpur',
    locality: 'Wardha Road',
    facing: 'east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isFeaturedDemo: true,
    isRecommendedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['NMRDA Sanctioned', '12m Concrete Road', 'Near Metro'],
    amenities: [
      '12m Cement Concrete Road',
      'Underground Drainage',
      'LED Street Lighting',
      'Water Pipeline Ready',
      'Avenue Plantation',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample clear-title NA residential plot near Wardha Road metro corridor with 12m concrete road, underground drainage, and street lighting.',
    photos: [
      { id: 'd-plt-1a', url: '/images/plot.jpg' },
      { id: 'd-plt-1b', url: '/images/hero.jpg' },
    ],
    createdAt: '2026-12-29T16:00:00.000Z',
  },
  {
    id: 'demo-plot-2',
    shareSlug: 'demo-plot-2',
    title: 'Sample Park-Facing Corner Plot in Hingna Layout',
    type: 'plot',
    listingType: 'sale',
    price: 3400000,
    area: 1650,
    city: 'Nagpur',
    locality: 'Hingna',
    facing: 'north_east',
    listedByRole: 'owner',
    status: 'live',
    isSponsored: false,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['Corner Plot', 'Park Frontage', 'Clear Title Deed'],
    amenities: ['Garden Frontage', 'Demarcated Boundary Stones', 'Water Connection', '9m Road'],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample corner residential plot in an NMRDA-sanctioned layout with park frontage, compound fencing, and water line ready.',
    photos: [{ id: 'd-plt-2a', url: '/images/plot.jpg' }],
    createdAt: '2026-12-31T07:40:00.000Z',
  },

  // Commercial Properties
  {
    id: 'demo-com-1',
    shareSlug: 'demo-com-1',
    title: 'Sample Plug-and-Play Office Floor in Sitabuldi',
    type: 'commercial',
    listingType: 'rent',
    price: 68000,
    deposit: 204000,
    area: 1850,
    furnishing: 'fully_furnished',
    city: 'Nagpur',
    locality: 'Sitabuldi',
    facing: 'east',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['24 Workstations', 'Conference Cabin', 'Metro Connectivity'],
    amenities: [
      '24 Ergonomic Workstations',
      '10-Seat Conference Room',
      'DG Power Backup',
      'Passenger Elevator',
      'Pantry & Washrooms',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: false },
    description:
      'Sample plug-and-play commercial office floor in central Sitabuldi with 24-seat workstation setup, conference room, lift, and power backup.',
    photos: [
      { id: 'd-com-1a', url: '/images/commercial.jpg' },
      { id: 'd-com-1b', url: '/images/commercial-3.jpg' },
    ],
    createdAt: '2026-12-28T13:15:00.000Z',
  },
  {
    id: 'demo-com-2',
    shareSlug: 'demo-com-2',
    title: 'Sample High-Street Retail Showroom in Shankar Nagar',
    type: 'commercial',
    listingType: 'sale',
    price: 21500000,
    area: 2100,
    furnishing: 'unfurnished',
    city: 'Nagpur',
    locality: 'Shankar Nagar',
    facing: 'north',
    listedByRole: 'broker',
    status: 'live',
    isSponsored: true,
    isFeaturedDemo: true,
    isDemoFallback: true,
    contactProtected: true,
    unlockEligible: true,
    highlights: ['30 ft Main-Road Frontage', 'Visitor Parking', 'High Footfall'],
    amenities: [
      'Double-Height Glass Facade',
      'Dedicated Customer Parking',
      '3-Phase Commercial Power',
      'Fire Safety Compliance',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    description:
      'Sample main-road glass-front showroom space with 30ft frontage, dedicated visitor parking, and high footfall visibility.',
    photos: [
      { id: 'd-com-2a', url: '/images/commercial-2.jpg' },
      { id: 'd-com-2b', url: '/images/commercial.jpg' },
    ],
    createdAt: '2026-12-30T19:00:00.000Z',
  },
];

// Promotion tiers are independent of verification: Featured only applies when not Sponsored.
export const DEV_DEMO_PROPERTIES = RAW_DEMO_PROPERTIES.map((p) => ({
  ...p,
  isFeatured: Boolean(p.isFeaturedDemo) && !p.isSponsored,
}));

export function getPropertyPromotionRank(p = {}) {
  if (p.isSponsored) return 3;
  if (p.isFeatured) return 2;
  if (p.isRecommendedDemo) return 1;
  return 0;
}

export function sortPropertiesByPromotionPriority(list = [], sort = 'newest') {
  return [...list].sort((a, b) => {
    const rankDiff = getPropertyPromotionRank(b) - getPropertyPromotionRank(a);
    if (rankDiff !== 0) return rankDiff;
    if (sort === 'price_asc') return (a.price || 0) - (b.price || 0);
    if (sort === 'price_desc') return (b.price || 0) - (a.price || 0);
    if (sort === 'area_desc') return (b.area || 0) - (a.area || 0);
    if (sort === 'area_asc') return (a.area || 0) - (b.area || 0);
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

function buildGridSvgPlots(prefix, count, cols, basePrice, baseSize) {
  return Array.from({ length: count }, (_, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellW = Math.floor(860 / cols);
    const cellH = 88;
    const x = 60 + col * (cellW + 10);
    const y = 55 + row * (cellH + 22);
    const w = cellW - 8;
    const h = cellH;
    const sizeSqFt = baseSize + (idx % 3) * 250;
    const price = basePrice + (idx % 3) * 450000;
    const status = idx % 7 === 6 ? 'sold' : idx % 5 === 4 ? 'on_hold' : 'available';
    return {
      id: `${prefix}-plot-${idx + 1}`,
      plotNumber: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
      sizeSqFt,
      areaValue: sizeSqFt,
      areaUnit: 'sq_ft',
      dimensions: idx % 2 === 0 ? '30 x 50 ft' : '35 x 50 ft',
      facing: idx % 2 === 0 ? 'east' : 'north_east',
      price,
      status,
      notes: idx === 0 ? 'Corner plot near landscaped park entrance' : '',
      hold: { status: status === 'on_hold' ? 'approved' : 'none', expiresAt: null },
      svgPoints: [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
        [x, y],
      ],
    };
  });
}

export const DEV_DEMO_LAYOUTS = [
  {
    id: 'demo-layout-1',
    shareSlug: 'demo-layout-1',
    requestCode: 'MAP-DEMO01',
    title: 'Sample Orange Meadows Plotted Enclave',
    isFeatured: true,
    developerName: 'Sample Orange City Infra LLP',
    description:
      'Sample NMRDA-sanctioned gated residential plotted township off Wardha Road featuring 40 ft & 30 ft cement concrete roads, landscaped central park, underground electrification, sewage treatment plant, and grand security entrance.',
    city: 'Nagpur',
    locality: 'Wardha Road',
    totalAreaSqFt: 145000,
    estimatedPlots: 20,
    status: 'live',
    mappingStatus: 'published',
    isVerifiedPublic: true,
    listedByRole: 'broker',
    holdHours: 24,
    mapMode: 'plain_svg',
    contactProtected: true,
    unlockEligible: false,
    isDemoFallback: true,
    coverImage: '/images/plot.jpg',
    photos: [
      { id: 'dl-1a', url: '/images/plot.jpg' },
      { id: 'dl-1b', url: '/images/villa-2.jpg' },
      { id: 'dl-1c', url: '/images/hero.jpg' },
    ],
    amenities: [
      '40 ft & 30 ft Concrete Roads',
      'Grand Entrance Security Arch',
      'Central Landscaped Park',
      'Underground Drainage & STP',
      'Solar LED Street Lights',
      'Individual Water Tap Connection',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    priceRange: { min: 3200000, max: 4100000 },
    areaRange: { min: 1500, max: 2000 },
    counts: { total: 20, available: 14, on_hold: 4, sold: 2 },
    plots: buildGridSvgPlots('OM', 20, 5, 3200000, 1500),
  },
  {
    id: 'demo-layout-2',
    shareSlug: 'demo-layout-2',
    requestCode: 'MAP-DEMO02',
    title: 'Sample Besa Green Courtyard Layout',
    developerName: 'Sample Vidarbha Estates',
    description:
      'Sample boutique 12-plot residential development in Besa with demarcated plot boundary stones, avenue plantation, storm-water drainage, and immediate registration readiness.',
    city: 'Nagpur',
    locality: 'Besa',
    totalAreaSqFt: 68000,
    estimatedPlots: 12,
    status: 'live',
    mappingStatus: 'published',
    isVerifiedPublic: true,
    listedByRole: 'owner',
    holdHours: 24,
    mapMode: 'plain_svg',
    contactProtected: true,
    unlockEligible: false,
    isDemoFallback: true,
    coverImage: '/images/villa-2.jpg',
    photos: [
      { id: 'dl-2a', url: '/images/villa-2.jpg' },
      { id: 'dl-2b', url: '/images/plot.jpg' },
    ],
    amenities: [
      '30 ft Internal Cement Roads',
      'Compound Wall Perimeter',
      'Children Play Garden',
      '24x7 Overhead Water Tank',
      'Three-Phase Electricity Network',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    priceRange: { min: 3500000, max: 4400000 },
    areaRange: { min: 1600, max: 2100 },
    counts: { total: 12, available: 8, on_hold: 2, sold: 2 },
    plots: buildGridSvgPlots('BG', 12, 4, 3500000, 1600),
  },
  {
    id: 'demo-layout-3',
    shareSlug: 'demo-layout-3',
    requestCode: 'MAP-DEMO03',
    title: 'Sample Sahyadri Hills Villa Plots',
    developerName: 'Sample Crestline Developers',
    description:
      'Sample elevated residential villa plot community near Bavdhan hills with wide internal boulevard, clubhouse zone, jogging track, and underground utility ducts.',
    city: 'Pune',
    locality: 'Bavdhan',
    totalAreaSqFt: 112000,
    estimatedPlots: 16,
    status: 'live',
    mappingStatus: 'published',
    isVerifiedPublic: true,
    listedByRole: 'broker',
    holdHours: 24,
    mapMode: 'plain_svg',
    contactProtected: true,
    unlockEligible: false,
    isDemoFallback: true,
    coverImage: '/images/villa-3.jpg',
    photos: [
      { id: 'dl-3a', url: '/images/villa-3.jpg' },
      { id: 'dl-3b', url: '/images/plot.jpg' },
    ],
    amenities: [
      'Hill-View Jogging Track',
      'Clubhouse & Community Lawn',
      'Gated Entry with Boom Barrier',
      'Underground Power & Fiber Ducts',
      'Rainwater Percolation Pits',
    ],
    verificationBadges: { mobile: true, identity: true, documents: true, siteVisit: true },
    priceRange: { min: 5400000, max: 6300000 },
    areaRange: { min: 1800, max: 2300 },
    counts: { total: 16, available: 11, on_hold: 3, sold: 2 },
    plots: buildGridSvgPlots('SH', 16, 4, 5400000, 1800),
  },
];

export function findDevDemoLayout(idOrSlug) {
  if (!IS_DEV_MODE || !idOrSlug) return null;
  return (
    DEV_DEMO_LAYOUTS.find((l) => l.id === idOrSlug || l.shareSlug === idOrSlug) || null
  );
}

export function filterDevDemoProperties(filters = {}) {
  if (!IS_DEV_MODE) {
    return { items: [], total: 0, page: 1, pages: 1 };
  }
  let items = [...DEV_DEMO_PROPERTIES];
  const q = String(filters.q || '').trim().toLowerCase();
  const city = String(filters.city || '').trim().toLowerCase();
  const locality = String(filters.locality || '').trim().toLowerCase();
  const type = String(filters.type || '').trim();
  const category = String(filters.category || '').trim().toLowerCase();
  const listingType = String(filters.listingType || '').trim();
  const furnishing = String(filters.furnishing || '').trim();
  const minBed = Number(filters.bedrooms || 0);
  const minPrice = Number(filters.minPrice || 0);
  const maxPrice = Number(filters.maxPrice || 0);
  const minArea = Number(filters.minArea || 0);
  const maxArea = Number(filters.maxArea || 0);

  if (q) {
    items = items.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.locality.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q),
    );
  }
  if (city) items = items.filter((p) => p.city.toLowerCase().includes(city));
  if (locality) items = items.filter((p) => p.locality.toLowerCase().includes(locality));
  if (type) {
    items = items.filter((p) => p.type === type);
  } else if (category) {
    if (category === 'residential') {
      items = items.filter((p) => ['apartment', 'house', 'villa'].includes(p.type));
    } else if (category === 'commercial') {
      items = items.filter((p) => p.type === 'commercial');
    } else if (category === 'plots' || category === 'plot' || category === 'land') {
      items = items.filter((p) => p.type === 'plot');
    }
  }
  if (listingType) items = items.filter((p) => p.listingType === listingType);
  if (furnishing) items = items.filter((p) => p.furnishing === furnishing);
  if (minBed > 0) items = items.filter((p) => Number(p.bedrooms || 0) >= minBed);
  if (minPrice > 0) items = items.filter((p) => p.price >= minPrice);
  if (maxPrice > 0) items = items.filter((p) => p.price <= maxPrice);
  if (minArea > 0) items = items.filter((p) => Number(p.area || 0) >= minArea);
  if (maxArea > 0) items = items.filter((p) => Number(p.area || 0) <= maxArea);

  items = sortPropertiesByPromotionPriority(items, filters.sort);

  const pageNum = Math.max(1, Number(filters.page) || 1);
  const pageSize = 12;
  const total = items.length;
  return {
    items: items.slice((pageNum - 1) * pageSize, pageNum * pageSize),
    total,
    page: pageNum,
    pages: Math.ceil(total / pageSize) || 1,
  };
}
