import { NextRequest, NextResponse } from 'next/server';
import { analyzeHandwritingCloneWithVisionAI } from '@/lib/nvidia-service';
import { getStoredNvidiaKey } from '@/lib/session-crypto';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const imageDataUrl =
      typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';

    if (!imageDataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { error: 'Valid image data URL is required.' },
        { status: 400 }
      );
    }

    const apiKey =
      process.env.NVIDIA_API_KEY?.trim() || (await getStoredNvidiaKey()) || '';
    if (!apiKey) {
      return NextResponse.json({
        aiEnhanced: false,
        hints: null,
      });
    }

    const result = await analyzeHandwritingCloneWithVisionAI({
      apiKey,
      imageDataUrl,
    });

    if (!result.ok) {
      return NextResponse.json({
        aiEnhanced: false,
        hints: null,
      });
    }

    return NextResponse.json({
      aiEnhanced: true,
      hints: result.hints,
      modelUsed: result.modelUsed,
    });
  } catch {
    return NextResponse.json({
      aiEnhanced: false,
      hints: null,
    });
  }
}
