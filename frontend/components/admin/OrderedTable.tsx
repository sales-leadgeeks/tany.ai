"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { clsx } from "clsx";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Trash2 } from "lucide-react";

import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Morph } from "./ui/morph";

import { useI18n } from "@/lib/i18n/client";
import type { Selection } from "@/lib/use-selection";
import { useListFocus } from "@/lib/use-list-focus";
import { useListMotion } from "@/lib/use-list-motion";

type Column<T> = {
  header: string;
  cell: (item: T) => ReactNode;
  className?: string;
};

type OrderedTableProps<T> = {
  /** Stable id, so server and client render the same dnd-kit attributes. */
  id: string;
  items: T[];
  /** The complete list; differs from items while a filter is active. */
  allItems: T[];
  itemName: (item: T) => string;
  /** The line that was saved last gets the marker. */
  savedId?: string | null;
  /** The line whose editor was open before the table came back; its edit button gets the focus. */
  returnToId?: string | null;
  primaryHeader: string;
  /** What stands below the name. */
  detail?: (item: T) => ReactNode;
  /** Replaces the name and its detail, for example while it is being edited. */
  editor?: (item: T) => ReactNode;
  columns?: Column<T>[];
  selection: Selection;
  onMove: (id: string, targetId: string) => void;
  onEdit: (item: T) => void;
  onDelete: (item: T) => void;
  busy: boolean;
};

