import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { CLIENT_EXPERIENCE_KEY, DEFAULT_CLIENT_EXPERIENCE, normalizeClientExperience, type ClientExperience } from "@/core/clientExperience";
import { prefs } from "@/platform/storage";

type ClientExperienceContext = {
  experience: ClientExperience;
  ready: boolean;
  setExperience(value: ClientExperience): void;
};

const Ctx = createContext<ClientExperienceContext>({
  experience: DEFAULT_CLIENT_EXPERIENCE,
  ready: false,
  setExperience: () => {},
});

export function ClientExperienceProvider({ children }: { children: ReactNode }) {
  const [experience, setExperienceState] = useState<ClientExperience>(DEFAULT_CLIENT_EXPERIENCE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    prefs.get<unknown>(CLIENT_EXPERIENCE_KEY, DEFAULT_CLIENT_EXPERIENCE).then((value) => {
      if (!alive) return;
      setExperienceState(normalizeClientExperience(value));
      setReady(true);
    });
    return () => { alive = false; };
  }, []);

  const setExperience = useCallback((value: ClientExperience) => {
    setExperienceState(value);
    void prefs.set(CLIENT_EXPERIENCE_KEY, value);
  }, []);
  const value = useMemo(() => ({ experience, ready, setExperience }), [experience, ready, setExperience]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useClientExperience = () => useContext(Ctx);
