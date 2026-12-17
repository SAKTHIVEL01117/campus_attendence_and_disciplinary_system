import { Button } from "@/components/ui/button";

export function CursorPagination({
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  isLoading = false,
}: {
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  isLoading?: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-2 pt-3">
      <Button
        variant="secondary"
        size="sm"
        onClick={onPrev}
        disabled={!hasPrev || isLoading}
      >
        Previous
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={onNext}
        disabled={!hasNext || isLoading}
      >
        Next
      </Button>
    </div>
  );
}