/** Ordered records: a table on wide screens, stacked lines on narrow ones. */
export function OrderedTable<T extends { id: string }>(props: OrderedTableProps<T>) {
  const { t } = useI18n();
  const { id, items, allItems, itemName, primaryHeader, columns = [], selection, onMove, busy } = props;
  const ids = items.map((item) => item.id);
  const { listRef, skipNext } = useListMotion<HTMLTableSectionElement>(ids);
  useListFocus(listRef, ids);
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Positions in a filtered list say nothing about positions in the full list.
  const canReorder = items.length === allItems.length;

  const nameOf = (key: string | number) => {
    const item = allItems.find((entry) => entry.id === key);
    return item ? itemName(item) : "";
  };
  const moveWithButton = (id: string, targetId: string) => {
    setAnnouncement(
      t("admin.table.moved", { name: nameOf(id), position: allItems.findIndex((entry) => entry.id === targetId) + 1, total: allItems.length }),
    );
    onMove(id, targetId);
  };
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    // The lines have moved out of the way already.
    skipNext();
    onMove(String(active.id), String(over.id));
  };

  return (
    <DndContext
      id={`${id}-dnd`}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable: t("admin.table.instructions"),
        },
        announcements: {
          onDragStart: ({ active }) => t("admin.table.picked", { name: nameOf(active.id) }),
          onDragOver: ({ active, over }) => (over ? t("admin.table.over", { name: nameOf(active.id), target: nameOf(over.id) }) : undefined),
          onDragEnd: ({ active, over }) => (over ? t("admin.table.dropped", { name: nameOf(active.id), target: nameOf(over.id) }) : undefined),
          onDragCancel: ({ active }) => t("admin.table.cancelled", { name: nameOf(active.id) }),
        },
      }}
    >
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <table className="block w-full border-b border-rule md:table">
        <thead className="hidden md:table-header-group">
          <tr className="text-left text-fine text-ink-2">
            <th scope="col" className="pb-2 font-normal">
              <span className="flex items-center">
                <Checkbox
                  label={t("admin.bulk.selectAll")}
                  checked={selection.all}
                  mixed={selection.selected.length > 0 && !selection.all}
                  onChange={selection.toggleAll}
                  className="-ml-1.5"
                />
                <span className="pl-10">{primaryHeader}</span>
              </span>
            </th>
            {columns.map((column) => (
              <th key={column.header} scope="col" className={clsx("pb-2 pl-6 font-normal", column.className)}>
                {column.header}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">{t("admin.table.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody ref={listRef} className="block md:table-row-group">
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {items.map((item, index) => (
              <OrderedRow
                key={item.id}
                {...props}
                onMove={moveWithButton}
                columns={columns}
                item={item}
                previousId={canReorder ? items[index - 1]?.id : undefined}
                nextId={canReorder ? items[index + 1]?.id : undefined}
                canDrag={canReorder && !busy}
              />
            ))}
          </SortableContext>
        </tbody>
      </table>
    </DndContext>
  );
}

type OrderedRowProps<T> = OrderedTableProps<T> & {
  columns: Column<T>[];
  item: T;
  previousId?: string;
  nextId?: string;
  canDrag: boolean;
};

function OrderedRow<T extends { id: string }>({
  id: listId,
  item,
  selection,
  itemName,
  savedId,
  returnToId,
  detail,
  editor,
  columns,
  onMove,
  onEdit,
  onDelete,
  busy,
  previousId,
  nextId,
  canDrag,
}: OrderedRowProps<T>) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !canDrag,
  });
  const name = itemName(item);
  const replaced = editor?.(item);
  const isEditing = Boolean(replaced);
  const wasEditing = useRef(false);
  const editRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (wasEditing.current && !isEditing) editRef.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing]);

  return (
    <tr
      ref={setNodeRef}
      data-line={item.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx("block border-t border-rule bg-sheet md:table-row", selection.has(item.id) && "bg-shade", isDragging && "relative z-10 shadow-float")}
    >
      <td className="block pt-3 pb-1 align-top md:table-cell md:py-3">
        <div className="flex items-start">
          <Checkbox
            label={t("admin.bulk.select", { name })}
            checked={selection.has(item.id)}
            onChange={() => selection.toggle(item.id)}
            className="-ml-3 md:-ml-1.5"
          />
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            disabled={!canDrag}
            aria-label={t("admin.table.drag", { name })}
            className="mr-1 inline-flex min-h-11 min-w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-control text-ink-2 hover:text-ink active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-45 md:min-h-8 md:min-w-9"
          >
            <GripVertical aria-hidden="true" className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1 space-y-0.5 self-center md:pt-1">
            {replaced ?? (
              <>
                <p className="break-words font-semibold">
                  <Morph name={`${listId}-${item.id}`}>
                    <span className={clsx("inline-block", item.id === savedId && "mark mark-drawn")}>{name}</span>
                  </Morph>
                </p>
                {detail?.(item)}
              </>
            )}
          </div>
        </div>
      </td>
      {columns.map((column) => (
        <td key={column.header} className={clsx("flex items-baseline gap-2 py-1 pl-17 align-top text-small md:table-cell md:py-4 md:pl-6", column.className)}>
          <span className="w-20 shrink-0 text-fine text-ink-2 md:hidden">{column.header}</span>
          {column.cell(item)}
        </td>
      ))}
      <td className="block pt-1 pb-3 pl-13.5 align-top md:pl-6 md:table-cell md:py-3">
        <div className="flex md:justify-end">
          <IconButton label={t("admin.table.up", { name })} inactive={busy || !previousId} onClick={() => previousId && onMove(item.id, previousId)}>
            <ArrowUp aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton label={t("admin.table.down", { name })} inactive={busy || !nextId} onClick={() => nextId && onMove(item.id, nextId)}>
            <ArrowDown aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton ref={editRef} autoFocus={item.id === returnToId} label={t("admin.table.edit", { name })} inactive={busy} onClick={() => onEdit(item)}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton label={t("admin.table.delete", { name })} inactive={busy} onClick={() => onDelete(item)} className="hover:text-danger">
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

type IconButtonProps = React.ComponentProps<typeof Button> & {
  label: string;
  /** Does nothing for now. Not disabled, or it would lose the focus while the list is saved. */
  inactive: boolean;
};

function IconButton({ label, inactive, className, onClick, ...props }: IconButtonProps) {
  return (
    <Button
      variant="quiet"
      size="sm"
      aria-label={label}
      title={label}
      aria-disabled={inactive || undefined}
      onClick={inactive ? undefined : onClick}
      className={clsx("text-ink-2 hover:text-ink", className)}
      {...props}
    />
  );
}
