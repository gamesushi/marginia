import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { convertKindleToEpub, CalibreNotInstalledError } from '@/lib/converters/kindle';
import { normalizeCategory } from '@/lib/categories';

// Two upload modes:
//  1) Multipart (legacy, used for Kindle AZW3/MOBI): the server receives the
//     raw file, converts it with Calibre (local only — Calibre isn't available
//     on Vercel), uploads to Storage, and inserts the document row.
//  2) JSON metadata (Vercel-friendly): the browser uploads the file directly to
//     Supabase Storage (bypassing Vercel's 4.5MB function body limit), then
//     sends just the metadata here so we can insert the document row.
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const contentType = request.headers.get('content-type') || '';

    // --- Mode 2: direct-to-Storage metadata ---
    if (!contentType.includes('multipart/form-data')) {
      const body = await request.json();
      const {
        fileName,
        fileUrl,
        title,
        description,
        visibility,
        folder,
        format,
        fileSize,
        category,
      } = body as {
        fileName?: string;
        fileUrl?: string;
        title?: string;
        description?: string;
        visibility?: string;
        folder?: string;
        format?: string;
        fileSize?: number;
        category?: string;
      };

      if (!fileName || !fileUrl || !format) {
        return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
      }
      // Defense in depth: the client already scoped the path to its own folder
      // via Storage RLS; reject anything that doesn't.
      if (!fileName.startsWith(`${user.id}/`)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const validFormats = ['epub', 'md', 'markdown', 'txt', 'pdf'];
      if (!validFormats.includes(format)) {
        return NextResponse.json({ error: 'Unsupported file format' }, { status: 400 });
      }
      // Normalize '.md' → 'markdown' to match the document_format enum.
      const dbFormat = format === 'md' ? 'markdown' : format;

      const isPublic = (visibility || 'public') === 'public';
      const { data: document, error: dbError } = await supabase
        .from('documents')
        .insert({
          user_id: user.id,
          title: title || fileName,
          description: description || '',
          format: dbFormat,
          visibility: visibility || 'public',
          folder: (folder || '').trim() || null,
          file_url: fileUrl,
          file_size: fileSize || 0,
          // Public submissions enter the review queue; everything else is
          // published immediately (private/unlisted aren't in the library).
          category: isPublic ? normalizeCategory(category) : null,
          ...(isPublic
            ? { status: 'pending_review', submitted_at: new Date().toISOString() }
            : {}),
          // PDFs skip the chapter/paragraph parse step — the PDF reader
          // renders straight from the stored file
          ...(format === 'pdf' ? { is_parsed: true } : {}),
        })
        .select()
        .single();

      if (dbError) {
        console.error('Database error:', dbError);
        return NextResponse.json({ error: 'Failed to create document' }, { status: 500 });
      }

      return NextResponse.json({ id: document.id, document });
    }

    // --- Mode 1: multipart (Kindle conversion, local only) ---
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const title = (formData.get('title') as string) || file.name;
    const description = (formData.get('description') as string) || '';
    const visibility = (formData.get('visibility') as string) || 'public';
    const folder = ((formData.get('folder') as string) || '').trim() || null;
    const category = (formData.get('category') as string) || undefined;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate file type
    let extension = file.name.split('.').pop()?.toLowerCase();
    const validFormats = ['epub', 'md', 'markdown', 'txt', 'pdf', 'azw3', 'mobi'];
    if (!extension || !validFormats.includes(extension)) {
      return NextResponse.json({ error: 'Unsupported file format' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    let fileBuffer: Uint8Array = new Uint8Array(arrayBuffer);

    // Kindle formats can't be parsed in the browser — convert to EPUB here
    // and store the EPUB so the rest of the pipeline is format-agnostic
    if (extension === 'azw3' || extension === 'mobi') {
      try {
        fileBuffer = await convertKindleToEpub(fileBuffer, extension);
        extension = 'epub';
      } catch (convError) {
        const message =
          convError instanceof CalibreNotInstalledError
            ? convError.message
            : convError instanceof Error
              ? convError.message
              : '电子书转换失败';
        return NextResponse.json({ error: message }, { status: 422 });
      }
    }

    const format = extension === 'md' || extension === 'markdown' ? 'markdown' : extension;

    // Upload to Supabase Storage (storage keys only allow a limited charset,
    // so never embed the original filename — it may contain CJK etc.)
    const fileName = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${extension}`;

    const contentTypes: Record<string, string> = {
      epub: 'application/epub+zip',
      pdf: 'application/pdf',
      md: 'text/markdown',
      markdown: 'text/markdown',
      txt: 'text/plain',
    };

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(fileName, fileBuffer, {
        contentType: contentTypes[extension] || file.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadError) {
      console.error('Upload error:', uploadError);
      return NextResponse.json({ error: 'Failed to upload file' }, { status: 500 });
    }

    // Get public URL
    const { data: urlData } = supabase.storage.from('documents').getPublicUrl(fileName);

    // Create document record
    const isPublic = visibility === 'public';
    const { data: document, error: dbError } = await supabase
      .from('documents')
      .insert({
        user_id: user.id,
        title,
        description,
        format,
        visibility,
        folder,
        file_url: urlData.publicUrl,
        file_size: fileBuffer.byteLength,
        category: isPublic ? normalizeCategory(category) : null,
        ...(isPublic
          ? { status: 'pending_review', submitted_at: new Date().toISOString() }
          : {}),
        // PDFs skip the chapter/paragraph parse step — the PDF reader
        // renders straight from the stored file
        ...(format === 'pdf' ? { is_parsed: true } : {}),
      })
      .select()
      .single();

    if (dbError) {
      console.error('Database error:', dbError);
      return NextResponse.json({ error: 'Failed to create document' }, { status: 500 });
    }

    // Document count is handled by database triggers

    return NextResponse.json({ id: document.id, document });
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
