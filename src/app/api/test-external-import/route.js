import { NextResponse } from 'next/server';
import { SUPPORTED_EXTENSIONS } from '@/lib/constants.js';
import { validateSafeExternalUrl } from '@/lib/ssrf.js';
import { getPublicBaseUrl } from '@/lib/storage.js';

const FETCH_TIMEOUT_MS = 8000;

export async function POST(req) {
  try {
    const { url } = await req.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ success: false, error: 'URL is required' }, { status: 400 });
    }

    const allowOrigin = getPublicBaseUrl(req);
    const safety = await validateSafeExternalUrl(url, { allowOrigin });
    if (!safety.safe) {
      return NextResponse.json(
        {
          success: false,
          step: 'url_security_check',
          error: safety.error,
        },
        { status: 400 }
      );
    }

    const parsedUrl = safety.parsed;

    // Step 1: Validate file extension
    const pathname = parsedUrl.pathname;
    const matchExt = pathname.match(/\.([a-z0-9]+)$/i);
    const ext = matchExt ? `.${matchExt[1].toLowerCase()}` : '';

    if (!ext || !SUPPORTED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({
        success: false,
        step: 'extension_validation',
        error: `Extension validation failed: "${ext || 'none'}" is not a supported format. Supported: ${SUPPORTED_EXTENSIONS.join(', ')}`,
      });
    }

    // Step 2: Fetch headers (simulate external server fetching media)
    const startTime = Date.now();
    let headRes;
    try {
      headRes = await fetch(parsedUrl.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'ExternalTranscriptionEngine/1.0 (Speech-to-Text Importer)',
        },
      });
    } catch (err) {
      return NextResponse.json({
        success: false,
        step: 'network_fetch',
        error: `Could not connect to URL: ${err?.name === 'TimeoutError' ? 'Request timed out' : 'Connection failed'}`,
      });
    }

    // Safely validate a single redirect hop (e.g. /api/media/file -> Supabase CDN)
    let targetUrl = parsedUrl.toString();
    if (headRes.status >= 300 && headRes.status < 400) {
      const location = headRes.headers.get('location');
      if (!location) {
        return NextResponse.json({
          success: false,
          step: 'http_status_check',
          error: `Server returned redirect HTTP ${headRes.status} without a Location header.`,
        });
      }
      const resolvedRedirect = new URL(location, parsedUrl).toString();
      const redirectSafety = await validateSafeExternalUrl(resolvedRedirect, { allowOrigin });
      if (!redirectSafety.safe) {
        return NextResponse.json(
          {
            success: false,
            step: 'url_security_check',
            error: `Blocked unsafe redirect target: ${redirectSafety.error}`,
          },
          { status: 400 }
        );
      }
      targetUrl = resolvedRedirect;
      headRes = await fetch(targetUrl, {
        method: 'HEAD',
        redirect: 'error',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'ExternalTranscriptionEngine/1.0 (Speech-to-Text Importer)',
        },
      });
    }

    if (!headRes.ok && headRes.status !== 405) {
      return NextResponse.json({
        success: false,
        step: 'http_status_check',
        error: `External server returned HTTP ${headRes.status} ${headRes.statusText}`,
      });
    }

    // Step 3: Fetch initial bytes to verify media stream and content-type
    const getRes = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'ExternalTranscriptionEngine/1.0 (Speech-to-Text Importer)',
        Range: 'bytes=0-1024',
      },
    });

    const durationMs = Date.now() - startTime;
    const contentType = getRes.headers.get('content-type') || headRes.headers.get('content-type') || 'unknown';
    const contentLength = headRes.headers.get('content-length') || getRes.headers.get('content-length') || 'unknown';
    const acceptRanges = getRes.headers.get('accept-ranges') || headRes.headers.get('accept-ranges') || 'none';
    const cors = getRes.headers.get('access-control-allow-origin') || headRes.headers.get('access-control-allow-origin') || 'none';

    const arrayBuffer = await getRes.arrayBuffer();
    const bytesReceived = arrayBuffer.byteLength;

    if (bytesReceived === 0) {
      return NextResponse.json({
        success: false,
        step: 'stream_read',
        error: 'Media URL responded but returned 0 bytes payload.',
      });
    }

    return NextResponse.json({
      success: true,
      url,
      analysis: {
        fileExtension: ext,
        contentType,
        contentLength: contentLength !== 'unknown' ? parseInt(contentLength, 10) : bytesReceived,
        acceptRanges,
        corsOrigin: cors,
        fetchDurationMs: durationMs,
        bytesSampled: bytesReceived,
        status: getRes.status,
      },
      transcriptionSimulation: {
        jobId: `asr_${Math.random().toString(36).substring(2, 10)}`,
        status: 'queued_for_transcription',
        message: `Successfully validated and imported "${pathname.split('/').pop()}". File queued into ASR transcription pipeline.`,
      },
    });
  } catch (error) {
    console.error('Import tester error:', error);
    return NextResponse.json(
      { success: false, error: 'External import test failed' },
      { status: 500 }
    );
  }
}
