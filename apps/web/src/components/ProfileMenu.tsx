import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

export function ProfileMenu({name}: {name:string}) {
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!open) return;
    const outside = (event:Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event:KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  },[open]);
  return <div className="profile" ref={root}>
    <button ref={trigger} type="button" className="icon-button" aria-label="Profile" title="Profile"
      aria-expanded={open} aria-controls={open ? "profile-panel" : undefined} onClick={()=>setOpen(!open)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9.5" r="3.1"/><path d="M5.6 19a6.8 5.5 0 0 1 12.8 0"/>
      </svg>
    </button>
    {open && <div className="profile-panel" id="profile-panel">
      <strong>{name}</strong>
      {import.meta.env.MODE === "demo" ? <span className="muted small">Local demo</span> :
        <button type="button" onClick={()=>{setOpen(false); navigate("/logout");}}>Log out</button>}
    </div>}
  </div>;
}
