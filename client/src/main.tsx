import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";

function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center p-8 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
        Twiggy Genie
      </h1>
      <p className="mt-3 text-sm text-stone-600">
        Phase 1 foundation is active. Full Genie web interface, streaming tool traces, live cart, and Order Assurance receipt will be built in Phase 7.
      </p>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
