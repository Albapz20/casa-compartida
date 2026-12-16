import { useEffect, useRef, useState } from "react";
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { showLocal } from "./notify";

const ms = (n) => n.createdAt?.toMillis?.() ?? Date.now();

export function useNotifications(spaces, userId) {
  const [bySpace, setBySpace] = useState({});
  const shared = spaces.filter((s) => !s.personal);
  const key = shared.map((s) => s.id).join(",");
  const names = useRef({});
  names.current = Object.fromEntries(spaces.map((s) => [s.id, s.personal ? "Espacio personal" : s.name]));

  useEffect(() => {
    if (!key) {
      setBySpace({});
      return;
    }
    const unsubs = key.split(",").map((id) => {
      let first = true;
      return onSnapshot(
        query(collection(db, "families", id, "notifications"), where("to", "==", userId)),
        (snap) => {
          setBySpace((p) => ({ ...p, [id]: snap.docs.map((d) => ({ id: d.id, spaceId: id, ...d.data() })) }));
          if (!first) {
            snap.docChanges().forEach((c) => {
              if (c.type === "added" && !c.doc.metadata.hasPendingWrites) {
                showLocal(names.current[id] || "Casa Compartida", c.doc.data().text);
              }
            });
          }
          first = false;
        },
        () => {}
      );
    });
    return () => unsubs.forEach((u) => u());
  }, [key, userId]);

  const items = Object.values(bySpace)
    .flat()
    .map((n) => ({ ...n, spaceName: names.current[n.spaceId] }))
    .sort((a, b) => ms(b) - ms(a))
    .slice(0, 40);

  const unread = items.filter((n) => !n.read).length;
  const ref = (n) => doc(db, "families", n.spaceId, "notifications", n.id);

  const markRead = (n) => (n.read ? null : updateDoc(ref(n), { read: true }));

  const markAll = async () => {
    const batch = writeBatch(db);
    items.filter((n) => !n.read).forEach((n) => batch.update(ref(n), { read: true }));
    await batch.commit();
  };

  const clearAll = async () => {
    const batch = writeBatch(db);
    items.forEach((n) => batch.delete(ref(n)));
    await batch.commit();
  };

  return { items, unread, markRead, markAll, clearAll };
}