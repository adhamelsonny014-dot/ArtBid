import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { SocketProvider } from "./context/SocketContext";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SocketProvider>
        <App />
        <Toaster
          position="bottom-right"
          toastOptions={{ style: { background: "#17171a", color: "#f3efe6", border: "1px solid #2a2a2e" } }}
        />
      </SocketProvider>
    </BrowserRouter>
  </StrictMode>,
);
