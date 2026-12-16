import { useState } from "react";
import { askPermission, canNotify } from "./notify";

const when = (n) =>
  n.createdAt?.toDate
    ? n.createdAt.toDate().toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "ahora";

export default function NotificationBell({ items, unread, onOpen, markAll, clearAll }) {
  const [open, setOpen] = useState(false);
  const askable = canNotify() && Notification.permission === "default";

  return (
    <>
      <button className="bell" onClick={() => setOpen(true)} title="Notificaciones">
        🔔{unread > 0 && <span className="bell-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="modal" onClick={() => setOpen(false)}>
          <div className="modal-box notif-box" onClick={(e) => e.stopPropagation()}>
            <div className="row between">
              <h3 style={{ margin: 0 }}>Notificaciones</h3>
              <button onClick={() => setOpen(false)}>Cerrar</button>
            </div>

            {askable && (
              <p className="info">
                Para recibir avisos del navegador,{" "}
                <button className="link" style={{ padding: 0 }} onClick={() => askPermission().then(() => setOpen(false))}>
                  actívalos aquí
                </button>.
              </p>
            )}

            {items.map((n) => (
              <div
                key={n.id}
                className={"notif" + (n.read ? "" : " unread")}
                onClick={() => {
                  onOpen(n);
                  setOpen(false);
                }}
              >
                <div className="grow">
                  <div>{n.text}</div>
                  <small className="muted">{n.spaceName} · {when(n)}</small>
                </div>
              </div>
            ))}
            {!items.length && <p className="muted">No tienes notificaciones.</p>}

            {items.length > 0 && (
              <div className="row" style={{ marginTop: "0.8rem", marginBottom: 0 }}>
                {unread > 0 && <button onClick={markAll}>Marcar todas como leídas</button>}
                <button onClick={clearAll}>Borrar todas</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}