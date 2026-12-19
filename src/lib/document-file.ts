import { createClient } from '@/lib/supabase/client';

// Use the current session on every read. Never put a bearer token in file_url.
export async function downloadDocument(key: string) {
  if (!/^[a-f0-9-]{36}\/[a-zA-Z0-9_.-]+$/.test(key) || key.endsWith('/..') || key.endsWith('/.')) {
    throw new Error('文档路径无效，请检查存储迁移');
  }
  const { data, error } = await createClient().storage.from('documents').download(key);
  if (error || !data) throw new Error('无法读取文件或没有访问权限');
  return data;
}
