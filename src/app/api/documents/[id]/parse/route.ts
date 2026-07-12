import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { simpleHash } from '@/lib/parsers/unified-parser';
import type { ParsedDocument } from '@/lib/types';

const MAX_CHAPTERS = 2000;
const MAX_PARAGRAPHS = 50000;
const INSERT_BATCH_SIZE = 500;

function validateParsedDocument(body: unknown): ParsedDocument | null {
  if (!body || typeof body !== 'object') return null;
  const doc = body as ParsedDocument;
  if (!Array.isArray(doc.chapters) || doc.chapters.length === 0) return null;
  if (doc.chapters.length > MAX_CHAPTERS) return null;

  let paragraphCount = 0;
  for (const chapter of doc.chapters) {
    if (!chapter || !Array.isArray(chapter.paragraphs)) return null;
    for (const p of chapter.paragraphs) {
      if (!p || typeof p.content !== 'string') return null;
      paragraphCount++;
    }
  }
  if (paragraphCount === 0 || paragraphCount > MAX_PARAGRAPHS) return null;
  return doc;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('id, is_parsed')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (docError || !doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    if (doc.is_parsed) {
      return NextResponse.json({ error: 'Document already parsed' }, { status: 400 });
    }

    const parsed = validateParsedDocument(await request.json());
    if (!parsed) {
      return NextResponse.json({ error: 'Invalid parsed document payload' }, { status: 400 });
    }

    // Insert all chapters in one statement
    const chapterRecords = parsed.chapters.map((chapter, i) => ({
      document_id: id,
      order_index: i,
      title: chapter.title || '',
      paragraph_count: chapter.paragraphs.length,
    }));

    const { data: insertedChapters, error: chapterError } = await supabase
      .from('chapters')
      .insert(chapterRecords)
      .select('id, order_index');

    if (chapterError || !insertedChapters) {
      console.error('Chapter insert error:', chapterError);
      return NextResponse.json({ error: 'Failed to create chapters' }, { status: 500 });
    }

    const chapterIdByOrder = new Map(
      insertedChapters.map((c) => [c.order_index, c.id])
    );

    // Flatten paragraphs and insert in batches
    const paragraphRecords = parsed.chapters.flatMap((chapter, i) =>
      chapter.paragraphs.map((p, j) => ({
        chapter_id: chapterIdByOrder.get(i),
        document_id: id,
        order_index: j,
        content: p.content,
        content_hash: simpleHash(p.content),
        word_count: p.content.length,
      }))
    );

    for (let i = 0; i < paragraphRecords.length; i += INSERT_BATCH_SIZE) {
      const batch = paragraphRecords.slice(i, i + INSERT_BATCH_SIZE);
      const { error: paraError } = await supabase.from('paragraphs').insert(batch);
      if (paraError) {
        console.error('Paragraph insert error:', paraError);
        return NextResponse.json({ error: 'Failed to create paragraphs' }, { status: 500 });
      }
    }

    // Update document metadata from parsed content
    const { error: updateError } = await supabase
      .from('documents')
      .update({
        is_parsed: true,
        chapter_count: parsed.chapters.length,
        ...(parsed.author ? { author: parsed.author } : {}),
        ...(parsed.language ? { language: parsed.language } : {}),
        ...(parsed.description ? { description: parsed.description } : {}),
      })
      .eq('id', id);

    if (updateError) {
      console.error('Document update error:', updateError);
    }

    return NextResponse.json({
      success: true,
      chapters: parsed.chapters.length,
      paragraphs: paragraphRecords.length,
    });
  } catch (error) {
    console.error('Parse error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
