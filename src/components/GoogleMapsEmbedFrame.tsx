import React from 'react';
import { ExternalLink, MapPinned } from 'lucide-react';
import type { GeoAnchor } from '@shared/types';

interface GoogleMapsEmbedFrameProps {
  anchor: GeoAnchor;
  regionLabel: string;
}

/**
 * Renders an interactive Google Maps view anchored to the active disaster theater,
 * using Google Maps Embed API v1 when VITE_GOOGLE_MAPS_API_KEY is configured.
 */
export const GoogleMapsEmbedFrame: React.FC<GoogleMapsEmbedFrameProps> = ({
  anchor,
  regionLabel,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
  const embedSrc = apiKey
    ? `https://www.google.com/maps/embed/v1/view?key=${encodeURIComponent(
        apiKey
      )}&center=${anchor.lat},${anchor.lng}&zoom=${anchor.zoom}&maptype=satellite`
    : `https://maps.google.com/maps?q=${anchor.lat},${anchor.lng}&z=${anchor.zoom}&t=k&output=embed`;

  const externalUrl = `https://www.google.com/maps/@?api=1&map_action=map&center=${anchor.lat},${anchor.lng}&zoom=${anchor.zoom}&basemap=satellite`;

  return (
    <div className="relative flex-1 min-h-[320px] w-full bg-slate-950">
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-700 text-[10px] text-slate-200 shadow-lg">
        <MapPinned className="w-3.5 h-3.5 text-cyan-400" />
        <span className="font-mono">{apiKey ? 'Google Maps API Embed' : 'Google Maps View'}</span>
        <a
          href={externalUrl}
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 underline inline-flex items-center gap-1"
        >
          Open Full
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
      <iframe
        title={`Google Maps disaster theater view for ${regionLabel}`}
        src={embedSrc}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="w-full h-full min-h-[320px] border-0"
      />
    </div>
  );
};
