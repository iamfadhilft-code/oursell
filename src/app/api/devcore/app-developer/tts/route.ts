import { NextRequest, NextResponse } from 'next/server';
import { requireDevCoreSession } from '@/lib/auth/serverSession';

function splitTtsChunks(text: string, maxLen = 160): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > maxLen) {
    let sliceIdx = -1;
    // Prefer splitting at sentence or clause boundaries
    for (const sep of ['. ', '? ', '! ', '। ', '; ', ', ', ' ']) {
      const idx = remaining.lastIndexOf(sep, maxLen);
      if (idx > maxLen * 0.4) {
        sliceIdx = idx + sep.length;
        break;
      }
    }
    if (sliceIdx === -1) {
      sliceIdx = maxLen;
    }
    const part = remaining.slice(0, sliceIdx).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(sliceIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.slice(0, 6);
}

function mapVoiceLangToTl(lang: string): string {
  const raw = (lang || 'ml-IN').toLowerCase();
  if (raw.startsWith('ml')) return 'ml';
  if (raw.startsWith('ar')) return 'ar';
  return 'en';
}

export async function POST(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawText = typeof body.text === 'string' ? body.text : '';
    const lang = typeof body.lang === 'string' ? body.lang : 'ml-IN';

    const cleaned = rawText
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/[#*_>~]+/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);

    if (!cleaned) {
      return NextResponse.json({ success: false, error: 'Text is required.' }, { status: 400 });
    }

    const tl = mapVoiceLangToTl(lang);
    const chunks = splitTtsChunks(cleaned, 160);

    const buffers: Buffer[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
        tl
      )}&client=tw-ob&q=${encodeURIComponent(chunk)}`;

      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'audio/mpeg,*/*',
        },
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
      });

      if (!res.ok) {
        return NextResponse.json(
          { success: false, error: `Cloud TTS returned ${res.status}` },
          { status: 502 }
        );
      }
      const arrBuf = await res.arrayBuffer();
      if (arrBuf.byteLength > 0) {
        buffers.push(Buffer.from(arrBuf));
      }
    }

    if (buffers.length === 0) {
      return NextResponse.json({ success: false, error: 'Empty TTS audio.' }, { status: 502 });
    }

    const combined = Buffer.concat(buffers);
    return new NextResponse(new Uint8Array(combined), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(combined.byteLength),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to synthesize voice.' },
      { status: 500 }
    );
  }
}
