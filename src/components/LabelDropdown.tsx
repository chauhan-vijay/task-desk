import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Label, LabelTreeNode } from '../services/labels';
import {
  buildLabelTree,
  formatLabelPath,
  VIRTUAL_NO_LABEL,
} from '../services/labels';

interface LabelDropdownProps {
  labels: Label[];
  value: string;
  onChange: (labelId: string) => void;
  ariaLabel: string;
  placement?: 'up' | 'down';
  align?: 'left' | 'right';
  compact?: boolean;
  archivedFallbackName?: string | null;
  onOpenSettings?: () => void;
  onEnterSubmit?: () => void;
  onEscape?: () => void;
  className?: string;
}

interface SubmenuListProps {
  nodes: LabelTreeNode[];
  selectedId: string;
  align: 'left' | 'right';
  onSelect: (labelId: string) => void;
}

function SubmenuList({ nodes, selectedId, align, onSelect }: SubmenuListProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <ul
      role="menu"
      className="min-w-[10rem] rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
    >
      {nodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const isHovered = hoveredId === node.label.id;
        const isSelected = selectedId === node.label.id;

        return (
          <li
            key={node.label.id}
            className="relative"
            onMouseEnter={() => setHoveredId(node.label.id)}
            onMouseLeave={() =>
              setHoveredId((prev) => (prev === node.label.id ? null : prev))
            }
          >
            {hasChildren ? (
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={isHovered}
                onClick={(event) => {
                  event.stopPropagation();
                  setHoveredId((prev) =>
                    prev === node.label.id ? null : node.label.id,
                  );
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
              >
                <span className="truncate">{node.label.name}</span>
                <span aria-hidden="true" className="text-slate-400">
                  ›
                </span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(node.label.id);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-100 ${
                  isSelected
                    ? 'bg-slate-50 font-semibold text-slate-900'
                    : 'text-slate-700'
                }`}
              >
                <span className="truncate">{node.label.name}</span>
                {isSelected && (
                  <span aria-hidden="true" className="text-slate-700">
                    ✓
                  </span>
                )}
              </button>
            )}

            {hasChildren && isHovered && (
              <div
                className={`absolute top-0 z-30 ${
                  align === 'right' ? 'right-full pr-1' : 'left-full pl-1'
                }`}
              >
                <SubmenuList
                  nodes={node.children}
                  selectedId={selectedId}
                  align={align}
                  onSelect={onSelect}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Multi-level cascading label dropdown. Labels with children open a hover/click submenu
 * and cannot be selected directly; only leaf labels (and "No label") are selectable.
 */
export function LabelDropdown({
  labels,
  value,
  onChange,
  ariaLabel,
  placement = 'down',
  align = 'left',
  compact = false,
  archivedFallbackName,
  onOpenSettings,
  onEnterSubmit,
  onEscape,
  className = '',
}: LabelDropdownProps) {
  const [open, setOpen] = useState(false);
  const [hoveredRootId, setHoveredRootId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const tree = useMemo(() => buildLabelTree(labels), [labels]);
  const byId = useMemo(
    () => new Map(labels.map((label) => [label.id, label])),
    [labels],
  );

  const displayText = useMemo(() => {
    if (!value) {
      return VIRTUAL_NO_LABEL;
    }
    const matched = byId.get(value);
    if (matched) {
      return formatLabelPath(matched, byId);
    }
    return archivedFallbackName?.trim() || VIRTUAL_NO_LABEL;
  }, [value, byId, archivedFallbackName]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleOutsideMouseDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setHoveredRootId(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
    };
  }, [open]);

  function handleSelect(labelId: string) {
    onChange(labelId);
    setOpen(false);
    setHoveredRootId(null);
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Enter') {
      if (!open && onEnterSubmit) {
        event.preventDefault();
        onEnterSubmit();
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setHoveredRootId(null);
      } else if (onEscape) {
        event.preventDefault();
        onEscape();
      }
    }
  }

  return (
    <div
      ref={containerRef}
      className={`relative shrink-0 ${className}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          setHoveredRootId(null);
        }
      }}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev);
          setHoveredRootId(null);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={
          compact
            ? 'flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200 focus:border-slate-400 focus:outline-none'
            : 'flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 hover:bg-slate-50 focus:border-slate-500 focus:outline-none'
        }
      >
        <span className="max-w-[12rem] truncate">{displayText}</span>
        <span aria-hidden="true" className="text-[10px] text-slate-400">
          ▾
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`${ariaLabel} options`}
          className={`absolute z-30 min-w-[11rem] rounded-lg border border-slate-200 bg-white py-1 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${placement === 'up' ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('')}
            className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-100 ${
              value === ''
                ? 'bg-slate-50 font-semibold text-slate-900'
                : 'text-slate-700'
            }`}
          >
            <span>{VIRTUAL_NO_LABEL}</span>
            {value === '' && (
              <span aria-hidden="true" className="text-slate-700">
                ✓
              </span>
            )}
          </button>

          {tree.length > 0 && <div className="my-1 border-t border-slate-100" />}

          {tree.map((node) => {
            const hasChildren = node.children.length > 0;
            const isHovered = hoveredRootId === node.label.id;
            const isSelected = value === node.label.id;

            return (
              <div
                key={node.label.id}
                className="relative"
                onMouseEnter={() => setHoveredRootId(node.label.id)}
                onMouseLeave={() =>
                  setHoveredRootId((prev) =>
                    prev === node.label.id ? null : prev,
                  )
                }
              >
                {hasChildren ? (
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isHovered}
                    onClick={() =>
                      setHoveredRootId((prev) =>
                        prev === node.label.id ? null : node.label.id,
                      )
                    }
                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                  >
                    <span className="truncate">{node.label.name}</span>
                    <span aria-hidden="true" className="text-slate-400">
                      ›
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelect(node.label.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-100 ${
                      isSelected
                        ? 'bg-slate-50 font-semibold text-slate-900'
                        : 'text-slate-700'
                    }`}
                  >
                    <span className="truncate">{node.label.name}</span>
                    {isSelected && (
                      <span aria-hidden="true" className="text-slate-700">
                        ✓
                      </span>
                    )}
                  </button>
                )}

                {hasChildren && isHovered && (
                  <div
                    className={`absolute top-0 z-30 ${
                      align === 'right' ? 'right-full pr-1' : 'left-full pl-1'
                    }`}
                  >
                    <SubmenuList
                      nodes={node.children}
                      selectedId={value}
                      align={align}
                      onSelect={handleSelect}
                    />
                  </div>
                )}
              </div>
            );
          })}

          {onOpenSettings && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setHoveredRootId(null);
                  onOpenSettings();
                }}
                className="flex w-full items-center px-3 py-1.5 text-left text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Edit labels…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
