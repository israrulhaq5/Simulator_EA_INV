import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function SearchableSelect({
  id,
  value,
  onChange,
  options = [],
  placeholder = "Select an option…",
  searchPlaceholder = "Search options…",
  emptyMessage = "No matching options.",
  clearable = false,
  clearLabel = "Clear selection",
  disabled = false,
  className = "",
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef(null);
  const listboxId = useId();

  const normalizedOptions = useMemo(
    () =>
      options.map((option) =>
        typeof option === "string"
          ? { value: option, label: option.replaceAll("_", " ") }
          : {
              ...option,
              value: String(option.value),
              label: String(option.label ?? option.value),
            },
      ),
    [options],
  );

  const selected = normalizedOptions.find((option) => option.value === String(value));
  const filteredOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return normalizedOptions;
    return normalizedOptions.filter((option) =>
      [option.label, option.description, option.keywords, option.value]
        .flat()
        .filter(Boolean)
        .some((part) => String(part).toLowerCase().includes(needle)),
    );
  }, [normalizedOptions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  const choose = (option) => {
    onChange(option.value);
    setOpen(false);
    setQuery("");
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(Math.max(current + 1, 0), Math.max(filteredOptions.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && filteredOptions[activeIndex]) {
      event.preventDefault();
      choose(filteredOptions[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setQuery("");
      }}
    >
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          disabled={disabled}
          className={cn(
            "form-select justify-between gap-3 text-left",
            !selected && "text-slate-400",
            className,
          )}
        >
          <span className="min-w-0 truncate">{selected?.label || placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={5}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInputRef.current?.focus();
          }}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[240px] rounded-lg border border-slate-200 bg-white p-2 shadow-xl outline-none"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              ref={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              className="pl-9"
              role="searchbox"
              aria-label={searchPlaceholder}
              aria-controls={listboxId}
              aria-activedescendant={
                filteredOptions[activeIndex]
                  ? `${listboxId}-option-${activeIndex}`
                  : undefined
              }
            />
          </div>
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            className="mt-2 max-h-64 overflow-y-auto"
          >
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-slate-500" role="status">
                {emptyMessage}
              </p>
            ) : (
              filteredOptions.map((option, index) => (
                <button
                  key={option.value}
                  id={`${listboxId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={option.value === String(value)}
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm outline-none transition-colors",
                    index === activeIndex ? "bg-slate-100" : "hover:bg-slate-50",
                  )}
                >
                  <Check
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      option.value === String(value) ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-800">
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {option.description}
                      </span>
                    )}
                  </span>
                </button>
              ))
            )}
          </div>
          {clearable && value !== "" && value !== null && value !== undefined && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
                setQuery("");
              }}
              className="mt-2 w-full rounded-md border-t border-slate-100 px-3 py-2 text-left text-xs font-medium text-slate-500 hover:bg-slate-50"
            >
              {clearLabel}
            </button>
          )}
          <p className="px-2 pb-1 pt-2 text-[10px] text-slate-400">
            Use ↑ ↓ to navigate, Enter to select, Esc to close.
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
