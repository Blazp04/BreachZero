import { Eye } from "lucide-react";
import { Navigate } from "react-router-dom";
import { Card, Empty, Skeleton } from "../components/ui";
import { useDemoMode } from "../lib/mode";
import { ProtectionShell, useSubjects } from "../protection/Shell";

/**
 * `/protection` opens on something to look at: the first guarded contract when a deployment is
 * attached, else the newest monitoring session or drill. With nothing yet, it says how to start.
 */
export default function Protection() {
  const { list, loading } = useSubjects();
  const { demo } = useDemoMode();
  // Wait for all three lists: a guard that arrives late must still win over a drill that arrived first.
  if (!loading && list.length) return <Navigate to={list[0].to} replace />;
  return (
    <ProtectionShell>
      {loading ? <Skeleton className="h-40 rounded-2xl" /> : (
        <Card>
          {demo ? (
            <Empty title="No drills yet">
              Run a drill to see the monitor and the guard at work on a throwaway chain, or <span className="inline-flex items-center gap-1"><Eye size={13} /> watch</span> a contract on the sandbox chain.
            </Empty>
          ) : (
            <Empty title="Nothing is watched or guarded yet">
              Use <span className="inline-flex items-center gap-1"><Eye size={13} /> Watch a contract</span> for any deployed contract over RPC. Guarded contracts appear here once a firewall deployment on a live chain is attached.
            </Empty>
          )}
        </Card>
      )}
    </ProtectionShell>
  );
}
