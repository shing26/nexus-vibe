import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useAuthStore } from '../stores/authStore';
import PostCard from '../components/PostCard';
import EmptyState from '../components/EmptyState';
import QueryError from '../components/QueryError';
import ShowcaseEntry from '../components/ShowcaseEntry';
import FavoritesCard from '../components/FavoritesCard';
import CommunityRulesCard from '../components/CommunityRulesCard';
import { TheatreEntry } from './TheatrePage';
import Pagination from '../components/Pagination';
import Skeleton from '../components/Skeleton';
import { ArrowRight, BookOpen, GitFork, PenSquare, Terminal, Bug, Palette, Compass, ChevronDown, ChevronUp } from 'lucide-react';

type Tab = 'hot' | 'latest' | 'ai-verified' | 'debug' | 'prompts';

const HERO_VISIT_KEY = 'nexus.home.hero.visitedAt';

function readHeroVisited(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(HERO_VISIT_KEY);
  } catch {
    return false;
  }
}

/**
 * The home feed. Signed-in readers get one featured strip (a real, recorded
 * review), the tab row and the topic-row list — no channel grid, because the
 * sidebar is the single navigation surface for channels. Signed-out visitors
 * additionally see a short start-here path and a collapsed set of other entries.
 */
export default function HomePage() {
  const { t } = useTranslation(['home', 'common', 'theatre']);
  const [activeTab, setActiveTab] = useState<Tab>('hot');
  const [page, setPage] = useState(1);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  // First visit: the full start-here guide. Return visits: a compact bar with
  // an explicit expand control. The timestamp is local-only, like favorites.
  const [heroReturning, setHeroReturning] = useState<boolean>(() => readHeroVisited());
  const [heroExpanded, setHeroExpanded] = useState(false);

  useEffect(() => {
    try {
      if (typeof localStorage === 'undefined') return;
      if (!localStorage.getItem(HERO_VISIT_KEY)) {
        localStorage.setItem(HERO_VISIT_KEY, new Date().toISOString());
        setHeroReturning(false);
      }
    } catch {
      // Storage unavailable: the guide simply stays expanded.
    }
  }, []);

  const showFullHero = !heroReturning || heroExpanded;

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

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6">
      <h1 className="sr-only">{t('home:srTitle')}</h1>
      {!isAuthenticated && (
        <section
          data-testid="start-here"
          data-collapsed={showFullHero ? 'false' : 'true'}
          className="overflow-hidden rounded-lg border border-vibe-border bg-vibe-surface"
        >
          {showFullHero ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vibe-border px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-vibe-accent">{t('home:startHere.eyebrow')}</p>
                  <h2 className="mt-1 text-lg font-semibold text-vibe-text sm:text-xl">{t('home:startHere.title')}</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-vibe-muted">{t('home:startHere.desc')}</p>
                </div>
                {heroReturning && (
                  <button
                    type="button"
                    data-testid="hero-collapse"
                    onClick={() => setHeroExpanded(false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2.5 py-1 text-xs text-vibe-muted transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
                  >
                    {t('home:startHere.collapse')}
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-px bg-vibe-border sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { href: '#feed', label: t('home:startHere.browse'), desc: t('home:startHere.browseDesc'), icon: BookOpen },
                  { href: '/discover', label: t('home:startHere.discover'), desc: t('home:startHere.discoverDesc'), icon: Compass },
                  { href: '/theatre', label: t('home:startHere.demo'), desc: t('home:startHere.demoDesc'), icon: Terminal },
                  { href: '/post/new', label: t('home:startHere.post'), desc: t('home:startHere.postDesc'), icon: PenSquare },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      className="group/start flex min-h-[64px] items-start gap-2.5 bg-vibe-surface px-4 py-3 transition-colors hover:bg-vibe-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vibe-accent"
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-vibe-accent" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-vibe-text">{item.label}</span>
                        <span className="mt-0.5 block text-xs leading-snug text-vibe-muted">{item.desc}</span>
                      </span>
                      <ArrowRight className="ml-auto mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-faint transition-colors group-hover/start:text-vibe-text" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
              <p className="border-t border-vibe-border px-4 py-2 text-xs leading-relaxed text-vibe-faint">
                {t('home:startHere.note')}
              </p>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-vibe-accent">{t('home:startHere.returningEyebrow')}</p>
                <p className="mt-0.5 text-sm font-medium text-vibe-text">{t('home:startHere.returningTitle')}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-vibe-muted">{t('home:startHere.returningDesc')}</p>
              </div>
              <button
                type="button"
                data-testid="hero-expand"
                aria-expanded={false}
                onClick={() => setHeroExpanded(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2.5 py-1.5 text-xs font-medium text-vibe-text transition-colors hover:border-vibe-accent/40 hover:text-vibe-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
              >
                {t('home:startHere.expand')}
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* The remaining entry points are real community tasks, but they are not the
          first thing a visitor needs. They stay one summary away, with all four
          original destinations intact. */}
      {!isAuthenticated && (
        <details className="rounded-lg border border-vibe-border bg-vibe-surface">
          <summary className="cursor-pointer px-4 py-2.5 text-xs text-vibe-muted transition-colors hover:text-vibe-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vibe-accent">
            {t('home:missionControl.title')}
          </summary>
          <div className="grid grid-cols-2 divide-vibe-border border-t border-vibe-border sm:grid-cols-4 sm:divide-x">
            {missions.map((m) => {
              const Icon = m.icon;
              return (
                <Link
                  key={m.to}
                  to={m.to}
                  className="group/mission flex items-start gap-2.5 p-3.5 transition-colors hover:bg-vibe-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vibe-accent"
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-vibe-faint transition-colors group-hover/mission:text-vibe-text" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-vibe-text">{m.label}</p>
                    <p className="mt-0.5 text-xs leading-snug text-vibe-muted">{m.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </details>
      )}

      {/* The featured strip: one real, recorded review — the product's claim,
          one click away. It sits above the tabs so both signed-in and signed-out
          readers meet it first; the channel grid that used to live here is gone
          because the sidebar owns channel navigation. */}
      <ShowcaseEntry />

      {/* The Chaos Theatre: the signed-out visitor can watch the review pipeline
          fail and recover without an account, so the thesis is playable in one
          click. Signed-in readers keep the navbar; the link stays here too. */}
      <TheatreEntry label={t('theatre:entry.label')} desc={t('theatre:entry.desc')} />

      {/* Saved posts (this browser only) and the community rules — plain cards,
          zero network requests; the feed's error branch stays the only alert. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FavoritesCard />
        <CommunityRulesCard />
      </div>

      {/* Underline tabs — a bottom border per tab, the active one carries the
          text-color rail, nothing else moves. */}
      <div id="feed" className="flex flex-wrap items-center gap-1 border-b border-vibe-border scroll-mt-16">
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
                ? 'border-vibe-text font-medium text-vibe-text'
                : 'border-transparent text-vibe-muted hover:border-vibe-border hover:text-vibe-text')
            }
          >
            {t('home:tabs.' + (key === 'ai-verified' ? 'aiVerified' : key))}
          </button>
        ))}
      </div>

      {/* One plain sentence explaining the order the reader is looking at.
          The product's ranking dialect stays honest without a hover; this is
          the forum's version of "show your work" (observability-forum round). */}
      <p data-testid="ranking-note" className="mt-2 text-xs text-vibe-muted">
        {t('home:tabNotes.' + activeTab)}
      </p>

      {isError ? (
        <QueryError
          message={t('common:listLoadFailed')}
          onRetry={() => { void refetch(); }}
        />
      ) : isEmpty ? (
        <EmptyState
          preset="noPosts"
          title={emptyCopy[activeTab].title}
          desc={emptyCopy[activeTab].desc}
          action={emptyCopy[activeTab].action}
          actionLabel={emptyCopy[activeTab].actionLabel}
        />
      ) : isLoading ? (
        <div className="space-y-3 px-3 py-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div>
            {postList.map((post: any) => (
              <PostCard key={post.id} post={post} />
            ))}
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
  );
}
