'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { UserCard } from '@/components/social/user-card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Users, Calendar, Trophy, MessageSquare } from 'lucide-react';
import type { Profile } from '@/lib/types';

type TimeRange = 'week' | 'month' | 'all';

interface RankedUser {
  profile: Profile;
  /** Annotations in the selected window. Always present for week/month,
   *  mirrors `annotations_count` for the all-time tab. */
  recentCount: number;
}

const RANGE_DAYS: Record<Exclude<TimeRange, 'all'>, number> = {
  week: 7,
  month: 30,
};

const RANGE_LABEL: Record<TimeRange, string> = {
  week: '本周活跃',
  month: '本月活跃',
  all: '总排行',
};

const PAGE_SIZE = 30;

export default function ActiveUsersPage() {
  const { user } = useAuth();
  const [range, setRange] = useState<TimeRange>('week');
  const [ranked, setRanked] = useState<RankedUser[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (r: TimeRange) => {
      setLoading(true);
      const supabase = createClient();

      if (r === 'all') {
        // All-time leaderboard — profiles are public, ordered by annotations_count.
        const { data: profiles } = await supabase
          .from('profiles')
          .select('*')
          .gt('annotations_count', 0)
          .order('annotations_count', { ascending: false })
          .limit(PAGE_SIZE);

        const list = (profiles as Profile[] | null) ?? [];
        setRanked(
          list.map((profile) => ({
            profile,
            recentCount: profile.annotations_count,
          })),
        );
      } else {
        // Time-windowed leaderboard: pull public annotations in range,
        // tally by user_id, then fetch the top-N profiles.
        const since = new Date(
          Date.now() - RANGE_DAYS[r] * 24 * 60 * 60 * 1000,
        ).toISOString();

        const { data: rows } = await supabase
          .from('annotations')
          .select('user_id')
          .eq('visibility', 'public')
          .gte('created_at', since)
          .limit(5000);

        const counts = new Map<string, number>();
        for (const row of rows ?? []) {
          const uid = (row as { user_id: string }).user_id;
          counts.set(uid, (counts.get(uid) ?? 0) + 1);
        }

        const topIds = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, PAGE_SIZE)
          .map(([id, count]) => ({ id, count }));

        if (topIds.length === 0) {
          setRanked([]);
          setLoading(false);
          return;
        }

        const ids = topIds.map((t) => t.id);
        const { data: profiles } = await supabase
          .from('profiles')
          .select('*')
          .in('id', ids);

        const byId = new Map<string, number>(
          topIds.map((t) => [t.id, t.count]),
        );
        const list = ((profiles as Profile[] | null) ?? [])
          .map((profile) => ({
            profile,
            recentCount: byId.get(profile.id) ?? 0,
          }))
          .sort((a, b) => b.recentCount - a.recentCount);

        setRanked(list);
      }

      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    void Promise.resolve().then(() => load(range));
  }, [range, load]);

  // Fetch which of the listed users the current viewer is following, so the
  // UserCard's follow button renders in the correct initial state.
  useEffect(() => {
    if (!user || ranked.length === 0) {
      void Promise.resolve().then(() => setFollowingIds(new Set()));
      return;
    }
    const supabase = createClient();
    const ids = ranked.map((r) => r.profile.id);
    supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', user.id)
      .in('following_id', ids)
      .then(({ data }) => {
        setFollowingIds(new Set((data ?? []).map((d) => d.following_id)));
      });
  }, [user, ranked]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Users className="h-6 w-6 text-primary" />
          活跃用户
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          基于公开批注和文档贡献的读者排行 — 看看最近谁在认真阅读和分享
        </p>
      </div>

      <Tabs
        value={range}
        onValueChange={(v) => setRange(v as TimeRange)}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="week" className="gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            本周
          </TabsTrigger>
          <TabsTrigger value="month" className="gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            本月
          </TabsTrigger>
          <TabsTrigger value="all" className="gap-1.5">
            <Trophy className="h-3.5 w-3.5" />
            总排行
          </TabsTrigger>
        </TabsList>

        {(['week', 'month', 'all'] as TimeRange[]).map((r) => (
          <TabsContent key={r} value={r} className="mt-4">
            <ActiveList
              range={r}
              loading={loading}
              ranked={ranked}
              currentUserId={user?.id ?? null}
              followingIds={followingIds}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function ActiveList({
  range,
  loading,
  ranked,
  currentUserId,
  followingIds,
}: {
  range: TimeRange;
  loading: boolean;
  ranked: RankedUser[];
  currentUserId: string | null;
  followingIds: Set<string>;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
    );
  }

  if (ranked.length === 0) {
    const emptyHint =
      range === 'all'
        ? '系统里还没有任何公开批注 — 鼓励大家开始标注吧'
        : `最近 ${RANGE_DAYS[range]} 天还没有用户发布公开批注`;
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <MessageSquare className="h-14 w-14 text-muted-foreground/40 mb-4" />
        <h3 className="text-lg font-medium">还没有{RANGE_LABEL[range]}的用户</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-sm">{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        共 {ranked.length} 位 · 按{range === 'all' ? '总批注数' : '近期批注数'}降序
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {ranked.map((entry, idx) => (
          <div key={entry.profile.id} className="relative pt-3 pl-3">
            <div className="absolute left-0 top-0 z-10 flex items-center gap-1.5 rounded-br-lg rounded-tl-xl bg-primary/95 px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm">
              <span className="font-bold">#{idx + 1}</span>
              <span className="opacity-80">·</span>
              <span>{entry.recentCount} 批注</span>
            </div>
            <UserCard
              user={entry.profile}
              currentUserId={currentUserId}
              isFollowing={followingIds.has(entry.profile.id)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
