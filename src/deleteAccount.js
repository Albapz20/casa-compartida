import { EmailAuthProvider, deleteUser, reauthenticateWithCredential } from "firebase/auth";
import {
  arrayRemove, collection, deleteDoc, deleteField, doc, getDocs, query, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";

// App.jsx lo mira para no recrear el espacio personal mientras se borra todo
export const deletion = { active: false };
const setActive = (v) => {
  deletion.active = v;
  window.dispatchEvent(new Event("deletion"));
};

const SUBS = [
  "tasks", "shopping", "shoppingHistory", "expenses", "tickets", "fixed", "events", "eventComments",
  "trips", "tripItems", "notes", "projects", "notifications", "income", "goals", "wishes",
];

async function wipeDocs(docs) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = writeBatch(db);
    docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// Borra una unidad entera (solo si eres el único miembro)
async function wipeFamily(f) {
  for (const name of SUBS) {
    const snap = await getDocs(collection(db, "families", f.id, name));
    await wipeDocs(snap.docs);
  }
  if (f.inviteCode) {
    try {
      await deleteDoc(doc(db, "invites", f.inviteCode));
    } catch {
      // el código ya no existía
    }
  }
  await deleteDoc(doc(db, "families", f.id));
}

export async function deleteAccount(user, spaces, password) {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  setActive(true);
  try {
    // Primero las compartidas y al final el espacio personal
    const ordered = [...spaces].sort((a, b) => Number(!!a.personal) - Number(!!b.personal));

    for (const s of ordered) {
      if (s.personal || s.members.length === 1) {
        await wipeFamily(s);
        continue;
      }

      // Unidad con más gente: te salgas y se queda para los demás
      const mine = await getDocs(query(collection(db, "families", s.id, "tasks"), where("assignedTo", "==", user.uid)));
      for (let i = 0; i < mine.docs.length; i += 400) {
        const batch = writeBatch(db);
        mine.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { assignedTo: "" }));
        await batch.commit();
      }
      const notes = await getDocs(query(collection(db, "families", s.id, "notifications"), where("to", "==", user.uid)));
      await wipeDocs(notes.docs);

      const owner = s.ownerId && s.members.includes(s.ownerId) ? s.ownerId : s.members[0];
      const upd = { members: arrayRemove(user.uid), [`memberNames.${user.uid}`]: deleteField() };
      if (owner === user.uid) upd.ownerId = s.members.find((u) => u !== user.uid);
      await updateDoc(doc(db, "families", s.id), upd);
    }

    try {
      await deleteDoc(doc(db, "users", user.uid));
    } catch {
      // puede no existir
    }
    await deleteUser(user);
    try {
      localStorage.removeItem("activeSpace");
    } catch {
      // sin almacenamiento
    }
  } catch (err) {
    setActive(false);
    throw err;
  }
  setActive(false);
}