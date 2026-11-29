import { useParams } from "react-router-dom";
import { DrillSession } from "../firewall/DrillSession";
import { Home } from "../firewall/Home";

/** `/firewall` is the firewall's home; `/firewall/:id` is one drill, live or replayed. */
export default function Firewall() {
  const { id } = useParams();
  return id ? <DrillSession key={id} id={id} /> : <Home />;
}
