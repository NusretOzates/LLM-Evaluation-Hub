import {
  BookOpenCheck,
  Cable,
  ClipboardCheck,
  Database,
  FilePlus2,
  FlaskConical,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  Search,
  Sun,
  Tags,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation, useMatch, useNavigation, useResolvedPath } from "react-router";
import type { Dataset } from "./catalog";
import { Sheet, SheetContent } from "./components/ui/sheet";
import { Skeleton } from "./components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "./components/ui/tooltip";
import { ActiveJobsIndicator } from "./components/workbench/active-jobs-popover";
import { CommandPalette } from "./components/workbench/command-palette";
import { cn } from "./lib/utils";
import { useShortcut, useStoredFlag } from "./shared/browser";
import { type ThemePreference, useTheme } from "./shared/theme";

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  count?: number;
};

type NavSection = {
  heading: string;
  items: NavItem[];
};

export function Shell({ datasets }: { datasets: Dataset[] }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const navigation = useNavigation();
  const location = useLocation();
  const inspecting = /^\/datasets\/.+/.test(location.pathname);

  const [listCollapsed, setListCollapsed] = useStoredFlag("sidebar-collapsed", false);
  const [detailCollapsed, setDetailCollapsed] = useStoredFlag("sidebar-collapsed-detail", true);
  const collapsed = inspecting ? detailCollapsed : listCollapsed;
  const setCollapsed = inspecting ? setDetailCollapsed : setListCollapsed;

  useShortcut("[", () => setCollapsed((value) => !value));

  const sections: NavSection[] = [
    {
      heading: "Overview",
      items: [
        { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
        { to: "/compare", label: "Compare", icon: GitCompareArrows },
      ],
    },
    {
      heading: "Evaluate",
      items: [
        { to: "/evaluations", label: "Evaluations", icon: ClipboardCheck },
        { to: "/inference", label: "Inference Runs", icon: PlayCircle },
        { to: "/definitions", label: "Definitions", icon: BookOpenCheck },
      ],
    },
    {
      heading: "Data & Models",
      items: [
        { to: "/datasets", label: "Datasets", icon: Database, count: datasets.length },
        { to: "/imports", label: "Imports", icon: FilePlus2 },
        { to: "/tags", label: "Tags", icon: Tags },
        { to: "/connections", label: "Connections", icon: Cable },
      ],
    },
  ];

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden md:flex flex-col shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out select-none",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex h-13 items-center border-b border-sidebar-border shrink-0",
            collapsed ? "justify-center px-2" : "justify-between px-3.5",
          )}
        >
          {!collapsed && (
            <NavLink to="/" className="flex items-center gap-2.5 font-semibold text-sm tracking-tight min-w-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 via-primary to-sky-500 text-white shadow-sm shadow-primary/25">
                <FlaskConical className="size-4" />
              </span>
              <span className="truncate font-bold">Eval Hub</span>
              <span className="rounded bg-primary/14 dark:bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider text-primary dark:text-indigo-300">
                Studio
              </span>
            </NavLink>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-expanded={!collapsed}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                onClick={() => setCollapsed((v) => !v)}
                className={cn(
                  "flex items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors cursor-pointer",
                  collapsed ? "size-10" : "size-8",
                )}
              >
                {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-4" />}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}</TooltipContent>
          </Tooltip>
        </div>

        <div className={cn("px-2.5 pt-2.5 shrink-0", collapsed && "px-2 pt-3")}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label={collapsed ? "Quick jump (Ctrl+K)" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg border border-sidebar-border bg-background/70 text-xs text-muted-foreground hover:bg-background hover:text-foreground transition-colors cursor-pointer",
                  collapsed ? "size-10 justify-center mx-auto" : "w-full h-8 px-2.5",
                )}
              >
                <Search className={cn("shrink-0", collapsed ? "size-4" : "size-3.5")} />
                {!collapsed && (
                  <>
                    <span className="flex-1 text-left truncate">Quick jump...</span>
                    <kbd className="rounded border border-border bg-muted px-1 py-0.2 font-mono text-[10px]">⌘K</kbd>
                  </>
                )}
              </button>
            </TooltipTrigger>
            {collapsed && <TooltipContent side="right">Quick jump (⌘K)</TooltipContent>}
          </Tooltip>
        </div>

        <div className={cn("flex-1 overflow-y-auto px-2 py-3", collapsed ? "space-y-3" : "space-y-4")}>
          <NavigationSections sections={sections} collapsed={collapsed} />
        </div>

        <div className="border-t border-sidebar-border p-2 space-y-1.5 shrink-0">
          <ActiveJobsIndicator collapsed={collapsed} />
          <SidebarLink item={{ to: "/trash", label: "Trash", icon: Trash2 }} collapsed={collapsed} />
          <ThemeSwitcher collapsed={collapsed} />
        </div>
      </aside>

      <div className="flex flex-col flex-1 min-w-0 min-h-0">
        <div className="flex md:hidden items-center justify-between h-12 px-3 border-b border-border bg-sidebar shrink-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-sidebar-accent cursor-pointer"
          >
            <Menu className="size-4" />
            <span>Eval Hub</span>
          </button>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground"
          >
            <Search className="size-3.5" />
            <span>Search</span>
          </button>
        </div>

        <main
          className={cn(
            "flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden transition-opacity duration-150",
            navigation.state === "loading" && "opacity-65",
          )}
        >
          <Outlet />
        </main>
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="p-0 bg-sidebar text-sidebar-foreground">
          <div className="flex h-13 items-center gap-2 border-b border-sidebar-border px-4 font-semibold text-sm">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary/15 text-primary">
              <FlaskConical className="size-4" />
            </span>
            <span>Eval Hub</span>
          </div>
          <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
            <NavigationSections sections={sections} collapsed={false} onNavigate={() => setDrawerOpen(false)} />
          </div>
          <div className="border-t border-sidebar-border p-3 space-y-2">
            <SidebarLink
              item={{ to: "/trash", label: "Trash", icon: Trash2 }}
              collapsed={false}
              onNavigate={() => setDrawerOpen(false)}
            />
            <ThemeSwitcher collapsed={false} />
          </div>
        </SheetContent>
      </Sheet>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} datasets={datasets} />
    </div>
  );
}

