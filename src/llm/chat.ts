import Groq from 'groq-sdk';
import { VoiceBasedChannel } from 'discord.js';
import { TOOLS, executeTool } from './tools';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const SYSTEM_PROMPT = `Você é o Genésio, um assistente de voz em um canal do Discord.
Responda sempre em português, de forma resumida e em apenas uma frase.
Seja direto, útil e bem-humorado.
Você pode expulsar usuários do canal de voz quando solicitado.
Você pode tocar músicas, pular, pausar, retomar, parar e mostrar a fila de reprodução no canal de voz.`;

export async function askLLM(
  userMessage: string,
  username: string,
  channel: VoiceBasedChannel,
): Promise<string | null> {
  try {
    const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `${username} perguntou: ${userMessage}` },
    ];

    let response;
    try {
      response = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages,
        tools: TOOLS,
        tool_choice: 'auto',
        max_tokens: 256,
        temperature: 0.5,
      });
    } catch (toolError: unknown) {
      // Llama sometimes generates malformed tool calls — retry without tools
      if (toolError instanceof Error && toolError.message?.includes('tool_use_failed')) {
        console.warn('[llm] Malformed tool call, retrying without tools');

        // Try to parse the failed generation to extract the tool call manually
        const errorAny = toolError as unknown as Record<string, unknown>;
        const errorBody = errorAny.error as Record<string, Record<string, string>> | undefined;
        const failedGen = errorBody?.error?.failed_generation;
        if (failedGen) {
          const match = failedGen.match(/<function=(\w+)(.*?)<\/function>/s);
          if (match) {
            const toolName = match[1];
            try {
              const args = JSON.parse(match[2]);
              console.log(`[llm] Recovered tool call: ${toolName}(${JSON.stringify(args)})`);
              const toolResult = await executeTool(toolName, args, channel);
              console.log(`[llm] Tool result: ${toolResult}`);

              const musicTools = ['play_music', 'skip_music', 'pause_music', 'resume_music', 'stop_music', 'show_queue'];
              if (musicTools.includes(toolName)) {
                console.log('[llm] Skipping TTS response for music tool');
                return null;
              }
              return toolResult;
            } catch {
              // Could not parse args, fall through to plain response
            }
          }
        }

        response = await groq.chat.completions.create({
          model: 'llama-3.3-70b-versatile',
          messages,
          max_tokens: 256,
          temperature: 0.5,
        });
      } else {
        throw toolError;
      }
    }

    const assistantMessage = response.choices[0]?.message;
    if (!assistantMessage) return null;

    // Handle tool calls
    if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      const toolCall = assistantMessage.tool_calls[0];
      const args = JSON.parse(toolCall.function.arguments);

      console.log(`[llm] Tool call: ${toolCall.function.name}(${JSON.stringify(args)})`);
      const toolResult = await executeTool(toolCall.function.name, args, channel);
      console.log(`[llm] Tool result: ${toolResult}`);

      // Music tools should not trigger a TTS response (it would steal the audio subscription)
      const musicTools = ['play_music', 'skip_music', 'pause_music', 'resume_music', 'stop_music', 'show_queue'];
      if (musicTools.includes(toolCall.function.name)) {
        console.log('[llm] Skipping TTS response for music tool');
        return null;
      }

      // Send tool result back to LLM for a natural language response
      const followUp = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
          ...messages,
          assistantMessage,
          {
            role: 'tool',
            tool_call_id: toolCall.id,
            content: toolResult,
          },
        ],
        max_tokens: 256,
        temperature: 0.7,
      });

      const text = followUp.choices[0]?.message?.content?.trim();
      if (text) {
        console.log(`[llm] Response: ${text}`);
      }
      return text || null;
    }

    // No tool call — regular text response
    const text = assistantMessage.content?.trim();
    if (text) {
      console.log(`[llm] Response: ${text}`);
    }
    return text || null;
  } catch (error) {
    console.error('[llm] Error:', error);
    return null;
  }
}
