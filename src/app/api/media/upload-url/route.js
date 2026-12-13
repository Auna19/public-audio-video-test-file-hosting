import { NextResponse } from 'next/server';
import path from 'path';
import crypto from 'crypto';
import { getAuthenticatedAdmin } from '@/lib/auth.js';
import { validateMediaFile, sanitizeFilename } from '@/lib/validator.js';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase.js';
import { getPublicBaseUrl } from '@/lib/storage.js';

export const dynamic = 'force-dynamic';

/**
 * Generates a direct-to-Supabase signed upload URL so files larger than
 * Vercel's 4.5 MB serverless body limit can be uploaded directly from the browser.
 */
export async function POST(req) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json(
        { error: 'Unauthorized: Administrator access required.' },
        { status: 401 }
      );
    }

    if (!isSupabaseConfigured || !supabaseAdmin) {
      return NextResponse.json({ directUploadSupported: false });
    }

    const body = await req.json();
    const { fileName, fileSize, language = 'ha' } = body || {};

    const validation = validateMediaFile(fileName, Number(fileSize) || 0, null);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const ext = path.extname(fileName).toLowerCase();
    const baseClean = sanitizeFilename(fileName).replace(ext, '');
    const uniqueSuffix = crypto.randomBytes(4).toString('hex');
    const safeFilename = `${baseClean}_${uniqueSuffix}${ext}`;
    const cleanLangDir = String(language).toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'general';
    const storagePath = `${cleanLangDir}/${safeFilename}`;

    const { data, error } = await supabaseAdmin.storage
      .from('media-library')
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      console.error('Failed to create signed upload URL:', error);
      return NextResponse.json({ directUploadSupported: false });
    }

    const baseUrl = getPublicBaseUrl(req);
    return NextResponse.json({
      directUploadSupported: true,
      signedUrl: data.signedUrl,
      token: data.token,
      storagePath,
      publicUrl: `${baseUrl}/api/media/file/${storagePath}`,
      mediaType: validation.mediaType,
      fileExtension: validation.fileExtension,
      mimeType: validation.mimeType,
    });
  } catch (error) {
    console.error('Signed upload URL error:', error);
    return NextResponse.json({ error: 'Failed to prepare direct upload' }, { status: 500 });
  }
}