function NavigationSections({
  sections,
  collapsed,
  onNavigate,
}: {
  sections: NavSection[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Primary sections" className={cn(collapsed ? "space-y-3" : "space-y-4")}>
      {sections.map((section, index) => (
        <div key={section.heading} className={cn(collapsed ? "space-y-1.5" : "space-y-0.5")}>
          {collapsed ? (
            index > 0 && <hr className="mx-2.5 mb-2 border-0 h-px bg-sidebar-border/80" />
          ) : (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {section.heading}
            </div>
          )}
          {section.items.map((item) => (
            <SidebarLink
              key={item.to}
              item={item}
              sectionHeading={section.heading}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

function SidebarLink({
  item,
  sectionHeading,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  sectionHeading?: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const resolved = useResolvedPath(item.to);
  const match = useMatch({ path: resolved.pathname, end: Boolean(item.end) });
  const isActive = match !== null;

  // Use a plain string className (not a callback) so Radix TooltipTrigger asChild merges cleanly.
  const linkClassName = cn(
    "relative flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-all",
    collapsed ? "size-10 justify-center mx-auto" : "h-8.5 px-2.5",
    isActive
      ? cn(
          "bg-primary/12 dark:bg-indigo-500/20 text-primary dark:text-indigo-200 font-semibold [&_svg]:text-primary dark:[&_svg]:text-indigo-300",
          collapsed
            ? "ring-1 ring-primary/25 dark:ring-indigo-400/35 shadow-2xs"
            : "before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-0.5 before:rounded-full before:bg-primary dark:before:bg-indigo-400",
        )
      : "text-sidebar-foreground/85 hover:bg-muted/80 hover:text-foreground [&_svg]:text-muted-foreground",
  );

  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      aria-label={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={linkClassName}
    >
      <Icon className={cn("shrink-0", collapsed ? "size-[18px]" : "size-4")} aria-hidden="true" />
      {collapsed && item.count !== undefined && item.count > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 font-mono text-[9px] font-semibold text-primary ring-1 ring-sidebar"
        >
          {item.count > 99 ? "99+" : item.count}
        </span>
      )}
      {!collapsed && <span className="truncate flex-1">{item.label}</span>}
      {!collapsed && item.count !== undefined && (
        <span className="font-mono text-[11px] text-muted-foreground">{item.count}</span>
      )}
    </NavLink>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right" className="flex items-center gap-1.5">
          {sectionHeading && <span className="opacity-65">{sectionHeading} ·</span>}
          <span className="font-medium">{item.label}</span>
          {item.count !== undefined && <span className="font-mono opacity-75">({item.count})</span>}
        </TooltipContent>
      </Tooltip>
    );
  }
  return link;
}

function ThemeSwitcher({ collapsed }: { collapsed: boolean }) {
  const { preference, setPreference } = useTheme();
  const options: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Light", icon: Sun },
    { value: "system", label: "System", icon: Monitor },
    { value: "dark", label: "Dark", icon: Moon },
  ];

  if (collapsed) {
    const next = preference === "light" ? "dark" : preference === "dark" ? "system" : "light";
    const CurrentIcon = preference === "light" ? Sun : preference === "dark" ? Moon : Monitor;
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`Theme: ${preference}. Switch to ${next}`}
            onClick={() => setPreference(next)}
            className="flex size-10 mx-auto items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/80 hover:text-foreground transition-colors cursor-pointer"
          >
            <CurrentIcon className="size-[18px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Theme: {preference}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <fieldset
      aria-label="Theme preference"
      className="grid grid-cols-3 gap-0.5 rounded-md border border-sidebar-border bg-background/60 p-0.5"
    >
      {options.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            onClick={() => setPreference(value)}
            className={cn(
              "inline-flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
              active
                ? "bg-card text-foreground shadow-2xs ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3" />
            <span>{label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

export function ShellSkeleton() {
  return (
    <div className="flex h-dvh w-full bg-background" aria-busy="true">
      <aside className="hidden md:flex w-60 flex-col border-r border-sidebar-border bg-sidebar p-3 gap-3">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-full" />
        <div className="space-y-2 pt-4">
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton key={index} className="h-8 w-full" />
          ))}
        </div>
      </aside>
      <main className="flex-1 p-6 space-y-4">
        <Skeleton className="h-9 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </main>
    </div>
  );
}
