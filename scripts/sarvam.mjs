import { SarvamAIClient } from "sarvamai";

if (!process.env.SARVAM_API_KEY) {
  throw new Error("Add SARVAM_API_KEY to .env before running this script.");
}

const client = new SarvamAIClient();
const response = await client.chat.completions({
  model: "sarvam-105b",
  messages: [{ role: "user", content: "What is the capital of India?" }],
});

console.log(response.choices[0].message.content);