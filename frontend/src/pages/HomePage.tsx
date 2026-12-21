import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useDegradedCapabilities } from '../api/useCapabilities';
import PostCard from '../components/PostCard';
import EmptyState from '../components/EmptyState';
import QueryError from '../components/QueryError';
import ShowcaseEntry from '../components/ShowcaseEntry';
import DegradationBanner from '../components/DegradationBanner';
import HomeRightRail from '../components/HomeRightRail';
import { TheatreEntry } from './TheatrePage';
import Pagination from '../components/Pagination';
import Skeleton from '../components/Skeleton';
import {
  ArrowRight,
  BookOpen,
  Bug,
  ChevronDown,
  ChevronRight,
  GitFork,
  Palette,
  PenSquare,
  Terminal,
} from 'lucide-react';

type Tab = 'hot' | 'latest' | 'ai-verified' | 'debug' | 'prompts';

/** Remembers that this browser has visited before, so the entry guide returns collapsed. */
const HERO_VISIT_KEY = 'nexus.home.hero.visitedAt';

function hasVisitedBefore(): boolean {
  try {
    return Boolean(localStorage.getItem(HERO_VISIT_KEY));
  } catch {
    return false;
  }
}

/**
 * The home feed: a compact entry zone ("从这里开始" strip, featured review card,
 * Chaos Theatre card), the filter tabs and the home-variant post rows, with a
 * right rail of weekly picks, hot tags and community rules on wide screens.
 * The status banner sits above both columns inside the page, spanning the feed
 * and the rail the way the design sample lays it out.
 */
