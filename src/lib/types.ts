// ============================================================
// Marginia — TypeScript Type Definitions
// ============================================================

// ---- Database Enums ----
export type DocumentFormat = 'epub' | 'markdown' | 'txt' | 'pdf' | 'html';
// azw3/mobi are accepted at upload but converted server-side to epub,
// so they never appear as a stored DocumentFormat.
export type AnnotationLocatorType = 'text_offset' | 'pdf_rect' | 'wiki_text';
export type VisibilityType = 'public' | 'unlisted' | 'private';
// Public-submission review lifecycle:
//  published      → live in the public library
//  pending_review → submitted as public, awaiting moderator approval
//  rejected       → declined by a moderator
export type DocumentStatus = 'published' | 'pending_review' | 'rejected';
export type AnnotationVisibility = 'public' | 'followers' | 'private';
export type AnnotationType = 'highlight' | 'comment' | 'bookmark';
export type LikeableType = 'annotation' | 'reply' | 'document';
export type CollectableType = 'annotation' | 'document' | 'paragraph';
export type NotificationType =
  | 'follow'
  | 'annotation_reply'
  | 'annotation_like'
  | 'reply_like'
  | 'mention'
  | 'document_annotation';
export type ActivityType =
  | 'create_annotation'
  | 'upload_document'
  | 'like_annotation'
  | 'follow_user'
  | 'reply_annotation';

// Editable category taxonomy (backed by the `categories` table; replaces the
// hard-coded PUBLIC_CATEGORIES array so moderators can manage it from /admin).
export interface Category {
  slug: string;
  label: string;
  description: string;
  position: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

// ---- Core Models ----
export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string;
  website: string;
  followers_count: number;
  following_count: number;
  annotations_count: number;
  documents_count: number;
  /** True for users allowed to review public submissions. */
  is_moderator: boolean;
  /** True for AI-driven persona accounts (including Skill-simulated personas). */
  is_ai?: boolean;
  /** Persona / Skill metadata for AI accounts. */
  ai_metadata?: {
    role?: string;
    emoji?: string;
    color?: string;
    expertise?: string;
    display_name?: string;
    skill?: string;
    skill_source?: string;
    is_simulated_persona?: boolean;
    disclaimer?: string;
    [key: string]: unknown;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface Document {
  id: string;
  user_id: string;
  title: string;
  description: string;
  author: string;
  cover_url: string | null;
  file_url: string;
  /** Source folder for library grouping (e.g. 天涯神贴). Null = ungrouped. */
  folder: string | null;
  format: DocumentFormat;
  visibility: VisibilityType;
  file_size: number;
  chapter_count: number;
  annotation_count: number;
  reader_count: number;
  /** Total article opens (anonymous included); shown as 阅读. */
  view_count: number;
  is_parsed: boolean;
  language: string;
  tags: string[];
  /** Review lifecycle for public submissions. */
  status: DocumentStatus;
  /** Preset public-library category slug chosen at submission. */
  category: string | null;
  /** Moderator note: rejection reason or review remark. */
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  profile?: Profile;
}

export interface Chapter {
  id: string;
  document_id: string;
  order_index: number;
  title: string;
  paragraph_count: number;
  created_at: string;
}

export interface Paragraph {
  id: string;
  chapter_id: string;
  document_id: string;
  order_index: number;
  content: string;
  content_hash: string;
  word_count: number;
  annotation_count: number;
  created_at: string;
}

/** Language view mode for `:::lang` fenced blocks in the reader. */
export type LangMode = 'chs' | 'eng' | 'jpn' | 'both';

// Normalized rectangle: fractions (0–1) of the rendered PDF page size
export interface PdfRect {
  x: number;
  y: number;
  w: number;
  h: number;
  space: 'norm';
  /** Per-line rects of the original selection, for tighter highlights */
  rects?: Array<{ x: number; y: number; w: number; h: number }>;
}

export interface Annotation {
  id: string;
  user_id: string;
  document_id: string;
  paragraph_id: string | null;
  start_offset: number | null;
  end_offset: number | null;
  locator_type: AnnotationLocatorType;
  page_number: number | null;
  rect_json: PdfRect | null;
  pdf_text: string | null;
  wiki_page_id: string | null;
  // Joined field used for navigation from boards (discover/home/user)
  wiki_page?: { slug: string; wiki_spaces: { slug: string } } | null;
  highlighted_text: string;
  comment: string;
  /** Original-language (English) version of the comment, when available. */
  comment_en?: string | null;
  type: AnnotationType;
  visibility: AnnotationVisibility;
  color: string;
  likes_count: number;
  replies_count: number;
  /** Per-annotation view counter — bumped when a reader opens it via ?annotation=<id>. */
  views_count: number;
  created_at: string;
  updated_at: string;
  // Joined fields
  profile?: Profile;
  is_liked?: boolean;
  paragraph?: { chapter_id: string } | null;
}

export interface AnnotationReply {
  id: string;
  annotation_id: string;
  user_id: string;
  parent_reply_id: string | null;
  content: string;
  likes_count: number;
  created_at: string;
  updated_at: string;
  // Joined fields
  profile?: Profile;
}

export interface Follow {
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface Like {
  id: string;
  user_id: string;
  target_type: LikeableType;
  target_id: string;
  created_at: string;
}

export interface Collection {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_public: boolean;
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface CollectionItem {
  id: string;
  collection_id: string;
  item_type: CollectableType;
  item_id: string;
  note: string;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  actor_id: string;
  type: NotificationType;
  data: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
  // Joined fields
  actor?: Profile;
}

export interface ReadingProgress {
  id: string;
  user_id: string;
  document_id: string;
  chapter_id: string | null;
  paragraph_id: string | null;
  progress_percent: number;
  total_reading_time: number;
  last_read_at: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityFeed {
  id: string;
  user_id: string;
  type: ActivityType;
  data: Record<string, unknown>;
  created_at: string;
  // Joined fields
  profile?: Profile;
}

// ---- Wiki Models ----
export interface WikiSpace {
  id: string;
  slug: string;
  title: string;
  description: string;
  cover_url: string | null;
  owner_id: string | null;
  document_id: string | null;
  is_community: boolean;
  visibility: VisibilityType;
  parent_space_id: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  owner?: Profile;
  document?: Document;
  children?: WikiSpace[];
}

export interface WikiPage {
  id: string;
  space_id: string;
  parent_id: string | null;
  slug: string;
  title: string;
  body_markdown: string;
  current_revision_id: string | null;
  author_id: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  // Joined fields
  author?: Profile;
}

export interface WikiRevision {
  id: string;
  page_id: string;
  body_markdown: string;
  title: string;
  edited_by: string | null;
  summary: string;
  created_at: string;
  // Joined fields
  editor?: Profile;
}

// ---- Parser Types ----
export interface ParsedDocument {
  title: string;
  author: string;
  description: string;
  language: string;
  chapters: ParsedChapter[];
}

export interface ParsedChapter {
  title: string;
  order_index: number;
  paragraphs: ParsedParagraph[];
}

export interface ParsedParagraph {
  content: string;
  order_index: number;
}

// ---- Reader Types ----
export interface SelectionRange {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  text: string;
}
export interface TextSelection {
  /** One range per paragraph the selection covers (a drag across
   *  short paragraphs, e.g. bookhub docs, yields several). */
  ranges: SelectionRange[];
  selectedText: string;
  rect: DOMRect;
}

export interface ReaderSettings {
  fontSize: number;
  /** Reading surface follows the global theme's `accent` — no per-doc override. */
  lineHeight: number;
  fontFamily: string;
}
