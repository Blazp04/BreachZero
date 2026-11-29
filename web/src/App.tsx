import { useCallback, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Splash } from "./components/Splash";
import { WalletRoot } from "./lib/wallet";
import Audits from "./pages/Audits";
import Campaign from "./pages/Campaign";
import Controller from "./pages/Controller";
import Firewall from "./pages/Firewall";
import Fund from "./pages/Fund";
import FundRequest from "./pages/FundRequest";
import Launch from "./pages/Launch";
import Monitor from "./pages/Monitor";
import NewAudit from "./pages/NewAudit";
import Overview from "./pages/Overview";
import NotFound from "./pages/NotFound";
import Registry from "./pages/Registry";
import Run from "./pages/Run";
import Settings from "./pages/Settings";

export default function App() {
  // index.html marks the document with bz-boot when the start-up splash should play.
  const [intro, setIntro] = useState(() => document.documentElement.classList.contains("bz-boot"));
  const done = useCallback(() => {
    setIntro(false);
    try {
      sessionStorage.setItem("bz-intro-seen", "1");
    } catch {
      /* private mode: the splash simply plays again next time */
    }
  }, []);
  return (
    <>
      {intro && <Splash onDone={done} />}
      {/* Marketplace configuration, wallet and sign-in. It never blocks the pages below: without a chain they simply have no wallet. */}
      <WalletRoot>
        <Routes>
          {/* Public pages: no dashboard rail */}
          <Route path="/launch" element={<Launch />} />
          <Route path="/c/:id" element={<Campaign />} />
          <Route
            path="*"
            element={
              <Shell>
                <Routes>
                  <Route path="/" element={<Overview />} />
                  <Route path="/audits" element={<Audits />} />
                  <Route path="/audits/new" element={<NewAudit />} />
                  <Route path="/audits/:id" element={<Run />} />
                  <Route path="/monitoring" element={<Monitor />} />
                  <Route path="/monitoring/:id" element={<Monitor />} />
                  <Route path="/firewall" element={<Firewall />} />
                  <Route path="/firewall/:id" element={<Firewall />} />
                  <Route path="/fund" element={<Fund />} />
                  {/* requests are opened through /launch */}
                  <Route path="/fund/new" element={<Navigate to="/launch" replace />} />
                  <Route path="/fund/:id" element={<FundRequest />} />
                  <Route path="/fund/:id/controller" element={<Controller />} />
                  <Route path="/registry/:target" element={<Registry />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Shell>
            }
          />
        </Routes>
      </WalletRoot>
    </>
  );
}
