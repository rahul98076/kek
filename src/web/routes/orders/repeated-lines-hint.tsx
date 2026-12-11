import { InfoIcon } from "lucide-react";

import { findRepeatedOrderLines } from "../../../shared/order-logic";
import type { RepeatedOrderLineInput } from "../../../shared/order-logic";

interface RepeatedLinesHintProps {
  lines: readonly RepeatedOrderLineInput[];
}

export const RepeatedLinesHint = ({ lines }: RepeatedLinesHintProps) => {
  const repeated = findRepeatedOrderLines(lines);

  if (repeated.length === 0) {
    return null;
  }

  const summary = repeated
    .map((group) => `${group.label} (${group.count} lines)`)
    .join(", ");

  return (
    <output className="flex items-start gap-2 rounded-md border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
      <span>
        <strong>Repeated items:</strong> {summary}. Check if intentional or
        merge quantities.
      </span>
    </output>
  );
};
