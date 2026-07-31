import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Public list of active categories, used by dropdowns and library labels.
//   GET /api/categories  → { categories: Category[] }
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('categories')
    .select('slug,label,description,position,active')
    .eq('active', true)
    .order('position', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ categories: data ?? [] });
}
