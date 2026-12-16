export const sampleAssociates = ["Avery Quinn", "Morgan Reed", "Riley Chen", "Jordan Ellis"] as const;
export const sampleContacts = ["Sample Contact A", "Sample Contact B", "Sample Contact C", "Sample Contact D"] as const;
export const sampleGowns = [
  { name: "Moonlit Satin", fabric: "Satin", color: "Ivory", trim: "Pearls", silhouette: "A-line", vendor: 1, price: 1620 },
  { name: "Garden Lace", fabric: "Lace", color: "Champagne", trim: "Applique", silhouette: "Fit and flare", vendor: 2, price: 1900 },
  { name: "Cloud Tulle", fabric: "Tulle", color: "Blush", trim: "Beading", silhouette: "Ball gown", vendor: 1, price: 2200 },
  { name: "City Crepe", fabric: "Crepe", color: "Ivory", trim: "Buttons", silhouette: "Sheath", vendor: 2, price: 1425 },
  { name: "Orchard Satin", fabric: "Satin", color: "Champagne", trim: "Applique", silhouette: "A-line", vendor: 2, price: 1800 }
] as const;

export interface SampleSpecialOrder {
  orderDate: string;
  eventDate: string;
  contact: typeof sampleContacts[number];
  associate: typeof sampleAssociates[number];
  percentPaid: number;
  items: { gown: number; quantity: number; size: string }[];
}
