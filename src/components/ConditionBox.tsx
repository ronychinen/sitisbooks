import { CONDITION_INFO } from "@/lib/constants";

/** Estado del libro con su explicación (para que el lector sepa qué va a recibir). */
export default function ConditionBox({ condition, action }: { condition: string; action?: React.ReactNode }) {
  return (
    <div className="cond-box">
      <div className="stack" style={{ gap: 2, minWidth: 0 }}>
        <span className="cb-k">Estado del libro</span>
        <b>{condition}</b>
        {CONDITION_INFO[condition] && <span className="cb-d">{CONDITION_INFO[condition]}</span>}
      </div>
      {action}
    </div>
  );
}
