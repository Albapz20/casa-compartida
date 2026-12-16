import { collection, doc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";

// ticket: undefined = no tocar · null = quitar · string = foto nueva (data URL)
export async function saveExpense(familyId, data, ticket, id) {
  const col = collection(db, "families", familyId, "expenses");
  const ref = id ? doc(col, id) : doc(col);
  const tRef = doc(db, "families", familyId, "tickets", ref.id);
  const payload = { ...data };
  const batch = writeBatch(db);

  if (typeof ticket === "string") {
    payload.hasTicket = true;
    batch.set(tRef, { data: ticket });
  } else if (ticket === null) {
    payload.hasTicket = false;
    if (id) batch.delete(tRef);
  } else if (!id) {
    payload.hasTicket = false;
  }

  if (id) batch.update(ref, payload);
  else batch.set(ref, payload);
  await batch.commit();
}

export async function deleteExpense(familyId, id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "families", familyId, "expenses", id));
  batch.delete(doc(db, "families", familyId, "tickets", id));
  await batch.commit();
}