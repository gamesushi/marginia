import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { convertKindleToEpub, CalibreNotInstalledError } from '@/lib/converters/kindle';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const title = formData.get('title') as string || file.name;
    const description = formData.get('description') as string || '';
    const visibility = formData.get('visibility') as string || 'public';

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

    const format = extension === 'markdown' ? 'markdown' : extension;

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
    const { data: urlData } = supabase.storage
      .from('documents')
      .getPublicUrl(fileName);

    // Create document record
    const { data: document, error: dbError } = await supabase
      .from('documents')
      .insert({
        user_id: user.id,
        title,
        description,
        format,
        visibility,
        file_url: urlData.publicUrl,
        file_size: fileBuffer.byteLength,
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
