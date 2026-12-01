import { NextRequest, NextResponse } from 'next/server';
import { getStoredNvidiaKey } from '@/lib/session-crypto';
import {
  generateSingleAnswer,
  streamSingleAnswer,
} from '@/lib/nvidia-service';
import {
  AnswerLengthPreset,
  AnswerStyle,
  QuestionItem,
} from '@/lib/types';

// Automatically select a fast, active, non-EOL academic reasoning model on the server
const BEST_AI_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

// Simple per-process sliding window rate limiter (max 45 requests/minute per client IP)
const rateMap = new Map<string, number[]>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateMap.get(clientKey) || []).filter(
    (t) => t > windowStart
  );
  if (timestamps.length >= 45) {
    rateMap.set(clientKey, timestamps);
    return true;
  }
  timestamps.push(now);
  rateMap.set(clientKey, timestamps);
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: 'Too many generation requests. Please wait a moment.' },
        { status: 429 }
      );
    }

    const apiKey =
      process.env.NVIDIA_API_KEY?.trim() || (await getStoredNvidiaKey());

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'AI answer generation is not configured on the server yet. Add your API key to the server .env file, or write and edit answers manually.',
          code: 'NO_API_KEY',
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const question = body?.question as QuestionItem | undefined;
    if (!question || !question.text || typeof question.text !== 'string') {
      return NextResponse.json(
        { error: 'Missing valid question data.' },
        { status: 400 }
      );
    }

    const subject =
      typeof body?.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : 'General';
    const language =
      typeof body?.language === 'string' && body.language.trim()
        ? body.language.trim()
        : 'English';
    const lengthPreset: AnswerLengthPreset =
      body?.lengthPreset === 'short' ||
      body?.lengthPreset === 'detailed' ||
      body?.lengthPreset === 'custom'
        ? body.lengthPreset
        : 'medium';
    const customWordCount =
      typeof body?.customWordCount === 'number' ? body.customWordCount : 150;
    const answerStyle: AnswerStyle =
      body?.answerStyle === 'simple' ||
      body?.answerStyle === 'point-wise' ||
      body?.answerStyle === 'paragraph' ||
      body?.answerStyle === 'mixed'
        ? body.answerStyle
        : 'academic';
    const wordBudgetOverride =
      typeof body?.wordBudgetOverride === 'number' && body.wordBudgetOverride > 0
        ? body.wordBudgetOverride
        : undefined;
    const documentContext =
      typeof body?.documentContext === 'string'
        ? body.documentContext.slice(0, 2500)
        : undefined;
    const allQuestionsSummary =
      typeof body?.allQuestionsSummary === 'string'
        ? body.allQuestionsSummary.slice(0, 1500)
        : undefined;

    const commonParams = {
      apiKey,
      model: BEST_AI_MODEL,
      question,
      subject,
      language,
      lengthPreset,
      customWordCount,
      answerStyle,
      wordBudgetOverride,
      documentContext,
      allQuestionsSummary,
    };

    if (body?.stream === true) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const sendEvent = (obj: Record<string, unknown>) => {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)
            );
          };

          const result = await streamSingleAnswer(
            commonParams,
            (delta) => sendEvent({ delta }),
            req.signal
          );

          if (!result.ok) {
            const cleanMessage = result.error.message
              .replace(/\bNVIDIA\s*/gi, 'AI ')
              .trim();
            sendEvent({ error: cleanMessage, status: result.error.status });
          } else {
            sendEvent({ done: true, content: result.content });
          }
          controller.close();
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    const result = await generateSingleAnswer(commonParams);

    if (!result.ok) {
      const cleanMessage = result.error.message
        .replace(/\bNVIDIA\s*/gi, 'AI ')
        .trim();
      return NextResponse.json(
        { error: cleanMessage },
        { status: result.error.status }
      );
    }

    return NextResponse.json({ content: result.content });
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error while generating answer.' },
      { status: 500 }
    );
  }
}
