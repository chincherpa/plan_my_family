import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { NAV_STORAGE_KEY } from "@/lib/navigation";
import { safeLocalStorage } from "@/lib/store/safeStorage";

/** Aus der Navigationsleiste ausgeblendete Seiten — pro Gerät im Browser gemerkt. */
interface NavState {
  hiddenHrefs: string[];
  setNavVisible: (href: string, visible: boolean) => void;
}

export const useNavStore = create<NavState>()(
  persist(
    (set) => ({
      hiddenHrefs: [],
      setNavVisible: (href, visible) =>
        set((state) => {
          const rest = state.hiddenHrefs.filter((h) => h !== href);
          return { hiddenHrefs: visible ? rest : [...rest, href] };
        }),
    }),
    {
      name: NAV_STORAGE_KEY,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: ({ hiddenHrefs }) => ({ hiddenHrefs }),
      // Erst nach dem Mounten laden, sonst weicht das erste Rendern vom Server ab
      skipHydration: true,
    }
  )
);
