import { useEffect, useRef } from "react";
import { doc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { useCollection } from "./hooks";
import { iso, currentMonth, shiftMonth, dateInMonth } from "./dates";

export function useFixedRunner(familyId) {
  const fixed = useCollection(familyId, "fixed");
  const done = useRef(new Set());

  useEffect(() => {
    const now = currentMonth();
    const today = iso();

    fixed
      .filter((f) => f.active !== false)
      .forEach(async (f) => {
        const months = [];
        let m = shiftMonth(f.lastGenerated || shiftMonth(now, -1), 1);
        while (m <= now && months.length < 24) {
          if (dateInMonth(m, f.day) > today) break;
          months.push(m);
          m = shiftMonth(m, 1);
        }
        if (!months.length) return;

        const last = months[months.length - 1];
        const key = `${f.id}:${last}`;
        if (done.current.has(key)) return;
        done.current.add(key);

        const batch = writeBatch(db);
        months.forEach((mm) => {
          batch.set(doc(db, "families", familyId, "expenses", `fx_${f.id}_${mm}`), {
            concept: f.concept,
            amount: f.amount,
            category: f.category,
            date: dateInMonth(mm, f.day),
            paidBy: f.paidBy,
            fixedId: f.id,
            hasTicket: false,
          });
        });
        batch.update(doc(db, "families", familyId, "fixed", f.id), { lastGenerated: last });

        try {
          await batch.commit();
        } catch {
          done.current.delete(key);
        }
      });
  }, [fixed, familyId]);
}