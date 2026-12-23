"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export interface KanbanColumn { id: string; label: string; tone?: string }

/** Cards can be picked up anywhere, title and buttons included: a drag needs movement (or a hold), so a plain tap still clicks. Only form fields keep the press. */
const INTERACTIVE = "input,select,textarea,label,[role=menuitem]";
const isInteractive = (target: EventTarget | null) => target instanceof Element && !!target.closest(INTERACTIVE);

class CardMouseSensor extends MouseSensor {
  static activators = [{ eventName: "onMouseDown" as const, handler: ({ nativeEvent: e }: React.MouseEvent) => e.button === 0 && !isInteractive(e.target) }];
}
class CardTouchSensor extends TouchSensor {
  static activators = [{ eventName: "onTouchStart" as const, handler: ({ nativeEvent: e }: React.TouchEvent) => e.touches.length === 1 && !isInteractive(e.target) }];
}

/** The column under the pointer wins; fall back to the nearest one when dragging outside the board or by keyboard. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCenter(args);
};

function Column({ col, count, children }: { col: KanbanColumn; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  return (
    <section ref={setNodeRef} id={`kanban-col-${col.id}`} aria-label={col.label}
      className={cn("flex w-[82vw] max-w-[20rem] shrink-0 snap-start flex-col rounded-xl border border-line bg-canvas/70 transition-colors sm:w-72", isOver && "border-primary bg-primary-soft/50 ring-2 ring-primary/20")}>
      <header className="flex items-center justify-between px-3 py-2.5">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted"><span className={cn("h-2 w-2 rounded-full", col.tone ?? "bg-muted")} />{col.label}</h3>
        <span className="rounded-full bg-surface px-2 text-xs font-medium text-muted">{count}</span>
      </header>
      <div className="flex min-h-[90px] flex-1 flex-col gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}

function Card<T extends { id: string }>({ item, columns, current, onMove, children }: { item: T; columns: KanbanColumn[]; current: string; onMove: (c: string) => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: item.id });
  const on = listeners as { onMouseDown?: React.MouseEventHandler; onTouchStart?: React.TouchEventHandler; onKeyDown?: React.KeyboardEventHandler } | undefined;
  return (
    <div ref={setNodeRef} onDragStart={(e) => e.preventDefault()} onMouseDown={on?.onMouseDown} onTouchStart={on?.onTouchStart}
      className={cn("group relative cursor-grab touch-manipulation select-none rounded-lg border border-line bg-surface p-3 pr-8 shadow-sm [-webkit-touch-callout:none]", isDragging && "border-dashed opacity-40")}>
      {children}
      {/* Keyboard: focus the handle, Space to lift, arrows to move, Space to drop. Mouse and touch can grab the whole card. */}
      <button ref={setActivatorNodeRef} data-drag-handle {...attributes} onKeyDown={on?.onKeyDown} aria-label="Drag to another column" className="absolute right-1 top-1 flex h-8 w-7 cursor-grab items-center justify-center rounded text-muted hover:bg-subtle active:cursor-grabbing">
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
    useSensor(CardMouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(CardTouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const [active, setActive] = React.useState<{ id: string; width?: number } | null>(null);
  const activeItem = items.find((i) => i.id === active?.id);
  const start = (e: DragStartEvent) => {
    setActive({ id: String(e.active.id), width: e.active.rect.current.initial?.width });
    try { navigator.vibrate?.(12); } catch { /* not supported */ }
  };
  const end = (e: DragEndEvent) => {
    setActive(null);
    const item = items.find((i) => i.id === e.active.id);
    if (item && e.over && columnOf(item) !== e.over.id) onMove(item, String(e.over.id));
  };
  const jump = (id: string) => document.getElementById(`kanban-col-${id}`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  return (
    <DndContext sensors={sensors} collisionDetection={collision} autoScroll={{ threshold: { x: 0.15, y: 0.15 }, acceleration: 12 }} onDragStart={start} onDragEnd={end} onDragCancel={() => setActive(null)}>
      {/* Column jump bar for phones/tablets */}
      <div className="no-scrollbar -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 lg:hidden" role="group" aria-label="Jump to column">
        {columns.map((c) => (
          <button key={c.id} onClick={() => jump(c.id)} className="flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted">
            <span className={cn("h-1.5 w-1.5 rounded-full", c.tone ?? "bg-muted")} />{c.label}<span className="text-[10px]">{items.filter((i) => columnOf(i) === c.id).length}</span>
          </button>
        ))}
      </div>
      {/* Snap scrolling is off while dragging, otherwise it fights the edge auto-scroll. */}
      <div className={cn("scroll-thin -mx-1 flex gap-3 overflow-x-auto px-1 pb-3", !active && "snap-x snap-proximity sm:snap-none")}>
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
      {/* Rendered at the end of <body>: inside the page, an animated ancestor became the reference frame and the card drifted away from the pointer. */}
      {typeof document !== "undefined" && createPortal(
        <DragOverlay dropAnimation={{ duration: 160, easing: "ease-out" }} zIndex={60}>
          {activeItem ? <div data-testid="drag-overlay" style={{ width: active?.width }} className="cursor-grabbing rounded-lg border border-primary bg-surface p-3 pr-8 shadow-2xl">{renderCard(activeItem)}</div> : null}
        </DragOverlay>, document.body)}
    </DndContext>
  );
}
