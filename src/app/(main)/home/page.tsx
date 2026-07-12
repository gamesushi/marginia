'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActivityFeedItem } from '@/components/social/activity-feed-item';
import { DocumentCard } from '@/components/documents/document-card';
import { AnnotationCard } from '@/components/annotations/annotation-card';
import { Skeleton } from '@/components/ui/skeleton';
import { Sparkles, TrendingUp, Clock } from 'lucide-react';
import type { Document, Annotation, ActivityFeed } from '@/lib/types';

export default function HomePage() {
  const { user } = useAuth();
  const [feeds, setFeeds] = useState<ActivityFeed[]>([]);
  const [hotAnnotations, setHotAnnotations] = useState<Annotation[]>([]);
  const [latestDocs, setLatestDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient();

      // Fetch activity feeds from followed users
      if (user) {
        const { data: following } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id);

        const followingIds = following?.map(f => f.following_id) || [];

        if (followingIds.length > 0) {
          const { data: feedData } = await supabase
            .from('activity_feeds')
            .select('*, profile:profiles(*)')
            .in('user_id', followingIds)
            .order('created_at', { ascending: false })
            .limit(20);

          setFeeds((feedData || []) as ActivityFeed[]);
        }
      }

      // Hot annotations
      const { data: hotAnns } = await supabase
        .from('annotations')
        .select('*, profile:profiles(*)')
        .eq('visibility', 'public')
        .order('likes_count', { ascending: false })
        .limit(10);

      setHotAnnotations((hotAnns || []) as Annotation[]);

      // Latest documents
      const { data: docs } = await supabase
        .from('documents')
        .select('*')
        .eq('visibility', 'public')
        .order('created_at', { ascending: false })
        .limit(12);

      setLatestDocs((docs || []) as Document[]);
      setLoading(false);
    }

    fetchData();
  }, [user]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">首页</h1>

      <Tabs defaultValue="following" className="w-full">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="following" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            关注动态
          </TabsTrigger>
          <TabsTrigger value="hot" className="gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" />
            热门批注
          </TabsTrigger>
          <TabsTrigger value="latest" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            最新
          </TabsTrigger>
        </TabsList>

        <TabsContent value="following" className="mt-4">
          {feeds.length === 0 ? (
            <div className="text-center py-12">
              <Sparkles className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
              <h3 className="text-lg font-medium mb-2">还没有动态</h3>
              <p className="text-sm text-muted-foreground">
                去发现页关注感兴趣的用户，这里会显示他们的批注和文档
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {feeds.map((feed) => (
                <ActivityFeedItem key={feed.id} activity={feed} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="hot" className="mt-4">
          <div className="space-y-3">
            {hotAnnotations.map((ann) => (
              <AnnotationCard
                key={ann.id}
                annotation={ann}
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="latest" className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {latestDocs.map((doc) => (
              <DocumentCard key={doc.id} document={doc} />
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
