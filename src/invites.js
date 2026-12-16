import { doc, writeBatch } from "firebase/firestore";
import { auth, db } from "./firebase";

// 32 caracteres sin I ni O para evitar confusiones
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode(len = 10) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export const inviteLink = (code) => `${window.location.origin}/?join=${code}`;

// Crea un código nuevo y anula el anterior
export async function renewInvite(family) {
  const code = newCode();
  const batch = writeBatch(db);
  batch.set(doc(db, "invites", code), { familyId: family.id, createdBy: auth.currentUser.uid });
  batch.update(doc(db, "families", family.id), { inviteCode: code });
  if (family.inviteCode) batch.delete(doc(db, "invites", family.inviteCode));
  await batch.commit();
  return code;
}

// Devuelve el código actual, o lo crea si la unidad aún no tiene
export async function ensureInvite(family) {
  return family.inviteCode || renewInvite(family);
}