"use client";
import * as React from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export interface KanbanColumn { id: string; label: string; tone?: string }

function Column({ col, count, children }: { col: KanbanColumn; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  return (
    <section ref={setNodeRef} id={`kanban-col-${col.id}`} aria-label={col.label}
      className={cn("flex w-[82vw] max-w-[20rem] shrink-0 snap-start flex-col rounded-xl border border-line bg-canvas/70 transition-colors sm:w-72", isOver && "border-primary/50 bg-primary-soft/40")}>
      <header className="flex items-center justify-between px-3 py-2.5">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted"><span className={cn("h-2 w-2 rounded-full", col.tone ?? "bg-muted")} />{col.label}</h3>
        <span className="rounded-full bg-surface px-2 text-xs font-medium text-muted">{count}</span>
      </header>
      <div className="flex min-h-[90px] flex-1 flex-col gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}

function Card<T extends { id: string }>({ item, columns, current, onMove, children }: { item: T; columns: KanbanColumn[]; current: string; onMove: (c: string) => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  return (
    <div ref={setNodeRef} className={cn("group relative rounded-lg border border-line bg-surface p-3 pr-8 shadow-sm", isDragging && "opacity-40")}>
      {children}
      {/* Drag handle: long-press on touch, click-drag with a mouse, Space + arrows on keyboard. */}
      <button {...listeners} {...attributes} aria-label="Drag to another column" className="absolute right-1 top-1 flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded text-muted hover:bg-subtle active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </button>
      {/* Touch / accessible fallback: move with a select instead of dragging. */}
      <label className="mt-2 flex items-center gap-1.5 text-[11px] text-muted lg:pointer-fine:hidden">
        Move to
        <select value={current} onChange={(e) => onMove(e.target.value)} className="h-7 flex-1 rounded-md border border-line bg-surface px-1.5 text-[11px] text-ink">
          {columns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
    </div>
  );
}

export function KanbanBoard<T extends { id: string }>({ columns, items, columnOf, renderCard, onMove }: {
  columns: KanbanColumn[]; items: T[]; columnOf: (t: T) => string; renderCard: (t: T) => React.ReactNode; onMove: (item: T, columnId: string) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const active = items.find((i) => i.id === activeId);
  const end = (e: DragEndEvent) => {
    setActiveId(null);
    const item = items.find((i) => i.id === e.active.id);
    if (item && e.over && columnOf(item) !== e.over.id) onMove(item, String(e.over.id));
  };
  const jump = (id: string) => document.getElementById(`kanban-col-${id}`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={end} onDragCancel={() => setActiveId(null)}>
      {/* Column jump bar for phones/tablets */}
      <div className="no-scrollbar -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 lg:hidden" role="tablist" aria-label="Jump to column">
        {columns.map((c) => (
          <button key={c.id} onClick={() => jump(c.id)} className="flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted">
            <span className={cn("h-1.5 w-1.5 rounded-full", c.tone ?? "bg-muted")} />{c.label}<span className="text-[10px]">{items.filter((i) => columnOf(i) === c.id).length}</span>
          </button>
        ))}
      </div>
      <div className="scroll-thin -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3 sm:snap-none">
        {columns.map((c) => {
          const list = items.filter((i) => columnOf(i) === c.id);
          return (
            <Column key={c.id} col={c} count={list.length}>
              {list.map((i) => <Card key={i.id} item={i} columns={columns} current={c.id} onMove={(to) => to !== c.id && onMove(i, to)}>{renderCard(i)}</Card>)}
              {list.length === 0 && <p className="rounded-lg border border-dashed border-line px-3 py-5 text-center text-xs text-muted">Drop here</p>}
            </Column>
          );
        })}
      </div>
      <DragOverlay>{active ? <div className="rotate-1 rounded-lg border border-primary/40 bg-surface p-3 shadow-xl">{renderCard(active)}</div> : null}</DragOverlay>
    </DndContext>
  );
}
