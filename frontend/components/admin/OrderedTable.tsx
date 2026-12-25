"use client";

import type { ReactNode } from "react";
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

import { useI18n } from "@/lib/i18n/client";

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
  primaryHeader: string;
  primary: (item: T) => ReactNode;
  columns?: Column<T>[];
  onMove: (id: string, targetId: string) => void;
  onEdit: (item: T) => void;
  onDelete: (item: T) => void;
  busy: boolean;
};

/** Table of ordered records on wide screens, cards on narrow ones. */
export function OrderedTable<T extends { id: string }>(props: OrderedTableProps<T>) {
  const { t } = useI18n();
  const { id, items, allItems, itemName, primaryHeader, columns = [], onMove, busy } = props;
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
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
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
        <table className="block w-full text-sm md:table">
          <thead className="hidden bg-muted md:table-header-group">
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="px-4 py-3 font-semibold">
                {primaryHeader}
              </th>
              {columns.map((column) => (
                <th key={column.header} scope="col" className={clsx("px-4 py-3 font-semibold", column.className)}>
                  {column.header}
                </th>
              ))}
              <th scope="col" className="w-56 px-4 py-3 text-right font-semibold">
                {t("admin.table.actions")}
              </th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
              {items.map((item, index) => (
                <OrderedRow
                  key={item.id}
                  {...props}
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
    </div>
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
  item,
  itemName,
  primary,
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

  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx("block border-t border-border first:border-t-0 md:table-row", isDragging && "bg-muted")}
    >
      <td className="block px-4 pb-1 pt-3 md:table-cell md:py-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            disabled={!canDrag}
            aria-label={t("admin.table.drag", { name })}
            className="inline-flex min-h-11 min-w-11 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 md:min-h-8 md:min-w-8"
          >
            <GripVertical aria-hidden="true" className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1 self-center">{primary(item)}</div>
        </div>
      </td>
      {columns.map((column) => (
        <td key={column.header} className={clsx("flex items-center gap-2 px-4 py-1 md:table-cell md:py-3", column.className)}>
          <span className="text-xs font-semibold text-muted-foreground md:hidden">{column.header}:</span>
          {column.cell(item)}
        </td>
      ))}
      <td className="block px-4 pb-3 pt-1 md:table-cell md:py-3">
        <div className="flex flex-wrap gap-1 md:flex-nowrap md:justify-end">
          <IconButton label={t("admin.table.up", { name })} disabled={busy || !previousId} onClick={() => previousId && onMove(item.id, previousId)}>
            <ArrowUp aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton label={t("admin.table.down", { name })} disabled={busy || !nextId} onClick={() => nextId && onMove(item.id, nextId)}>
            <ArrowDown aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton label={t("admin.table.edit", { name })} disabled={busy} onClick={() => onEdit(item)}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
          </IconButton>
          <IconButton label={t("admin.table.delete", { name })} disabled={busy} onClick={() => onDelete(item)} className="text-destructive">
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

function IconButton({ label, ...props }: { label: string } & React.ComponentProps<typeof Button>) {
  return <Button variant="ghost" size="sm" aria-label={label} title={label} {...props} />;
}
