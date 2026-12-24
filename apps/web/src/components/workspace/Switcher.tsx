import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { type WorkspaceId } from "@teammate/shared";

import type { WorkspaceSummary } from "@/lib/workspaces/workspaceRepository";

interface WorkspaceSwitcherProps {
  workspaces: WorkspaceSummary[];
  currentWorkspaceId: WorkspaceId | null;
  onSelect: (workspaceId: WorkspaceId) => void;
  onCreate: (name: string, slug: string) => void;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) ?? "?").toUpperCase();
}

export function WorkspaceSwitcher({
  workspaces,
  currentWorkspaceId,
  onSelect,
  onCreate,
}: WorkspaceSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [showCustomSlug, setShowCustomSlug] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setShowCreateForm(false);
      setCreateName("");
      setCreateSlug("");
      setShowCustomSlug(false);
      setFocusedIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (createName && !createSlug) {
      setCreateSlug(slugify(createName));
    }
  }, [createName, createSlug]);


  const handleSelect = useCallback(
    (id: WorkspaceId) => {
      onSelect(id);
      setIsOpen(false);
    },
    [onSelect],
  );

  const handleCreateSubmit = useCallback(() => {
    const name = createName.trim();
    const slug = createSlug.trim();
    if (!name || !slug) return;
    onCreate(name, slug);
    setShowCreateForm(false);
    setCreateName("");
    setCreateSlug("");
    setIsOpen(false);
  }, [createName, createSlug, onCreate]);

  const handleCreateCancel = useCallback(() => {
    setShowCreateForm(false);
    setCreateName("");
    setCreateSlug("");
    setShowCustomSlug(false);
  }, []);

  const toggleCustomSlug = useCallback(() => {
    setShowCustomSlug((prev) => !prev);
  }, []);
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (!isOpen) return;

      if (e.key === "Escape") {
        e.preventDefault();
        setIsOpen(false);
        return;
      }

      if (showCreateForm) return;

      const count = workspaces.length;
      if (count === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % count);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + count) % count);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const ws = workspaces[focusedIndex];
        if (ws) handleSelect(ws.id);
      }
    },
    [isOpen, showCreateForm, workspaces, focusedIndex, handleSelect],
  );



  const handleCreateKeyDown = useCallback(
    (e: KeyboardEvent<HTMLFormElement>) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleCreateCancel();
      } else if (e.key === "Enter") {
        e.preventDefault();
        handleCreateSubmit();
      }
    },
    [handleCreateCancel, handleCreateSubmit],
  );

  const items: ReactNode[] = workspaces.map((ws, idx) => (
    <li key={ws.id}>
      <button
        type="button"
        onClick={() => handleSelect(ws.id)}
        className={`workspace-switcher-item ${
          idx === focusedIndex ? "focused" : ""
        } ${ws.id === currentWorkspaceId ? "active" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded`}
      >
        <span className="workspace-switcher-name">{ws.name}</span>
        <span className="workspace-switcher-role">{ws.role}</span>
      </button>
    </li>
  ));

  return (
    <div
      ref={containerRef}
      className="workspace-switcher"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div className="flex flex-col gap-1.5 max-sm:flex-row">
        {workspaces.map((ws) => (
          <button
            key={ws.id}
            type="button"
            onClick={() => handleSelect(ws.id)}
            aria-label={ws.name}
            aria-pressed={ws.id === currentWorkspaceId}
            title={ws.name}
            className={`grid size-10 place-items-center rounded-[6px] text-xs font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${
              ws.id === currentWorkspaceId
                ? "bg-[var(--color-foreground)] text-[var(--color-background)]"
                : "text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-foreground)]"
            }`}
          >
            {initialsOf(ws.name)}
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Open workspace menu"
          className="workspace-switcher-trigger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded"
        >
          <span className="workspace-switcher-current">+</span>
        </button>
      </div>

      {isOpen && (
        <div className="workspace-switcher-dropdown">
          <ul
            ref={listRef}
            className="workspace-switcher-list"
            role="listbox"
          >
            {items.length > 0 ? (
              items
            ) : (
              <li className="workspace-switcher-empty">No workspaces</li>
            )}
          </ul>

          {showCreateForm ? (
            <form
              className="workspace-switcher-create-form"
              onSubmit={handleCreateSubmit}
              onKeyDown={handleCreateKeyDown}
            >
              <label className="sr-only" htmlFor="ws-name">
                Workspace name
              </label>
              <input
                id="ws-name"
                type="text"
                placeholder="Workspace name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                autoFocus
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded px-2 py-1"
              />
              {showCustomSlug ? (
                <>
                  <label className="sr-only" htmlFor="ws-slug">
                    Workspace link (slug)
                  </label>
                  <input
                    id="ws-slug"
                    type="text"
                    placeholder="a-unique-link"
                    value={createSlug}
                    onChange={(e) => setCreateSlug(e.target.value)}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded px-2 py-1"
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={toggleCustomSlug}
                  className="self-start text-xs text-[var(--color-muted)] hover:text-[var(--color-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded"
                >
                  + Custom link
                </button>
              )}
              <div className="workspace-switcher-create-actions">
                <button
                  type="submit"
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded px-2 py-1"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={handleCreateCancel}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded px-2 py-1"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="workspace-switcher-create">
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 rounded px-2 py-1"
              >
                + Create workspace
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}