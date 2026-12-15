import { useEffect, useState } from "react";
import { AppLogo } from "@/components/icons/BrandIcons";
import { playSplashChime } from "@/lib/sounds";

interface Props {
  soundsEnabled: boolean;
  reducedMotion: boolean;
  onDone: () => void;
}

/**
 * Crisp ~850ms startup splash overlay with smooth Ember logo spring-in,
 * animated Ember->Mint sweep bar, and optional startup chime.
 */
export function LaunchSplash({ soundsEnabled, reducedMotion, onDone }: Props) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      onDone();
      return;
    }

    playSplashChime(soundsEnabled);

    const fadeTimer = setTimeout(() => setFading(true), 680);
    const doneTimer = setTimeout(() => onDone(), 960);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone, reducedMotion, soundsEnabled]);

  if (reducedMotion) return null;

  return (
    <div
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#08090C] select-none transition-all duration-300 ease-out ${
        fading ? "opacity-0 scale-[1.03] pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
      {/* Subtle centered ambient ember bloom */}
      <div
        className="pointer-events-none absolute w-[380px] h-[380px] rounded-full opacity-25"
        style={{
          background: "radial-gradient(circle, rgba(255,90,54,0.42) 0%, transparent 70%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-4 kova-splash-logo">
        <AppLogo size={68} className="drop-shadow-[0_14px_34px_rgba(255,90,54,0.32)]" />
        <div className="flex flex-col items-center gap-1">
          <span className="text-2xl font-extrabold tracking-[0.22em] text-[#F4F5F7] pl-1">
            KOVA
          </span>
          <span className="text-[11px] uppercase tracking-[0.18em] text-[#8E96A4]">
            Game Command Center
          </span>
        </div>

        {/* Short animated Ember -> Mint boot bar */}
        <div className="w-36 h-1 rounded-full bg-white/[0.08] overflow-hidden mt-1">
          <div
            className="h-full rounded-full kova-splash-bar"
            style={{
              backgroundImage: "linear-gradient(90deg, #FF8547 0%, #FF5A36 55%, #2DD4BF 100%)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
