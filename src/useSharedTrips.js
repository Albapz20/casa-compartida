import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";

// Viajes (de tus unidades compartidas) en los que participas, como eventos de solo lectura
export function useSharedTrips(spaces, userId, enabled) {
  const [bySpace, setBySpace] = useState({});
  const shared = spaces.filter((s) => !s.personal);
  const key = enabled ? shared.map((s) => s.id).join(",") : "";

  useEffect(() => {
    if (!key) {
      setBySpace({});
      return;
    }
    const unsubs = key.split(",").map((id) =>
      onSnapshot(
        collection(db, "families", id, "trips"),
        (snap) => setBySpace((p) => ({ ...p, [id]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) })),
        () => {}
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [key]);

  if (!enabled) return [];
  const out = [];
  shared.forEach((s) => {
    (bySpace[s.id] || []).forEach((t) => {
      if (!t.people?.includes(userId)) return;
      out.push({
        id: `trip_${s.id}_${t.id}`,
        title: `✈️ ${t.name}`,
        date: t.start,
        endDate: t.end > t.start ? t.end : "",
        time: "",
        type: "Viaje",
        yearly: false,
        note: `Viaje de «${s.name}»`,
        readOnly: true,
      });
    });
  });
  return out;
}