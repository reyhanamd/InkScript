export const PREFERRED_CHAT_MODEL_ORDER: string[] = [
  'nvidia/nemotron-3.5-bolt-e4b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'poolside/laguna-xs-2.1',
  'mistralai/mistral-large-4-1t-a52b',
  'minimaxai/minimax-m3.1-flash',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'google/gemma-3-12b-it',
  'z-ai/glm-5.3-flash',
  'moonshotai/kimi-k3.1-pro',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'google/gemma-3-4b-it',
];

export const PREFERRED_VISION_MODEL_ORDER: string[] = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'mistralai/mistral-large-4-1t-a52b',
  'google/gemma-3-12b-it',
  'google/gemma-3-4b-it',
];

const NON_CHAT_PATTERNS =
  /(embed|nvclip|guard|safety|pii|detector|topic-control|ising-calibration|translate|starcoder|cosmos|retriever)/i;

export function isChatCapableModelId(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  return !NON_CHAT_PATTERNS.test(id);
}

export function buildVisionModelChain(unhealthyModels?: Set<string>): string[] {
  const healthy =
    unhealthyModels && unhealthyModels.size > 0
      ? PREFERRED_VISION_MODEL_ORDER.filter((id) => !unhealthyModels.has(id))
      : PREFERRED_VISION_MODEL_ORDER;
  return healthy.length > 0 ? healthy : PREFERRED_VISION_MODEL_ORDER;
}

export function buildFallbackModelChain(
  liveModelIds: string[],
  preferredModel?: string,
  unhealthyModels?: Set<string>
): string[] {
  const allActiveChat = liveModelIds.filter(isChatCapableModelId);
  const healthyLive =
    unhealthyModels && unhealthyModels.size > 0
      ? allActiveChat.filter((id) => !unhealthyModels.has(id))
      : allActiveChat;
  const activeChatModels = healthyLive.length > 0 ? healthyLive : allActiveChat;

  if (activeChatModels.length === 0) {
    const out: string[] = [];
    const fallbackOrder =
      unhealthyModels && unhealthyModels.size > 0
        ? PREFERRED_CHAT_MODEL_ORDER.filter((id) => !unhealthyModels.has(id))
        : PREFERRED_CHAT_MODEL_ORDER;
    const pool = fallbackOrder.length > 0 ? fallbackOrder : PREFERRED_CHAT_MODEL_ORDER;

    if (
      preferredModel &&
      isChatCapableModelId(preferredModel) &&
      pool.includes(preferredModel)
    ) {
      out.push(preferredModel);
    }
    for (const id of pool) {
      if (!out.includes(id)) out.push(id);
    }
    return out.slice(0, 5);
  }

  const activeSet = new Set(activeChatModels);
  const chain: string[] = [];

  if (preferredModel && activeSet.has(preferredModel)) {
    chain.push(preferredModel);
  }

  for (const ranked of PREFERRED_CHAT_MODEL_ORDER) {
    if (activeSet.has(ranked) && !chain.includes(ranked)) {
      chain.push(ranked);
    }
  }

  for (const id of activeChatModels) {
    if (!chain.includes(id)) {
      chain.push(id);
    }
  }

  return chain.slice(0, 5);
}

export function isModelRetiredOrMissingError(
  status: number,
  bodyText: string
): boolean {
  if (status === 410 || status === 404) return true;
  if (status === 400 || status === 422) {
    return /(end of life|deprecated|no longer available|model.*not found|unknown model|gone)/i.test(
      bodyText
    );
  }
  return false;
}

export function stripThinkingTags(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
}

/**
 * Stateful streaming filter that suppresses `<think>...</think>` reasoning spans
 * across arbitrary token chunk boundaries and emits clean answer deltas immediately.
 */
export function createThinkTagStreamFilter(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let buffer = '';
  let insideThink = false;
  let leadingTrimPending = true;

  const emitClean = (text: string) => {
    if (!text) return '';
    if (leadingTrimPending) {
      const trimmed = text.replace(/^\s+/, '');
      if (!trimmed) return '';
      leadingTrimPending = false;
      return trimmed;
    }
    return text;
  };

  return {
    push(chunk: string): string {
      if (!chunk) return '';
      buffer += chunk;
      let output = '';

      while (buffer.length > 0) {
        if (insideThink) {
          const endIdx = buffer.toLowerCase().indexOf('</think>');
          if (endIdx !== -1) {
            buffer = buffer.slice(endIdx + 8);
            insideThink = false;
          } else {
            // Keep only potential trailing partial `</think>` tag
            if (buffer.length > 8) {
              buffer = buffer.slice(-8);
            }
            break;
          }
        } else {
          const startIdx = buffer.toLowerCase().indexOf('<think>');
          if (startIdx !== -1) {
            output += emitClean(buffer.slice(0, startIdx));
            buffer = buffer.slice(startIdx + 7);
            insideThink = true;
          } else {
            // Hold back up to 6 chars in case `<think>` spans two chunks
            const safeLen = Math.max(0, buffer.length - 6);
            if (safeLen > 0) {
              output += emitClean(buffer.slice(0, safeLen));
              buffer = buffer.slice(safeLen);
            }
            break;
          }
        }
      }

      return output;
    },
    flush(): string {
      if (insideThink) {
        buffer = '';
        return '';
      }
      const rest = emitClean(buffer);
      buffer = '';
      return rest;
    },
  };
}
