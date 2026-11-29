import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, Empty, ErrorNote, PageHeader, Skeleton } from "../components/ui";
import { useApi } from "../lib/api";
import type { RequestListItem } from "../lib/market";
import { useMarket } from "../lib/wallet";
import { ChainGate } from "../market/parts";
import { RequestsTable } from "../market/RequestsTable";

export default function Fund() {
  const market = useMarket();
  return (
    <div>
      <PageHeader
        eyebrow="Marketplace"
        title="Fund"
        sub="Audits paid for by the community, held in an escrow until the report is out."
        actions={
          market.chain && (
            <Link to="/fund/new">
              <Button variant="primary" icon={<Plus size={15} strokeWidth={2.5} />}>New request</Button>
            </Link>
          )
        }
      />
      <ChainGate>
        <RequestList fallbackNow={market.chain?.block_time ?? null} />
      </ChainGate>
    </div>
  );
}

function RequestList({ fallbackNow }: { fallbackNow: number | null }) {
  const list = useApi<RequestListItem[]>("/api/market/requests", 5000);
  if (list.error && !list.data) return <ErrorNote>Requests could not be loaded: {list.error}</ErrorNote>;
  if (!list.data) {
    return (
      <div className="space-y-1.5 pt-8.5">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[64px] rounded-[14px]" />)}
      </div>
    );
  }
  if (list.data.length === 0) {
    return (
      <Card>
        <Empty title="No funding requests yet" action={<Link to="/fund/new"><Button variant="primary">Open the first request</Button></Link>}>
          A request names a contract, a funding goal and what each finding earns, and is opened on the escrow.
        </Empty>
      </Card>
    );
  }
  return <RequestsTable items={list.data} fallbackNow={fallbackNow} />;
}
