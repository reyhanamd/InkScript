import { NextRequest, NextResponse } from 'next/server';
import { getStoredNvidiaKey } from '@/lib/session-crypto';
import { restyleHandwrittenNotes } from '@/lib/nvidia-service';
import { normalizeRestyledMarkdown } from '@/lib/restyler-utils';

const BEST_AI_MODEL = 'nvidia/nemotron-3.5-bolt-e4b';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
    const fileName =
      typeof body?.fileName === 'string' ? body.fileName : undefined;
    const mode =
      body?.mode === 'exact-preserve' ? 'exact-preserve' : 'clean-structure';

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: 'Please upload or paste handwritten assignment text first.' },
        { status: 400 }
      );
    }

    const fallbackClean = normalizeRestyledMarkdown(rawText);
    const apiKey =
      process.env.NVIDIA_API_KEY?.trim() || (await getStoredNvidiaKey());

    if (!apiKey) {
      return NextResponse.json({
        cleanedText: fallbackClean,
        aiEnhanced: false,
        note: 'Formatted locally (no server AI key configured).',
      });
    }

    const res = await restyleHandwrittenNotes({
      apiKey,
      model: BEST_AI_MODEL,
      rawText,
      fileName,
      mode,
    });

    if (!res.ok) {
      return NextResponse.json({
        cleanedText: fallbackClean,
        aiEnhanced: false,
        note: res.error.message,
      });
    }

    return NextResponse.json({
      cleanedText: normalizeRestyledMarkdown(res.text),
      aiEnhanced: true,
      modelUsed: res.modelUsed,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to process handwritten notes.' },
      { status: 500 }
    );
  }
}
