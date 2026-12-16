import type { ActionInputs } from '../inputs.js';
import { PROVIDERS } from '../inputs.js';
import { createAnthropicProvider } from './anthropic.js';
import { createGeminiProvider } from './gemini.js';
import { createOpenAICompatibleProvider } from './openaiCompatible.js';
import type { ProviderClient } from './types.js';

/** Girdilere göre sağlayıcı istemcisini seçer. */
export function createProvider(inputs: ActionInputs): ProviderClient {
  const defaults = PROVIDERS[inputs.provider];
  if (defaults.style === 'anthropic') return createAnthropicProvider();
  if (defaults.style === 'gemini') return createGeminiProvider();
  return createOpenAICompatibleProvider({
    id: inputs.provider,
    label: defaults.label,
    tokenParameter: inputs.provider === 'openai' ? 'max_completion_tokens' : 'max_tokens',
  });
}

export type { ProviderClient, ProviderRequest, ProviderResponse } from './types.js';
export { ProviderError } from './types.js';
