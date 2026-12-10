import React, { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

/** Displays live browser connectivity for resilient field terminal awareness. */
export const NetworkBadge: React.FC = () => {
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return (
    <span
      title={online ? 'Field uplink online' : 'Offline field cache active'}
      className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-mono ${
        online
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
      }`}
    >
      {online ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
      {online ? 'UPLINK' : 'OFFLINE CACHE'}
    </span>
  );
};
