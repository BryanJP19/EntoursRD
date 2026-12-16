import type { BookingStatus, BookingType, Currency, PaymentMethod, PaymentPlan, TourCategory } from '@entours/shared/constants';

export interface TourCard {
  id: string;
  slug: string;
  name: string;
  summary: string;
  category: TourCategory;
  destination: { slug: string; name: string; province: string | null };
  durationDays: number;
  durationLabel: string;
  currency: Currency;
  priceAdult: number;
  isFeatured: boolean;
  isDemo: boolean;
  highlights: string[];
  image: { url: string; alt: string } | null;
  nextDate: { id: string; startDate: string; seatsLeft: number } | null;
  availableDates: number;
  rating: number | null;
  reviewCount: number;
}

export interface TourDateInfo {
  id: string;
  startDate: string;
  endDate: string;
  departureTime: string | null;
  capacity: number;
  seatsLeft: number;
  priceOverride: number | null;
  status: 'OPEN' | 'CLOSED';
}

export interface Addon {
  id: string;
  name: string;
  description: string | null;
  price: number;
  perPerson: boolean;
}

export interface TourDetail {
  id: string;
  slug: string;
  name: string;
  summary: string;
  description: string;
  category: TourCategory;
  destination: { slug: string; name: string; province: string | null; region: string | null };
  durationDays: number;
  durationLabel: string;
  currency: Currency;
  priceAdult: number;
  priceChild: number | null;
  priceGroup: number | null;
  groupMinSize: number | null;
  pricePrivate: number | null;
  depositPerPerson: number | null;
  meetingPoint: string;
  departureTime: string | null;
  latitude: number | null;
  longitude: number | null;
  videoUrl: string | null;
  highlights: string[];
  includes: string[];
  excludes: string[];
  recommendations: string[];
  whatToBring: string[];
  cancellationPolicy: string;
  itinerary: { time: string; title: string; description: string }[];
  seoTitle: string | null;
  seoDescription: string | null;
  isDemo: boolean;
  images: { id: string; url: string; alt: string }[];
  dates: TourDateInfo[];
  addons: Addon[];
  reviews: { id: string; authorName: string; rating: number; comment: string; createdAt: string }[];
  rating: number | null;
  reviewCount: number;
}

export interface Destination {
  id: string;
  slug: string;
  name: string;
  province: string | null;
  region: string | null;
  description: string | null;
  imageUrl: string | null;
  tourCount: number;
  fromPrice: number;
}

export interface UpcomingDate {
  id: string;
  startDate: string;
  seatsLeft: number;
  capacity: number;
  price: number;
  tour: { slug: string; name: string; destination: string; durationLabel: string; image: { url: string; alt: string } | null };
}

export interface PricingResult {
  lines: { label: string; quantity: number; unitPrice: number; total: number }[];
  subtotal: number;
  addonsTotal: number;
  discount: number;
  total: number;
  amountDueNow: number;
  couponApplied: string | null;
  couponError: string | null;
}

export interface Booking {
  id: string;
  code: string;
  status: BookingStatus;
  type: BookingType;
  adults: number;
  children: number;
  currency: Currency;
  subtotal: number;
  addonsTotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  balance: number;
  paymentPlan: PaymentPlan;
  paymentMethod: PaymentMethod;
  coupon: string | null;
  createdAt: string;
  customer: { firstName: string; lastName: string; email: string; phone: string };
  tour: { slug: string; name: string; meetingPoint: string; departureTime: string | null; durationLabel: string; cancellationPolicy: string };
  tourDate: { id: string; startDate: string; endDate: string; departureTime: string | null };
  participants: { id: string; fullName: string; type: string }[];
  addons: { name: string; quantity: number; unitPrice: number; total: number }[];
  payments: { id: string; amount: number; method: PaymentMethod; status: string; receivedAt: string }[];
}