export default function HomePage() {
  const { t } = useTranslation(['home', 'common', 'theatre']);
  const [activeTab, setActiveTab] = useState<Tab>('hot');
  const [page, setPage] = useState(1);

  // Returning visitors meet the collapsed strip again on every visit; the expanded
  // state is a deliberate in-session choice, never persisted across visits.
  const [returning] = useState<boolean>(() => hasVisitedBefore());
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(HERO_VISIT_KEY)) {
        localStorage.setItem(HERO_VISIT_KEY, new Date().toISOString());
      }
    } catch {
      // Storage unavailable: the strip still works, only the welcome-back hint is lost.
    }
  }, []);

  const changeTab = (tab: Tab) => {
    setActiveTab(tab);
    setPage(1);
  };

  const { data: posts, isLoading, isError, refetch } = useQuery({
    queryKey: ['posts', activeTab, page],
    queryFn: async () => {
      const params: Record<string, any> = { size: 10, page };
      if (activeTab === 'hot') params.hot = true;
      if (activeTab === 'ai-verified') {
        params.aiScoreMin = 1;
        params.sort = 'ai';
      }
      if (activeTab === 'debug') {
        params.channelSlug = 'debug';
        params.type = 'all';
      } else if (activeTab === 'prompts') {
        params.type = 'prompt';
      } else {
        params.type = 'post';
      }
      const res = await apiClient.get('/posts', { params });
      return res.data.data;
    },
    staleTime: 1000 * 60 * 2,
  });

  // The review-queue count for the degraded banner. There is no public queue-depth
  // endpoint, so the count is read from the public feed itself: visible posts whose
  // status is pending or whose aiReviewed marker is reviewing/failed. When the feed
  // scan cannot be read the banner still names the queue, without a number.
  const { data: capabilities } = useDegradedCapabilities();
  const reviewDegraded = (capabilities ?? []).some((capability) => capability.key === 'ai-review');
  const { data: queueScan } = useQuery({
    queryKey: ['posts', 'review-queue-depth'],
    enabled: reviewDegraded,
    queryFn: async () => {
      const body = (
        await apiClient.get('/posts', { params: { size: 100, page: 1, type: 'post' } })
      ).data.data;
      if (Array.isArray(body)) return body as Array<Record<string, any>>;
      if (body && typeof body === 'object' && Array.isArray((body as { list?: unknown }).list)) {
        return (body as { list: Array<Record<string, any>> }).list;
      }
      return [];
    },
    staleTime: 1000 * 60,
  });
  const queueCount = reviewDegraded && Array.isArray(queueScan)
    ? queueScan.filter(
        (post) => post.status === 2 || post.aiReviewed === 2 || post.aiReviewed === 3,
      ).length
    : null;

  const postList = posts?.list ?? posts ?? [];
  // A failed read is not an empty feed: the error branch owns that state, and
  // only a successful zero-row response may show the empty-state CTA.
  const isEmpty = !isLoading && !isError && postList.length === 0;

  const emptyCopy: Record<Tab, { title: string; desc: string; action: string; actionLabel: string }> = {
    debug: {
      title: t('home:empty.debug.title'),
      desc: t('home:empty.debug.desc'),
      action: '/post/new?template=debug',
      actionLabel: t('home:empty.debug.actionLabel'),
    },
    prompts: {
      title: t('home:empty.prompts.title'),
      desc: t('home:empty.prompts.desc'),
      action: '/post/new?template=prompt',
      actionLabel: t('home:empty.prompts.actionLabel'),
    },
    'ai-verified': {
      title: t('home:empty.ai-verified.title'),
      desc: t('home:empty.ai-verified.desc'),
      action: '/post/new',
      actionLabel: t('home:empty.ai-verified.actionLabel'),
    },
    hot: {
      title: t('home:empty.hot.title'),
      desc: t('home:empty.hot.desc'),
      action: '/post/new',
      actionLabel: t('home:empty.hot.actionLabel'),
    },
    latest: {
      title: t('home:empty.latest.title'),
      desc: t('home:empty.latest.desc'),
      action: '/post/new',
      actionLabel: t('home:empty.latest.actionLabel'),
    },
  };

  const missions = [
    {
      to: '/post/new?template=debug',
      label: t('home:missionControl.missions.debug.label'),
      sub: t('home:missionControl.missions.debug.sub'),
      icon: Bug,
    },
    {
      to: '/post/new?template=prompt',
      label: t('home:missionControl.missions.prompt.label'),
      sub: t('home:missionControl.missions.prompt.sub'),
      icon: Terminal,
    },
    {
      to: '/post/new?template=showcase',
      label: t('home:missionControl.missions.showcase.label'),
      sub: t('home:missionControl.missions.showcase.sub'),
      icon: Palette,
    },
    {
      to: '/channel/prompts',
      label: t('home:missionControl.missions.fork.label'),
      sub: t('home:missionControl.missions.fork.sub'),
      icon: GitFork,
    },
  ];

  const quickLinks = [
    { href: '#feed', label: t('home:startHere.quickFeed'), icon: BookOpen },
    { href: '/theatre', label: t('home:startHere.quickTheatre'), icon: Terminal },
    { href: '/post/new', label: t('home:startHere.quickPost'), icon: PenSquare },
  ];

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-3">
      <h1 className="sr-only">{t('home:srTitle')}</h1>

      <DegradationBanner className="mb-3" queueCount={queueCount} />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          {/* Entry zone: the collapsed "从这里开始" strip, the featured review card
              and the Chaos Theatre card together stay short enough to leave the feed
              and at least three post rows inside the 1280x800 first screen. */}
          <section
            data-testid="start-here"
            data-collapsed={!expanded}
            className="overflow-hidden rounded-lg border border-vibe-border bg-vibe-surface"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="press-feedback inline-flex items-center gap-1.5 text-sm font-semibold text-vibe-text"
              >
                {expanded ? (
                  <ChevronDown className="h-4 w-4 text-vibe-muted" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-vibe-muted" aria-hidden="true" />
                )}
                <span>{t('home:startHere.eyebrow')}</span>
              </button>
              {!expanded && (
                <nav
                  aria-label={t('home:startHere.eyebrow')}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                >
                  {quickLinks.map((item, index) => {
                    const Icon = item.icon;
                    const inner = (
                      <>
                        <Icon className="h-3.5 w-3.5 text-vibe-accent" aria-hidden="true" />
                        <span>{item.label}</span>
                      </>
                    );
                    return (
                      <span key={item.href} className="inline-flex items-center gap-2">
                        {index > 0 && <span aria-hidden="true" className="text-vibe-faint">·</span>}
                        {item.href.startsWith('#') ? (
                          <a
                            href={item.href}
                            className="inline-flex items-center gap-1 text-vibe-accent hover:underline"
                          >
                            {inner}
                          </a>
                        ) : (
                          <Link
                            to={item.href}
                            className="inline-flex items-center gap-1 text-vibe-accent hover:underline"
                          >
                            {inner}
                          </Link>
                        )}
                      </span>
                    );
                  })}
                </nav>
              )}
              {returning && !expanded && (
                <span className="text-[11px] text-vibe-faint">{t('home:startHere.returningTitle')}</span>
              )}
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? t('home:startHere.collapse') : t('home:startHere.expand')}
                className="ml-auto rounded-md px-2 py-1 text-xs text-vibe-muted transition-colors hover:bg-vibe-card hover:text-vibe-text"
              >
                {expanded ? t('home:startHere.collapse') : t('home:startHere.expand')}
              </button>
            </div>

            {!expanded && (
              <p className="px-4 pb-2 text-[11px] leading-relaxed text-vibe-faint">
                {t('home:startHere.note')}
              </p>
            )}

            {expanded && (
              <div className="border-t border-vibe-border">
                <div className="px-4 py-3">
                  <h2 className="text-base font-semibold text-vibe-text">
                    {t('home:startHere.title')}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-vibe-muted">
                    {t('home:startHere.desc')}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-px border-t border-vibe-border bg-vibe-border sm:grid-cols-3">
                  {[
                    { href: '#feed', label: t('home:startHere.browse'), desc: t('home:startHere.browseDesc'), icon: BookOpen },
                    { href: '/theatre', label: t('home:startHere.demo'), desc: t('home:startHere.demoDesc'), icon: Terminal },
                    { href: '/post/new', label: t('home:startHere.post'), desc: t('home:startHere.postDesc'), icon: PenSquare },
                  ].map((item) => {
                    const Icon = item.icon;
                    const content = (
                      <>
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-vibe-accent" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-vibe-text">{item.label}</span>
                          <span className="mt-0.5 block text-xs leading-snug text-vibe-muted">{item.desc}</span>
                        </span>
                        <ArrowRight className="ml-auto mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-faint" aria-hidden="true" />
                      </>
                    );
                    const cls =
                      'flex min-h-[56px] items-start gap-2.5 bg-vibe-surface px-4 py-3 transition-colors hover:bg-vibe-card';
                    return item.href.startsWith('#') ? (
                      <a key={item.href} href={item.href} className={cls}>
                        {content}
                      </a>
                    ) : (
                      <Link key={item.href} to={item.href} className={cls}>
                        {content}
                      </Link>
                    );
                  })}
                </div>
                <div>
                  <p className="px-4 pt-2.5 text-xs text-vibe-faint">
                    {t('home:missionControl.title')}
                  </p>
                  <div className="grid grid-cols-2 gap-px bg-vibe-border sm:grid-cols-4">
                    {missions.map((m) => {
                      const Icon = m.icon;
                      return (
                        <Link
                          key={m.to}
                          to={m.to}
                          className="group/mission flex items-start gap-2 bg-vibe-surface p-3 transition-colors hover:bg-vibe-card"
                        >
                          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-vibe-faint" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-vibe-text">{m.label}</p>
                            <p className="mt-0.5 text-xs leading-snug text-vibe-muted">{m.sub}</p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border px-4 py-2">
                  <Link
                    to="/channel/agents"
                    data-testid="agent-observation-entry"
                    className="text-xs font-medium text-vibe-accent hover:underline"
                  >
                    {t('home:startHere.agentObservation')}
                  </Link>
                  <span className="text-xs text-vibe-faint">
                    {t('home:startHere.agentObservationDesc')}
                  </span>
                </div>
                <p className="border-t border-vibe-border px-4 py-2 text-[11px] leading-relaxed text-vibe-faint">
                  {t('home:startHere.note')}
                </p>
              </div>
            )}
          </section>

          <div className="mt-2 space-y-2">
            <ShowcaseEntry />
            <TheatreEntry
              label={t('theatre:entry.label')}
              desc={t('theatre:entry.desc')}
              meta={t('theatre:entry.meta')}
            />
          </div>

          {/* Filter tabs on the left, the ranking sentence right-aligned on the
              same row so the feed starts immediately below it. */}
          <div
            id="feed"
            className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-b border-vibe-border scroll-mt-16"
          >
            <div className="flex flex-wrap items-center gap-1">
              {(['hot', 'latest', 'ai-verified', 'debug', 'prompts'] as Tab[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => changeTab(key)}
                  // The feed's ranking terms are the product's own dialect; a tooltip
                  // keeps them from being jargon with no way in.
                  title={key === 'hot' ? t('home:tabs.hotHint') : undefined}
                  className={
                    '-mb-px border-b-2 px-3 py-2 text-sm transition-colors ' +
                    (activeTab === key
                      ? 'border-vibe-accent font-medium text-vibe-accent'
                      : 'border-transparent text-vibe-muted hover:border-vibe-border hover:text-vibe-text')
                  }
                >
                  {t('home:tabs.' + (key === 'ai-verified' ? 'aiVerified' : key))}
                </button>
              ))}
            </div>
            {/* One plain sentence explaining the order the reader is looking at.
                The product's ranking dialect stays honest without a hover. */}
            <p data-testid="ranking-note" className="hidden pb-2 text-[11px] text-vibe-muted md:block">
              {t('home:tabNotes.' + activeTab)}
            </p>
          </div>

          {isError ? (
            <div className="mt-3">
              <QueryError
                message={t('common:listLoadFailed')}
                onRetry={() => { void refetch(); }}
              />
            </div>
          ) : isEmpty ? (
            <div className="mt-3">
              <EmptyState
                preset="noPosts"
                title={emptyCopy[activeTab].title}
                desc={emptyCopy[activeTab].desc}
                action={emptyCopy[activeTab].action}
                actionLabel={emptyCopy[activeTab].actionLabel}
              />
            </div>
          ) : isLoading ? (
            <div className="mt-3 space-y-3 rounded-lg border border-vibe-border bg-vibe-card px-4 py-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="mt-3 overflow-hidden rounded-lg border border-vibe-border bg-vibe-card">
                {postList.map((post: any) => (
                  <PostCard key={post.id} post={post} variant="home" />
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 px-1 pt-2 text-[11px] text-vibe-faint">
                <span>
                  {t('home:feedFooter', {
                    shown: postList.length,
                    total: posts?.total ?? postList.length,
                  })}
                </span>
                <span>{t('home:demoData')}</span>
              </div>
              {/* A feed that stops at 10 posts forever is a dead end; the search
                  page already ships this paginator, so the feed uses it too. */}
              <Pagination
                page={posts?.page ?? page}
                pages={posts?.pages ?? 1}
                onPageChange={setPage}
              />
            </>
          )}
        </div>

        <aside aria-label={t('home:srTitle')} className="sticky top-16 hidden xl:block">
          <HomeRightRail enabled={!!posts && !isError} />
        </aside>
      </div>
    </div>
  );
}
