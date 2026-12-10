// Own-fleet coordinates live in React memory ONLY. They are never written to
// localStorage, sessionStorage, URLs, or logs, and are cleared when the match
// ends or the player leaves the battle screen. The onchain fleet is only
// encrypted handles; this in-memory copy exists solely so the player can see
// their own ships on their own board.
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

interface FleetStore {
  getFleet: (matchId: string) => number[] | null;
  setFleet: (matchId: string, coords: number[]) => void;
  clearFleet: (matchId: string) => void;
}

const FleetContext = createContext<FleetStore>({
  getFleet: () => null,
  setFleet: () => {},
  clearFleet: () => {},
});

export function FleetProvider({ children }: { children: ReactNode }) {
  const [fleets, setFleets] = useState<Record<string, number[]>>({});
  const setFleet = useCallback((matchId: string, coords: number[]) => {
    setFleets((prev) => ({ ...prev, [matchId]: [...coords] }));
  }, []);
  const clearFleet = useCallback((matchId: string) => {
    setFleets((prev) => {
      const next = { ...prev };
      delete next[matchId];
      return next;
    });
  }, []);
  const getFleet = useCallback((matchId: string) => fleets[matchId] ?? null, [fleets]);
  return (
    <FleetContext.Provider value={{ getFleet, setFleet, clearFleet }}>
      {children}
    </FleetContext.Provider>
  );
}

export function useFleetStore(): FleetStore {
  return useContext(FleetContext);
}
