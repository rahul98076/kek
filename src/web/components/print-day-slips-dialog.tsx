import { PrinterIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { todayInKolkata } from "../../shared/order-logic";

interface PrintDaySlipsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate?: string;
}

export const PrintDaySlipsDialog = ({
  open,
  onOpenChange,
  defaultDate,
}: PrintDaySlipsDialogProps) => {
  const navigate = useNavigate();
  const [date, setDate] = useState(defaultDate ?? todayInKolkata());
  const [includePacked, setIncludePacked] = useState(true);
  const [includeCompleted, setIncludeCompleted] = useState(false);

  const handleSubmit = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (date.trim().length === 0) {
      return;
    }

    const params = new URLSearchParams({
      date,
      includePacked: includePacked ? "1" : "0",
      includeCompleted: includeCompleted ? "1" : "0",
    });

    onOpenChange(false);
    void navigate(`/print/slips?${params.toString()}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Print slips for a day</DialogTitle>
            <DialogDescription>
              Prints all non-cancelled orders due on the selected date, sorted
              by time and slot.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="print-slips-date">Due date</Label>
              <Input
                id="print-slips-date"
                type="date"
                required
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                }}
              />
            </div>

            <div className="space-y-2 pt-1">
              <label
                htmlFor="print-include-packed"
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <Checkbox
                  id="print-include-packed"
                  checked={includePacked}
                  onCheckedChange={(checked) => {
                    setIncludePacked(checked === true);
                  }}
                />
                <span>Include packed orders</span>
              </label>

              <label
                htmlFor="print-include-completed"
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <Checkbox
                  id="print-include-completed"
                  checked={includeCompleted}
                  onCheckedChange={(checked) => {
                    setIncludeCompleted(checked === true);
                  }}
                />
                <span>Include completed orders</span>
              </label>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={date.trim().length === 0}>
              <PrinterIcon className="size-4" />
              Open print view
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
