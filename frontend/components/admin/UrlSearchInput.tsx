"use client";

import { useEffect, useRef, useState } from "react";

import { SearchInput } from "./ui/search-input";

const DEBOUNCE_MS = 300;

type UrlSearchInputProps = {
  label: string;
  initialValue: string;
  onSearch: (value: string) => void;
};

/** Search box that reports once typing pauses, for lists filtered on the server. */
export function UrlSearchInput({ label, initialValue, onSearch }: UrlSearchInputProps) {
  const [value, setValue] = useState(initialValue);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <SearchInput
      label={label}
      value={value}
      onChange={(next) => {
        setValue(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onSearch(next.trim()), DEBOUNCE_MS);
      }}
    />
  );
}
