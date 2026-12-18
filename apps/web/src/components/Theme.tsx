import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";

const Theme = createContext({dark:false, toggle:() => {}});
export const useTheme = () => useContext(Theme);

export function ThemeProvider({children}: {children:ReactNode}) {
  const [dark,setDark] = useState(() => {
    const saved = localStorage.getItem("formforge-theme");
    return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  const toggle = () => {
    localStorage.setItem("formforge-theme", dark ? "light" : "dark");
    setDark(!dark);
  };
  return <Theme.Provider value={{dark,toggle}}>{children}</Theme.Provider>;
}

export function ThemeToggle() {
  const {dark,toggle} = useTheme();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return <button type="button" className="icon-button" title={label} aria-label={label} onClick={toggle}>
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></> :
        <path d="M20.8 14.1A9 9 0 0 1 9.9 3.2a9 9 0 1 0 10.9 10.9Z" />}
    </svg>
  </button>;
}
