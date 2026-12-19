import { RotateCcwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { addDaysIso, todayInKolkata } from "../../shared/order-logic";
import type { PrepRange } from "../../shared/prep";

interface DateRangeControlsProps {
  idPrefix: string;
  effectiveFrom: string;
  effectiveTo: string;
  hasCustomRange: boolean;
  isDefaultRange: boolean;
  wholeSeasonRange: PrepRange | null;
  onChangeRange: (range: PrepRange | null) => void;
}

export const DateRangeControls = ({
  idPrefix,
  effectiveFrom,
  effectiveTo,
  hasCustomRange,
  isDefaultRange,
  wholeSeasonRange,
  onChangeRange,
}: DateRangeControlsProps) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <div className="space-y-1">
      <Label htmlFor={`${idPrefix}-from-date`} className="text-xs">
        From date
      </Label>
      <Input
        id={`${idPrefix}-from-date`}
        type="date"
        value={effectiveFrom}
        onChange={(event) => {
          const nextFrom = event.target.value;

          if (nextFrom.length === 0) {
            return;
          }

          const currentTo = effectiveTo.length > 0 ? effectiveTo : nextFrom;

          onChangeRange({
            from: nextFrom,
            to: nextFrom > currentTo ? nextFrom : currentTo,
          });
        }}
      />
    </div>

    <div className="space-y-1">
      <Label htmlFor={`${idPrefix}-to-date`} className="text-xs">
        To date
      </Label>
      <Input
        id={`${idPrefix}-to-date`}
        type="date"
        value={effectiveTo}
        onChange={(event) => {
          const nextTo = event.target.value;

          if (nextTo.length === 0) {
            return;
          }

          const currentFrom = effectiveFrom.length > 0 ? effectiveFrom : nextTo;

          onChangeRange({
            from: nextTo < currentFrom ? nextTo : currentFrom,
            to: nextTo,
          });
        }}
      />
    </div>

    <div className="flex flex-wrap items-end gap-1.5 sm:col-span-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          const today = todayInKolkata();

          onChangeRange({ from: today, to: today });
        }}
      >
        Today
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          const tomorrow = addDaysIso(todayInKolkata(), 1);

          onChangeRange({ from: tomorrow, to: tomorrow });
        }}
      >
        Tomorrow
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          const today = todayInKolkata();

          onChangeRange({
            from: today,
            to: addDaysIso(today, 6),
          });
        }}
      >
        Next 7 days
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={wholeSeasonRange === null}
        onClick={() => {
          if (wholeSeasonRange !== null) {
            onChangeRange(wholeSeasonRange);
          }
        }}
      >
        Whole season
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={!hasCustomRange || isDefaultRange}
        onClick={() => {
          onChangeRange(null);
        }}
      >
        <RotateCcwIcon className="size-3.5" />
        Reset to default
      </Button>
    </div>
  </div>
);
