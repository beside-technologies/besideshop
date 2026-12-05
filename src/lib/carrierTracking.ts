export interface CarrierTrackingLink {
  carrierLabel: string;
  url: string;
  isUniversalFallback: boolean;
}

export const POPULAR_CARRIERS: readonly string[] = [
  'DHL Express',
  'FedEx',
  'UPS',
  'MSC',
  'Hapag-Lloyd',
  'Ethiopian Cargo',
  'Emirates SkyCargo',
  'Qatar Airways Cargo',
  'Aramex',
  'GIG Logistics',
  'Consolidated Air Cargo',
  'Consolidated Sea Freight',
];

/**
 * Resolves an official live carrier tracking URL from a carrier name and tracking / AWB / B/L number.
 * Staff may also paste a direct https:// tracking URL from any ocean or air freight partner.
 */
export function buildCarrierTrackingLink(
  carrierName: string | null | undefined,
  trackingNumber: string | null | undefined
): CarrierTrackingLink | null {
  const rawTrack = (trackingNumber ?? '').trim();
  if (!rawTrack) return null;

  // If staff pasted a direct https:// tracking URL from a partner forwarder, validate strictly as https
  if (/^https:\/\//i.test(rawTrack)) {
    try {
      const parsed = new URL(rawTrack);
      if (parsed.protocol === 'https:') {
        return {
          carrierLabel: (carrierName ?? '').trim() || 'Carrier Portal',
          url: parsed.toString(),
          isUniversalFallback: false,
        };
      }
    } catch {
      return null;
    }
  }

  const carrier = (carrierName ?? '').trim();
  const normalized = carrier.toLowerCase();
  const encoded = encodeURIComponent(rawTrack);

  if (normalized.includes('dhl')) {
    return {
      carrierLabel: 'DHL',
      url: `https://www.dhl.com/ng-en/home/tracking.html?tracking-id=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('fedex')) {
    return {
      carrierLabel: 'FedEx',
      url: `https://www.fedex.com/fedextrack/?trknbr=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('ups')) {
    return {
      carrierLabel: 'UPS',
      url: `https://www.ups.com/track?tracknum=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized === 'msc' || normalized.includes('msc ')) {
    return {
      carrierLabel: 'MSC',
      url: `https://www.msc.com/en/track-a-shipment?trackingNumber=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('hapag')) {
    return {
      carrierLabel: 'Hapag-Lloyd',
      url: `https://www.hapag-lloyd.com/en/online-business/track/track-by-booking-solution.html?blno=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('ethiopian')) {
    return {
      carrierLabel: 'Ethiopian Cargo',
      url: 'https://cargo.ethiopianairlines.com/track-shipment',
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('emirates')) {
    return {
      carrierLabel: 'Emirates SkyCargo',
      url: 'https://www.skycargo.com/track-shipment/',
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('qatar')) {
    return {
      carrierLabel: 'Qatar Airways Cargo',
      url: 'https://www.qrcargo.com/s/track-your-shipment',
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('aramex')) {
    return {
      carrierLabel: 'Aramex',
      url: `https://www.aramex.com/ng/en/track/results?ShipmentNumber=${encoded}`,
      isUniversalFallback: false,
    };
  }
  if (normalized.includes('gig')) {
    return {
      carrierLabel: 'GIG Logistics',
      url: 'https://giglogistics.com/track-shipment',
      isUniversalFallback: false,
    };
  }

  if (normalized.includes('consolidated')) {
    return null;
  }

  return {
    carrierLabel: '17TRACK',
    url: `https://t.17track.net/en#nums=${encoded}`,
    isUniversalFallback: true,
  };
}
