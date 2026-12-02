import { NextRequest, NextResponse } from 'next/server';
import { readImageWithVisionAI } from '@/lib/nvidia-service';
import { getStoredNvidiaKey } from '@/lib/session-crypto';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const imageDataUrl =
      typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const purpose =
      body?.purpose === 'handwritten-notes' ? 'handwritten-notes' : 'questions';
    const fileName = typeof body?.fileName === 'string' ? body.fileName : undefined;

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
        text: '',
        note: 'No Vision AI key configured; using local OCR.',
      });
    }

    const result = await readImageWithVisionAI({
      apiKey,
      imageDataUrl,
      purpose,
      fileName,
    });

    if (!result.ok) {
      return NextResponse.json({
        aiEnhanced: false,
        text: '',
        note: result.error.message,
      });
    }

    return NextResponse.json({
      aiEnhanced: true,
      text: result.text,
      modelUsed: result.modelUsed,
    });
  } catch {
    return NextResponse.json({
      aiEnhanced: false,
      text: '',
      note: 'Vision transcription failed; falling back to local OCR.',
    });
  }
}
