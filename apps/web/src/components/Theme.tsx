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
  return <button type="button" className="theme-toggle" onClick={toggle}>
    <span aria-hidden="true">{dark ? "\u2600" : "\u263e"}</span> {dark ? "Light mode" : "Dark mode"}
  </button>;
}
