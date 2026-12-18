import React from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, createBrowserRouter, RouterProvider } from "react-router-dom";
import { ThemeProvider } from "./components/Theme";
import App from "./App";
import "./styles.css";

const makeRouter = import.meta.env.MODE === "demo" ? createHashRouter : createBrowserRouter;
const router = makeRouter([{ path: "*", element: <App /> }]);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider><RouterProvider router={router} /></ThemeProvider>
  </React.StrictMode>,
);
