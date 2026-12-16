import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { auth, db } from "./firebase";

// Avisa a otros miembros. "text" empieza por un verbo: "te ha asignado la tarea «X»"
export async function notifyUsers(familyId, uids, text, type = "info") {
  try {
    const me = auth.currentUser;
    const targets = [...new Set(uids)].filter((u) => u && u !== me.uid);
    if (!targets.length) return;
    const name = me.displayName || me.email.split("@")[0];
    const batch = writeBatch(db);
    targets.forEach((to) =>
      batch.set(doc(collection(db, "families", familyId, "notifications")), {
        to,
        by: me.uid,
        text: `${name} ${text}`,
        type,
        read: false,
        createdAt: serverTimestamp(),
      })
    );
    await batch.commit();
  } catch (err) {
    console.error("No se pudo avisar", err);
  }
}

export const canNotify = () => typeof window !== "undefined" && "Notification" in window;

export async function askPermission() {
  if (!canNotify()) return "unsupported";
  return Notification.requestPermission();
}

// Aviso del navegador (solo si hay permiso)
export async function showLocal(title, body) {
  if (!canNotify() || Notification.permission !== "granted") return;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker?.ready,
      new Promise((r) => setTimeout(() => r(null), 1500)),
    ]);
    if (reg?.showNotification) {
      await reg.showNotification(title, { body });
      return;
    }
  } catch {
    // se prueba con el método clásico
  }
  try {
    new Notification(title, { body });
  } catch {
    // sin soporte
  }
}