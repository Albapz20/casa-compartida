import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";

// Escucha en tiempo real una subcolección de la familia
export function useCollection(familyId, name) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!familyId) return;
    return onSnapshot(collection(db, "families", familyId, name), (snap) =>
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
  }, [familyId, name]);
  return items;
}