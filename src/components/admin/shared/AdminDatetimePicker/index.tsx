import {msToDatetimeLocalString, datetimeLocalToString} from '@/shared/TimeUtils';
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";

export default function AdminDatetimePicker({
  label,
  value,
  onChange,
  onClear = null,
  optional = false,
  labelComponent = null,
}: any) {
  const hasValue = typeof value === "number" && Number.isFinite(value) && value > 0;
  const emptyValue = optional ? "" : datetimeLocalToString(new Date());
  return (<div className="w-full">
    <label className="block">
      {label && <div className="mb-2 text-sm font-semibold text-foreground">{label}</div>}
      {labelComponent}
      <div className="w-full">
        <Input
          type="datetime-local"
          value={hasValue ? msToDatetimeLocalString(value) : emptyValue}
          className="w-full text-sm"
          onChange={onChange}
        />
      </div>
    </label>
    {optional && (
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {hasValue ? "Shown to readers as an Updated date." : "Leave empty to show only the published date."}
        </span>
        {hasValue && onClear && (
          <Button type="button" variant="link" size="sm" className="h-auto px-0 text-xs" onClick={onClear}>
            Clear
          </Button>
        )}
      </div>
    )}
  </div>);
}
