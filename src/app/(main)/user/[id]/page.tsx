'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/providers/auth-provider';
import { FollowButton } from '@/components/social/follow-button';
import { DocumentCard } from '@/components/documents/document-card';
import { AnnotationCard } from '@/components/annotations/annotation-card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Settings, MessageSquare, FileText, Bookmark } from 'lucide-react';
import type { Profile, Document, Annotation } from '@/lib/types';
import Link from 'next/link';

export default function UserProfilePage() {
  const params = useParams();
  const userId = params.id as string;
  const router = useRouter();
  const { user } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);

  const isOwnProfile = user?.id === userId;

  useEffect(() => {
    async function fetchProfile() {
      const supabase = createClient();

      // Fetch profile
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (prof) setProfile(prof as Profile);

      // Check follow status
      if (user && !isOwnProfile) {
        const { data: follow } = await supabase
          .from('follows')
          .select('follower_id')
          .eq('follower_id', user.id)
          .eq('following_id', userId)
          .single();

        setIsFollowing(!!follow);
      }

      // Fetch documents
      const { data: docs } = await supabase
        .from('documents')
        .select('*')
        .eq('user_id', userId)
        .eq('visibility', 'public')
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(20);

      setDocuments((docs || []) as Document[]);

      // Fetch annotations
      const { data: anns } = await supabase
        .from('annotations')
        .select('*, profile:profiles(*)')
        .eq('user_id', userId)
        .eq('visibility', 'public')
        .order('created_at', { ascending: false })
        .limit(20);

      setAnnotations((anns || []) as Annotation[]);
      setLoading(false);
    }

    fetchProfile();
  }, [userId, user, isOwnProfile]);

  // Delete an annotation from the user's "批注" tab (only shown to its owner
  // inside AnnotationCard). AnnotationCard's trash button calls onDelete?.(),
  // which is a no-op if we don't pass a handler.
  const handleDeleteAnnotation = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase.from('annotations').delete().eq('id', id);
    if (error) {
      console.error('Failed to delete annotation:', error);
      return;
    }
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
  };

  // Click a card in the user's "批注" tab to jump to where the annotation lives.
  const handleAnnotationClick = (ann: Annotation) => {
    if (ann.wiki_page?.wiki_spaces?.slug && ann.wiki_page?.slug) {
      router.push(
        `/wiki/${ann.wiki_page.wiki_spaces.slug}/${ann.wiki_page.slug}?annotation=${ann.id}`
      );
    } else if (ann.document_id) {
      router.push(`/document/${ann.document_id}?annotation=${ann.id}`);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-20 w-20 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="text-center py-20">
        <h2 className="text-xl font-medium">用户不存在</h2>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Profile header */}
      <div className="flex flex-col sm:flex-row items-start gap-5">
        <Avatar className="h-20 w-20 ring-2 ring-primary/30 ring-offset-2 ring-offset-background">
          <AvatarImage src={profile.avatar_url || ''} />
          <AvatarFallback className="text-2xl">
            {profile.display_name?.[0] || profile.username[0]}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold">
              {profile.display_name || profile.username}
            </h1>
            <span className="text-sm text-muted-foreground">
              @{profile.username}
            </span>
          </div>

          {profile.bio && (
            <p className="text-sm text-muted-foreground mt-2 max-w-md">
              {profile.bio}
            </p>
          )}

          {/* Stats */}
          <div className="flex items-center gap-5 mt-3">
            <div className="text-center">
              <span className="text-lg font-bold">{profile.followers_count}</span>
              <span className="text-xs text-muted-foreground ml-1">粉丝</span>
            </div>
            <div className="text-center">
              <span className="text-lg font-bold">{profile.following_count}</span>
              <span className="text-xs text-muted-foreground ml-1">关注</span>
            </div>
            <div className="text-center">
              <span className="text-lg font-bold">{profile.annotations_count}</span>
              <span className="text-xs text-muted-foreground ml-1">批注</span>
            </div>
            <div className="text-center">
              <span className="text-lg font-bold">{profile.documents_count}</span>
              <span className="text-xs text-muted-foreground ml-1">文档</span>
            </div>
          </div>

          {/* Action button */}
          <div className="mt-4">
            {isOwnProfile ? (
              <Link href="/settings">
                <Button variant="outline" size="sm">
                  <Settings className="h-4 w-4 mr-2" />
                  编辑资料
                </Button>
              </Link>
            ) : user ? (
              <FollowButton
                targetUserId={userId}
                currentUserId={user.id}
                initialIsFollowing={isFollowing}
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Content tabs */}
      <Tabs defaultValue="annotations" className="w-full">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="annotations" className="gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            批注 ({annotations.length})
          </TabsTrigger>
          <TabsTrigger value="documents" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            文档 ({documents.length})
          </TabsTrigger>
          <TabsTrigger value="collections" className="gap-1.5">
            <Bookmark className="h-3.5 w-3.5" />
            收藏
          </TabsTrigger>
        </TabsList>

        <TabsContent value="annotations" className="mt-4">
          {annotations.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-12">
              还没有公开的批注
            </p>
          ) : (
            <div className="space-y-3">
              {annotations.map((ann) => (
                <AnnotationCard
                  key={ann.id}
                  annotation={ann}
                  onClick={() => handleAnnotationClick(ann)}
                  onDelete={() => handleDeleteAnnotation(ann.id)}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="documents" className="mt-4">
          {documents.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-12">
              还没有公开的文档
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {documents.map((doc) => (
                <DocumentCard key={doc.id} document={doc} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="collections" className="mt-4">
          <p className="text-center text-sm text-muted-foreground py-12">
            收藏功能即将上线
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
