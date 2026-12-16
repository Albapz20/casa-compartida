import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { auth, db } from "./firebase";
import Auth from "./Auth";
import Setup from "./Setup";
import Dashboard from "./Dashboard";
import { deletion } from "./deleteAccount";

export default function App() {
  const [user, setUser] = useState(undefined);
  const [spaces, setSpaces] = useState(undefined); // todas las unidades donde eres miembro
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState(() => localStorage.getItem("activeSpace"));
  const [showSetup, setShowSetup] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [, tick] = useState(0);
  const creating = useRef(false);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);

  // Se refresca cuando empieza o acaba el borrado de cuenta
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    window.addEventListener("deletion", f);
    return () => window.removeEventListener("deletion", f);
  }, []);

  // Escucha en tiempo real todas las unidades de las que eres miembro
  useEffect(() => {
    if (!user) {
      setSpaces(undefined);
      return;
    }
    const q = query(collection(db, "families"), where("members", "array-contains", user.uid));
    return onSnapshot(
      q,
      (snap) => setSpaces(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => {
        console.error(err);
        setError("No se pudieron cargar tus unidades. ¿Has publicado las nuevas reglas de Firestore?");
      }
    );
  }, [user]);

  // Crea tu espacio personal la primera vez (id fijo, así nunca se duplica)
  useEffect(() => {
    if (!user || !spaces || creating.current || deletion.active) return;
    if (spaces.some((s) => s.personal)) return;
    creating.current = true;
    setDoc(doc(db, "families", `p_${user.uid}`), {
      name: "Mi espacio personal",
      personal: true,
      ownerId: user.uid,
      members: [user.uid],
      memberNames: { [user.uid]: "Yo" },
      createdAt: serverTimestamp(),
    })
      .catch(console.error)
      .finally(() => {
        creating.current = false;
      });
  }, [user, spaces]);

  const choose = (id) => {
    setActiveId(id);
    localStorage.setItem("activeSpace", id);
  };

  if (user === undefined) return <p className="center">Cargando…</p>;
  if (!user) return <Auth />;
  if (deletion.active) return <p className="center">Eliminando tu cuenta y tus datos…</p>;
  if (error) return <div className="card narrow"><p className="error">{error}</p></div>;
  if (!spaces || !spaces.some((s) => s.personal)) return <p className="center">Cargando…</p>;

  const shared = spaces.filter((s) => !s.personal);
  const personal = spaces.find((s) => s.personal);

  // Enlace de invitación a una unidad en la que aún no estás
  const joinParam = new URLSearchParams(window.location.search).get("join");
  const pendingJoin = joinParam && !spaces.some((s) => s.inviteCode === joinParam);

  if (pendingJoin || showSetup || (!shared.length && !skipped)) {
    return (
      <Setup
        user={user}
        spaces={spaces}
        onDone={(id) => {
          choose(id);
          setSkipped(true);
          setShowSetup(false);
        }}
        onBack={() => {
          setSkipped(true);
          setShowSetup(false);
        }}
      />
    );
  }

  const active = spaces.find((s) => s.id === activeId) || shared[0] || personal;

  return (
    <Dashboard
      key={active.id} // al cambiar de unidad se reinicia todo, sin mezclar datos
      user={user}
      family={active}
      spaces={spaces}
      onSwitch={choose}
      onAdd={() => setShowSetup(true)}
    />
  );
}