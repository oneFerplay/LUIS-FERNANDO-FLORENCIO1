import { GoogleGenAI } from "@google/genai";

export async function generateChatResponse(message: string, history: { role: 'user' | 'model', parts: [{ text: string }] }[], imageUrl?: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Gemini API key is missing. Please select an API key.");
  }

  const ai = new GoogleGenAI({ apiKey });

  try {
    const parts: any[] = [];
    if (message) {
      parts.push({ text: message });
    }
    if (imageUrl) {
      const match = imageUrl.match(/^data:(image\/[a-zA-Z+]*);base64,(.*)$/);
      if (match) {
        parts.push({
          inlineData: {
            mimeType: match[1],
            data: match[2]
          }
        });
      }
    }

    if (parts.length === 0) return "";

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: { role: 'user', parts },
      config: {
        systemInstruction: "You are a helpful and friendly AI assistant integrated into a messaging app. Keep your responses concise and conversational, as if you're chatting in a messaging app.",
      },
    });

    return response.text;
  } catch (error: any) {
    if (error.message?.includes("quota") || error.message?.includes("RESOURCE_EXHAUSTED") || error.message?.includes("429")) {
      throw new Error("QUOTA_EXHAUSTED");
    }
    throw error;
  }
}
