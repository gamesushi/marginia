import { NextResponse } from 'next/server';
import { readTagMeta } from '@/lib/tag-meta';
import { DIMENSIONS, mergeGroups } from '@/lib/tag-taxonomy';

// Public tag taxonomy: dimension definitions + tag→dimension groups,
// merged from persisted metadata (categories table) and built-in defaults.
//   GET /api/taxonomy → { dimensions, groups, meta }
export async function GET() {
  const meta = await readTagMeta();
  return NextResponse.json({
    dimensions: DIMENSIONS,
    groups: mergeGroups(meta),
    meta,
  });
}
