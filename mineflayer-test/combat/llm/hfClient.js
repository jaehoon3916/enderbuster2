// HuggingFace Inference API client for LLaMA chat models.
// Wraps @huggingface/inference and exposes a simple complete(messages) interface.

const { HfInference } = require('@huggingface/inference')

class HFClient {
  constructor({ apiKey, model = 'meta-llama/Llama-3.2-3B-Instruct', maxTokens = 512, temperature = 0.3 }) {
    if (!apiKey) throw new Error('HF_API_KEY is required')
    this.hf = new HfInference(apiKey)
    this.model = model
    this.maxTokens = maxTokens
    this.temperature = temperature
  }

  // messages: [{ role: 'system' | 'user' | 'assistant', content: string }]
  // Returns the assistant's reply string
  async chat(messages) {
    const response = await this.hf.chatCompletion({
      model: this.model,
      messages,
      max_tokens: this.maxTokens,
      temperature: this.temperature,
    })
    return response.choices[0].message.content
  }
}

module.exports = HFClient
