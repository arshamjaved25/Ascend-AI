import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddPersonForm } from './components/AddPersonForm';
import { DashboardView } from './components/DashboardView';
import { PersonDetailView } from './components/PersonDetailView';
import { SystemCheckView } from './components/SystemCheckView';
import { TopBar, type AppRoute } from './components/TopBar';
import type {
  HealthStatus,
  NormalizedDraft,
  TargetDetailResponse,
  TargetListItem,
} from './types/ascend';
import { readSafeApiResponse } from './utils/api';

function parseRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return { view: 'dashboard' };
  const path = window.location.pathname;
  const targetMatch = path.match(/^\/targets\/([^/]+)$/);
  if (targetMatch?.[1]) {
    return { view: 'target_detail', targetId: decodeURIComponent(targetMatch[1]) };
  }
  if (path === '/add') return { view: 'add_person' };
  if (path === '/follow-ups') return { view: 'follow_ups' };
  if (path === '/integrations') return { view: 'system' };
  return { view: 'dashboard' };
}

function routeToPath(route: AppRoute): string {
  switch (route.view) {
    case 'target_detail':
      return `/targets/${encodeURIComponent(route.targetId)}`;
    case 'add_person':
      return '/add';
    case 'follow_ups':
      return '/follow-ups';
    case 'system':
      return '/integrations';
    case 'dashboard':
    default:
      return '/';
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [items, setItems] = useState<TargetListItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [health, setHealth] = useState<HealthStatus>({
    ok: false,
    supabaseConfigured: false,
    makeWebhookConfigured: false,
    makeResearchUrlConfigured: false,
  });

  const [detail, setDetail] = useState<TargetDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    const nextPath = routeToPath(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      const parsed = await readSafeApiResponse<HealthStatus>(res);
      if (parsed.ok && parsed.data) {
        setHealth(parsed.data);
        setSupabaseConfigured(parsed.data.supabaseConfigured);
      }
    } catch {
      // ignore transient startup check
    }
  }, []);

  const fetchTargets = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch('/api/targets');
      const parsed = await readSafeApiResponse<{
        targets?: TargetListItem[];
        supabaseConfigured?: boolean;
      }>(res);
      if (!parsed.ok || !parsed.data) {
        setListError(parsed.errorMessage || 'Failed to load targets from Supabase.');
        return;
      }
      if (typeof parsed.data.supabaseConfigured === 'boolean') {
        setSupabaseConfigured(parsed.data.supabaseConfigured);
      }
      setItems(parsed.data.targets ?? []);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Network error loading targets.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchDetail = useCallback(async (targetId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/targets/${encodeURIComponent(targetId)}`);
      const parsed = await readSafeApiResponse<TargetDetailResponse>(res);
      if (!parsed.ok || !parsed.data) {
        setDetailError(parsed.errorMessage || 'Failed to load target details.');
        setDetail(null);
        return;
      }
      setDetail(parsed.data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Network error loading target details.');
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
    void fetchTargets();
  }, [fetchHealth, fetchTargets]);

  useEffect(() => {
    if (route.view === 'target_detail') {
      void fetchDetail(route.targetId);
    }
  }, [route, fetchDetail]);

  const followUpCount = useMemo(
    () => items.filter((i) => i.target.status === 'follow_up_ready_for_review').length,
    [items]
  );

  const handleResearchComplete = async (targetId: string) => {
    await fetchTargets();
    navigate({ view: 'target_detail', targetId });
  };

  const handleSaveDraftEdit = async (draft: NormalizedDraft, newBody: string) => {
    const res = await fetch(`/api/drafts/${encodeURIComponent(draft.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: newBody,
        target_id: draft.target_id,
        draft_type: draft.draft_type,
      }),
    });
    const parsed = await readSafeApiResponse<{ draft?: NormalizedDraft }>(res);
    if (!parsed.ok || !parsed.data?.draft) {
      throw new Error(parsed.errorMessage || 'Failed to save draft changes to Supabase.');
    }

    await fetchTargets();
    if (route.view === 'target_detail' && route.targetId === draft.target_id) {
      await fetchDetail(draft.target_id);
    }
  };

  const handleMarkSent = async () => {
    if (route.view !== 'target_detail') return;
    const targetId = route.targetId;
    const res = await fetch(`/api/targets/${encodeURIComponent(targetId)}/mark-sent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmed: true }),
    });
    const parsed = await readSafeApiResponse<Record<string, unknown>>(res);
    if (!parsed.ok) {
      throw new Error(parsed.errorMessage || 'Failed to mark first message as sent.');
    }
    await Promise.all([fetchTargets(), fetchDetail(targetId)]);
  };

  const handleMarkFollowUpSent = async (targetId: string) => {
    const res = await fetch(`/api/targets/${encodeURIComponent(targetId)}/mark-follow-up-sent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmed: true }),
    });
    const parsed = await readSafeApiResponse<Record<string, unknown>>(res);
    if (!parsed.ok) {
      throw new Error(parsed.errorMessage || 'Failed to mark follow-up as sent.');
    }
    await fetchTargets();
    if (route.view === 'target_detail' && route.targetId === targetId) {
      await fetchDetail(targetId);
    }
  };

  const handleGenerateDrafts = async (targetId: string) => {
    const res = await fetch(`/api/targets/${encodeURIComponent(targetId)}/generate-drafts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const parsed = await readSafeApiResponse<{ detail?: TargetDetailResponse }>(res);
    if (!parsed.ok) {
      throw new Error(parsed.errorMessage || 'Failed to generate source-backed drafts.');
    }

    await Promise.all([fetchTargets(), fetchDetail(targetId)]);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar route={route} followUpCount={followUpCount} onNavigate={navigate} />

      <main className="mx-auto max-w-[1440px] px-6 py-8">
        {(route.view === 'dashboard' || route.view === 'follow_ups') && (
          <DashboardView
            items={items}
            loading={loadingList}
            error={listError}
            supabaseConfigured={supabaseConfigured}
            onlyFollowUps={route.view === 'follow_ups'}
            onOpenTarget={(targetId) => navigate({ view: 'target_detail', targetId })}
            onAddPerson={() => navigate({ view: 'add_person' })}
            onResearchComplete={handleResearchComplete}
            onSaveDraftEdit={handleSaveDraftEdit}
            onMarkFollowUpSent={handleMarkFollowUpSent}
            onRefresh={fetchTargets}
          />
        )}

        {route.view === 'add_person' && (
          <AddPersonForm
            onResearchComplete={handleResearchComplete}
            onCancel={() => navigate({ view: 'dashboard' })}
          />
        )}

        {route.view === 'system' && <SystemCheckView health={health} />}

        {route.view === 'target_detail' && (
          <>
            {loadingDetail && !detail ? (
              <div className="mx-auto max-w-5xl rounded-lg border border-slate-200 bg-white p-8 space-y-4">
                <div className="h-7 w-56 rounded bg-slate-100 animate-pulse" />
                <div className="h-4 w-72 rounded bg-slate-100 animate-pulse" />
                <div className="h-40 rounded bg-slate-100 animate-pulse" />
              </div>
            ) : detailError ? (
              <div className="mx-auto max-w-3xl rounded-lg border border-red-200 bg-white p-8 space-y-4">
                <h1 className="text-lg font-semibold text-slate-900">Unable to Load Person</h1>
                <p className="text-sm text-red-700">{detailError}</p>
                <button
                  type="button"
                  onClick={() => navigate({ view: 'dashboard' })}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Return to Dashboard
                </button>
              </div>
            ) : detail ? (
              <PersonDetailView
                detail={detail}
                onBack={() => navigate({ view: 'dashboard' })}
                onSaveDraftEdit={handleSaveDraftEdit}
                onGenerateDrafts={() => handleGenerateDrafts(detail.target.id)}
                onMarkSent={handleMarkSent}
                onMarkFollowUpSent={() => handleMarkFollowUpSent(detail.target.id)}
              />
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
