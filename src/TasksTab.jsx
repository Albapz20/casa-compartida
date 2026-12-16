import { useState } from "react";
import Tasks from "./Tasks";
import Projects from "./Projects";

export default function TasksTab(props) {
  const [view, setView] = useState("tasks");
  return (
    <>
      <div className="subtabs">
        <button className={view === "tasks" ? "on" : ""} onClick={() => setView("tasks")}>Tareas</button>
        <button className={view === "projects" ? "on" : ""} onClick={() => setView("projects")}>Proyectos</button>
      </div>
      {view === "tasks" ? <Tasks {...props} /> : <Projects {...props} />}
    </>
  );
}