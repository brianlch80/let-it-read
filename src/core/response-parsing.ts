import { isRecord } from './util';

export interface ParsedTranslation {
  text: string;
  finishReason?: string;
}

export class ResponseParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResponseParseError';
  }
}

export function parseChatCompletion(json: unknown): ParsedTranslation {
  if (!isRecord(json)) {
    throw new ResponseParseError('Response is not an object.');
  }
  if (!Array.isArray(json.choices) || json.choices.length === 0) {
    throw new ResponseParseError('Response is missing "choices".');
  }

  const first = json.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new ResponseParseError('Response choice is missing a message.');
  }

  const text = extractTextContent(first.message.content);
  if (!text) {
    throw new ResponseParseError('Response did not contain usable translated text.');
  }

  const finishReason =
    typeof first.finish_reason === 'string' ? first.finish_reason : undefined;
  return { text, finishReason };
}

export function extractProviderErrorMessage(json: unknown): string | undefined {
  if (isRecord(json) && isRecord(json.error)) {
    const message = json.error.message;
    if (typeof message === 'string' && message.length > 0 && message.length <= 1_000) {
      return message;
    }
  }
  return undefined;
}

function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    const parts = content
      .filter(
        (part): part is Record<string, unknown> =>
          isRecord(part) &&
          (part.type === 'text' || part.type === 'output_text') &&
          typeof part.text === 'string',
      )
      .map((part) => part.text as string);
    return parts.join('').trim();
  }
  throw new ResponseParseError('Response message content has an unsupported type.');
}
