import { useState } from "react";
import { signOut } from "firebase/auth";
import { auth } from "./firebase";
import TasksTab from "./TasksTab";
import Shopping from "./Shopping";
import Expenses from "./Expenses";
import Calendar from "./Calendar";
import Trips from "./Trips";
import Notes from "./Notes";
import Goals from "./Goals";
import Balance from "./Balance";
import Wishes from "./Wishes";
import Settings from "./Settings";
import NotificationBell from "./Notifications";
import FamilyIcon, { spaceLabel } from "./FamilyIcon";
import { ensureInvite, inviteLink } from "./invites";
import { useFixedRunner } from "./useFixedRunner";
import { useSharedTrips } from "./useSharedTrips";
import { useNotifications } from "./useNotifications";

const SHARED_TABS = [
  ["tasks", "✅", "Tareas"],
  ["shopping", "🛒", "Compra"],
  ["expenses", "💶", "Gastos"],
  ["calendar", "📅", "Calendario"],
  ["trips", "✈️", "Viajes"],
  ["goals", "🎯", "Ahorro"],
];

const PERSONAL_TABS = [
  ["expenses", "💶", "Gastos"],
  ["balance", "📈", "Balance"],
  ["goals", "🎯", "Ahorro"],
  ["wishes", "🎁", "Deseos"],
  ["calendar", "📅", "Calendario"],
  ["notes", "📝", "Notas"],
];

export default function Dashboard({ user, family, spaces, onSwitch, onAdd }) {
  const personal = !!family.personal;
  const home = personal ? "expenses" : "tasks";
  const [tab, setTab] = useState(home);
  const [copied, setCopied] = useState(false);

  useFixedRunner(family.id);
  const sharedTrips = useSharedTrips(spaces, user.uid, personal);
  const notif = useNotifications(spaces, user.uid);

  const copy = async () => {
    try {
      const code = await ensureInvite(family);
      await navigator.clipboard.writeText(inviteLink(code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("No se pudo crear el enlace. ¿Has publicado las nuevas reglas de Firestore?");
    }
  };

  const openNotif = (n) => {
    notif.markRead(n);
    if (n.spaceId !== family.id) onSwitch(n.spaceId);
  };

  const members = family.members.map((uid) => ({
    uid,
    name: family.memberNames?.[uid] || "Miembro",
  }));

  const ownerId =
    family.ownerId && family.members.includes(family.ownerId) ? family.ownerId : family.members[0];

  const tabs = personal ? PERSONAL_TABS : SHARED_TABS;

  // Espacio personal primero, después las familias por nombre
  const ordered = [...spaces].sort(
    (a, b) => Number(!!b.personal) - Number(!!a.personal) || a.name.localeCompare(b.name)
  );

  const change = (e) => {
    if (e.target.value === "__new") onAdd();
    else onSwitch(e.target.value);
  };

  return (
    <div className="app">
      <header>
        <div className="fam-title">
          <FamilyIcon space={family} size={46} />
          <div>
            <h1>{personal ? "Mi espacio personal" : family.name}</h1>
            <small>
              {personal ? "Solo tú puedes ver esto" : `👥 ${members.map((m) => m.name).join(", ")}`}
            </small>
          </div>
        </div>
        <div className="header-actions">
          <select className="switcher" value={family.id} onChange={change} title="Cambiar de unidad">
            {ordered.map((s) => (
              <option key={s.id} value={s.id}>{spaceLabel(s)}</option>
            ))}
            <option value="__new">➕ Crear o unirme a otra…</option>
          </select>
          {!personal && <button onClick={copy}>{copied ? "✅ ¡Copiado!" : "🔗 Invitar"}</button>}
          <NotificationBell
            items={notif.items}
            unread={notif.unread}
            onOpen={openNotif}
            markAll={notif.markAll}
            clearAll={notif.clearAll}
          />
          <button
            className={"gear" + (tab === "house" ? " on" : "")}
            onClick={() => setTab(tab === "house" ? home : "house")}
            title="Ajustes"
          >
            ⚙️
          </button>
          <button className="link" onClick={() => signOut(auth)}>Salir</button>
        </div>
      </header>

      <nav>
        {tabs.map(([key, icon, label]) => (
          <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
            <span className="ni">{icon}</span>
            <span className="nl">{label}</span>
          </button>
        ))}
      </nav>

      <main>
        {tab === "tasks" && <TasksTab familyId={family.id} members={members} user={user} />}
        {tab === "shopping" && <Shopping familyId={family.id} members={members} user={user} />}
        {tab === "expenses" && (
          <Expenses familyId={family.id} members={members} user={user} spaces={spaces} />
        )}
        {tab === "calendar" && (
          <Calendar familyId={family.id} members={members} user={user} extraEvents={sharedTrips} />
        )}
        {tab === "trips" && <Trips familyId={family.id} members={members} user={user} />}
        {tab === "goals" && <Goals familyId={family.id} members={members} user={user} />}
        {tab === "balance" && <Balance familyId={family.id} />}
        {tab === "wishes" && <Wishes familyId={family.id} user={user} />}
        {tab === "notes" && <Notes familyId={family.id} />}
        {tab === "house" && (
          <Settings family={family} members={members} user={user} ownerId={ownerId} spaces={spaces} />
        )}
      </main>
    </div>
  );
}