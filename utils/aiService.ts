
import { ClusterState, AIConfig, ChatMessage } from '../types';
import { GoogleGenAI } from "@google/genai";

// Heuristic fallback responses
const HEURISTIC_RESPONSES = {
    default: "I'm running in heuristic mode. I can help you find basic information, but I can't analyze complex issues. Try connecting to Gemini or Ollama.",
    nodes: "To check node status, look at the 'Nodes' tab. A high CPU percentage indicates heavy load.",
    pods: "Pods in 'Pending' state usually mean there are insufficient resources or unsatisfied node selectors.",
    events: "Check the 'Events' tab for warnings. 'BackOff' usually means the container is crashing repeatedly."
};

/**
 * Generates a concise summary of the cluster state to feed into the LLM context.
 */
function generateClusterSummary(state: ClusterState): string {
    const nodeSummary = state.nodes.map(n => 
        `${n.metadata.name}: ${n.status.conditions.find(c=>c.type==='Ready')?.status === 'True' ? 'Ready' : 'NotReady'}, CPU Cap: ${n.status.capacity.cpu}, Mem Cap: ${n.status.capacity.memory}`
    ).join('\n');

    const podSummary = state.pods.slice(0, 30).map(p => 
        `${p.metadata.namespace}/${p.metadata.name}: ${p.status.phase} (Restarts: ${p.status.containerStatuses?.[0]?.restartCount || 0})`
    ).join('\n');

    const deploymentSummary = state.deployments.map(d => 
        `${d.metadata.namespace}/${d.metadata.name}: ${d.status.readyReplicas}/${d.spec.replicas} Replicas`
    ).join('\n');

    const eventSummary = state.events.slice(0, 10).map(e => 
        `[${e.type}] ${e.involvedObject.kind}/${e.involvedObject.name}: ${e.message}`
    ).join('\n');

    return `
Current Cluster Context:
Context Name: ${state.context}

Nodes:
${nodeSummary}

Deployments:
${deploymentSummary}

Pods (First 30):
${podSummary}

Recent Events:
${eventSummary}
`;
}

export async function sendMessageToAI(
    message: string, 
    config: AIConfig, 
    clusterState: ClusterState,
    history: ChatMessage[]
): Promise<string> {
    const context = generateClusterSummary(clusterState);
    const systemPrompt = `You are a Kubernetes Expert Assistant called KubeBot. 
    You are analyzing a live cluster. Use the provided context to answer the user's questions.
    Be concise, technical, and helpful. If you see errors in the context (like CrashLoopBackOff or NotReady nodes), point them out.
    
    ${context}`;

    if (config.provider === 'gemini') {
        try {
            // Check for API Key safely to prevent crashes in environments where process is undefined
            // @ts-ignore
            if (typeof process === 'undefined' || !process.env || !process.env.API_KEY) {
                return "Error: Gemini API Key is missing. Please ensure process.env.API_KEY is configured.";
            }

            // Initialize client lazily only when needed
            // @ts-ignore
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            // Using the requested model: gemini-3-pro-preview
            const response = await ai.models.generateContent({
                model: 'gemini-3-pro-preview',
                contents: [
                    ...history.filter(h => h.role !== 'system').map(h => ({
                        role: h.role === 'assistant' ? 'model' : 'user',
                        parts: [{ text: h.content }]
                    })),
                    { role: 'user', parts: [{ text: message }] }
                ],
                config: {
                    systemInstruction: systemPrompt,
                }
            });
            
            return response.text || "I couldn't generate a response.";
        } catch (error: any) {
            console.error("Gemini Error:", error);
            return `Error communicating with Gemini: ${error.message}`;
        }
    } 
    else if (config.provider === 'ollama') {
        try {
            const response = await fetch(`${config.ollamaUrl || 'http://localhost:11434'}/api/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: config.ollamaModel || 'llama3',
                    messages: [
                        { role: 'system', content: systemPrompt },
                        ...history,
                        { role: 'user', content: message }
                    ],
                    stream: false
                })
            });
            
            if (!response.ok) throw new Error("Ollama endpoint unreachable");
            
            const data = await response.json();
            return data.message.content;
        } catch (error: any) {
            return `Error connecting to Ollama: ${error.message}. Ensure it's running with OLLAMA_ORIGINS="*"`;
        }
    } 
    else {
        // Heuristic Fallback
        const lowerMsg = message.toLowerCase();
        if (lowerMsg.includes('node') || lowerMsg.includes('cpu')) return HEURISTIC_RESPONSES.nodes;
        if (lowerMsg.includes('pod') || lowerMsg.includes('crash')) return HEURISTIC_RESPONSES.pods;
        if (lowerMsg.includes('event') || lowerMsg.includes('error')) return HEURISTIC_RESPONSES.events;
        return HEURISTIC_RESPONSES.default;
    }
}
