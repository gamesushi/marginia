import { redirect } from 'next/navigation';

// Legacy route: category management has been replaced by tag management.
// The `categories` table and its APIs remain for the submission/review flow,
// but the admin UI now manages tags (documents.tags) at /admin/tags.
export default function LegacyCategoriesPage() {
  redirect('/admin/tags');
}
