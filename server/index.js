
const express = require('express');
const { exec } = require('child_process');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Strict Allowlist (Must match frontend exactly)
const ALLOWED_STATIC_COMMANDS = [
  'kubectl get nodes -o json',
  'kubectl get pods --all-namespaces -o json',
  'kubectl get deployments --all-namespaces -o json',
  'kubectl get services --all-namespaces -o json',
  'kubectl get pvc --all-namespaces -o json',
  'kubectl get cronjobs --all-namespaces -o json',
  'kubectl get hpa --all-namespaces -o json',
  "kubectl get events --all-namespaces --sort-by='.lastTimestamp' -o json",
  'kubectl top nodes',
  'kubectl top pods --all-namespaces',
  'kubectl config current-context',
  'kubectl config get-contexts -o name'
];

app.post('/api/kubectl', (req, res) => {
  const { command } = req.body;

  // 1. Security Check
  let isAllowed = ALLOWED_STATIC_COMMANDS.includes(command);

  // Special handling for logs
  if (!isAllowed && command.startsWith('kubectl logs')) {
    const logRegex = /^kubectl logs -n [a-z0-9-]+ [a-z0-9-]+ --tail=100$/;
    if (logRegex.test(command)) {
      isAllowed = true;
    }
  }

  // Special handling for context switching
  if (!isAllowed && command.startsWith('kubectl config use-context')) {
    // Regex for typical kubernetes context names (alphanumeric, dots, dashes, underscores, @, :)
    const ctxRegex = /^kubectl config use-context [a-zA-Z0-9_\-\.\@\:]+$/;
    if (ctxRegex.test(command)) {
      isAllowed = true;
    }
  }

  if (!isAllowed) {
    console.warn(`[Security] Blocked unauthorized command: ${command}`);
    return res.status(403).json({ error: 'Command not allowed' });
  }

  console.log(`[Exec] ${command}`);

  // 2. Execute Command
  exec(command, { maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
    if (error) {
      console.error(`[Error] ${error.message}`);
      return res.status(500).json({ 
        error: 'Command execution failed', 
        details: stderr || error.message 
      });
    }

    // 3. Determine Response Type
    if (command.includes('-o json')) {
      try {
        const jsonOutput = JSON.parse(stdout);
        return res.json(jsonOutput);
      } catch (parseError) {
        return res.status(500).json({ error: 'Failed to parse JSON output from kubectl' });
      }
    } else {
      // Return plain text for metrics/context/logs
      return res.send(stdout.trim());
    }
  });
});

app.listen(PORT, () => {
  console.log(`\n🚀 KubeView Backend running on http://localhost:${PORT}`);
  console.log(`   - Frontend Proxy: http://localhost:5173 -> http://localhost:${PORT}/api`);
});
