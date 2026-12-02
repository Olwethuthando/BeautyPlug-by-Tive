/* Prices from Beauty Plug's price list. Edit prices here and every page,
   the booking form and the money dashboard update together. */

export const SERVICE_GROUPS = [
  {
    id: "classic",
    name: "Classic",
    image: "assets/images/classic-2.jpg",
    blurb: "One extension on each natural lash. Neat, defined and natural — the everyday set.",
    items: [
      { id: "classic-full", name: "Classic full set", price: 300 },
      { id: "classic-cateye", name: "Classic cat-eye", price: 350 },
      { id: "classic-refill", name: "Classic refill", price: 200 }
    ]
  },
  {
    id: "hybrid",
    name: "Hybrid",
    image: "assets/images/classic-1.jpg",
    blurb: "Classic and volume lashes mixed for soft texture — fuller than classic, still wispy.",
    items: [
      { id: "hybrid-full", name: "Hybrid full set", price: 350 },
      { id: "hybrid-cateye", name: "Hybrid cat-eye", price: 400 },
      { id: "hybrid-refill", name: "Hybrid refill", price: 200 }
    ]
  },
  {
    id: "volume",
    name: "Volume",
    image: "assets/images/volume-1.jpg",
    blurb: "Lightweight fans on each lash for a full, fluffy, dramatic look.",
    items: [
      { id: "volume-full", name: "Volume full set", price: 400 },
      { id: "volume-cateye", name: "Volume cat-eye", price: 450 },
      { id: "volume-refill", name: "Volume refill", price: 250 }
    ]
  },
  {
    id: "other",
    name: "Other",
    image: null,
    blurb: "Safe removal of old extensions.",
    items: [
      { id: "removal", name: "Lash removal (lashes done by Tive)", price: 50 },
      { id: "removal-other", name: "Lash removal (lashes done elsewhere)", price: 100 }
    ]
  }
];

export const ALL_SERVICES = SERVICE_GROUPS.flatMap((g) =>
  g.items.map((i) => ({ ...i, group: g.id, groupName: g.name }))
);

export function serviceById(id) {
  return ALL_SERVICES.find((s) => s.id === id) || null;
}

export const REMOVALS = SERVICE_GROUPS.find((g) => g.id === "other").items;

/** Combine a lash set with an optional removal into one booking label + price. */
export function combine(set, removal) {
  return {
    serviceName: removal ? `${removal.name} + ${set.name}` : set.name,
    baseServiceName: set.name,
    addOnId: removal ? removal.id : null,
    addOnName: removal ? removal.name : null,
    addOnPrice: removal ? removal.price : 0,
    price: set.price + (removal ? removal.price : 0)
  };
}

export function rand(n) {
  return "R" + Number(n || 0).toLocaleString("en-ZA", { maximumFractionDigits: 0 }).replace(/,/g, " ");
}
