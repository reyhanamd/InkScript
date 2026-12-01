import { NextRequest, NextResponse } from 'next/server';
import { getStoredNvidiaKey } from '@/lib/session-crypto';
import { analyzeAndArrangeDocument } from '@/lib/nvidia-service';
import {
  inferAssignmentMetadata,
  parseQuestionsFromText,
  parseSourcePageRange,
} from '@/lib/question-parser';

const BEST_AI_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
    const fileName =
      typeof body?.fileName === 'string' ? body.fileName : undefined;
    const sourcePageFilter =
      typeof body?.sourcePageFilter === 'string' ? body.sourcePageFilter : 'all';

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: 'No extracted text was provided to analyze.' },
        { status: 400 }
      );
    }

    const allowedPages = parseSourcePageRange(sourcePageFilter);
    const fallbackQuestions = parseQuestionsFromText(rawText, allowedPages);
    const fallbackMeta = inferAssignmentMetadata(
      rawText,
      fileName,
      fallbackQuestions
    );

    const apiKey =
      process.env.NVIDIA_API_KEY?.trim() || (await getStoredNvidiaKey());

    if (!apiKey) {
      return NextResponse.json({
        questions: fallbackQuestions,
        documentContext: '',
        title: fallbackMeta.title,
        subject: fallbackMeta.subject,
        lengthPreset: fallbackMeta.lengthPreset,
        aiArranged: false,
      });
    }

    const aiResult = await analyzeAndArrangeDocument({
      apiKey,
      model: BEST_AI_MODEL,
      rawText,
      fileName,
      allowedPages,
    });

    if (!aiResult.ok) {
      // Graceful fallback to deterministic parser so file upload never breaks
      return NextResponse.json({
        questions: fallbackQuestions,
        documentContext: '',
        title: fallbackMeta.title,
        subject: fallbackMeta.subject,
        lengthPreset: fallbackMeta.lengthPreset,
        aiArranged: false,
      });
    }

    const finalQuestions =
      aiResult.result.questions.length > 0
        ? aiResult.result.questions
        : fallbackQuestions;

    return NextResponse.json({
      questions: finalQuestions,
      documentContext: aiResult.result.documentContext || '',
      title: aiResult.result.title || fallbackMeta.title,
      subject: aiResult.result.subject || fallbackMeta.subject,
      lengthPreset: aiResult.result.lengthPreset || fallbackMeta.lengthPreset,
      aiArranged: aiResult.result.questions.length > 0,
    });
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error while analyzing uploaded document.' },
      { status: 500 }
    );
  }
}
