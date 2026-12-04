"use client";
import { useEffect, useState } from "react";
import { action } from "./api";

type Person = { id: string; fullName: string; designation: string };
export function useCareDirectory() {
  const [people, setPeople] = useState<Person[]>([]);
  const [directoryReady, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => action("directory").then(result => { if (active) { setPeople(result.people); setReady(true); } }).catch(() => { if (active) setReady(true); });
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return { people, directoryReady };
}
