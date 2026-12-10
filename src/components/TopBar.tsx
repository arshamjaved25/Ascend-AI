export type AppRoute =
  | { view: 'dashboard' }
  | { view: 'follow_ups' }
  | { view: 'add_person' }
  | { view: 'system' }
  | { view: 'target_detail'; targetId: string };

interface TopBarProps {
  route: AppRoute;
  followUpCount: number;
  onNavigate: (route: AppRoute) => void;
}

export function TopBar({ route, followUpCount, onNavigate }: TopBarProps) {
  const navItems: Array<{
    id: 'dashboard' | 'follow_ups' | 'add_person' | 'system';
    label: string;
    targetRoute: AppRoute;
  }> = [
    { id: 'dashboard', label: 'Dashboard', targetRoute: { view: 'dashboard' } },
    {
      id: 'follow_ups',
      label: followUpCount > 0 ? `Follow-Ups (${followUpCount})` : 'Follow-Ups',
      targetRoute: { view: 'follow_ups' },
    },
    { id: 'add_person', label: 'Add a Person', targetRoute: { view: 'add_person' } },
    { id: 'system', label: 'Integrations', targetRoute: { view: 'system' } },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'dashboard' })}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Ascend AI
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          {navItems.map((item) => {
            const isActive =
              route.view === item.id ||
              (item.id === 'dashboard' && route.view === 'target_detail');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.targetRoute)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 ${
                  isActive
                    ? 'border-blue-700 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'add_person' })}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Add a Person
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-slate-100 px-4 py-2 text-xs font-medium text-slate-600"
      >
        {navItems.map((item) => {
          const isActive =
            route.view === item.id ||
            (item.id === 'dashboard' && route.view === 'target_detail');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.targetRoute)}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 ${
                isActive ? 'border-blue-700 text-slate-900 font-semibold' : 'border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
