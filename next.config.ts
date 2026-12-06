import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Besuchte Seiten 30 s im Client-Router-Cache halten: Hin- und Herwechseln
    // (z. B. Dashboard ↔ Kalender) braucht dann keinen Server-Roundtrip. Die
    // Seiten holen ihre Daten ohnehin clientseitig aus dem gemeinsamen Store.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
