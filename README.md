
# KubeView Lite

**KubeView Lite** is a beautiful, modern, and read-only Kubernetes cluster dashboard designed to visualize cluster state, resources, and network topology in real-time.

Built with **React 18**, **TypeScript**, and **Tailwind CSS**, it focuses on providing a safe, aesthetically pleasing interface for monitoring Kubernetes clusters without the risk of accidental modifications. Now featuring an **AI-powered assistant** to help analyze your cluster health.

## Features

### 🤖 AI Assistant (Ollama Default)
- **Context-Aware Chatbot**: Ask questions about your cluster (e.g., "Why is my pod crashing?", "Show me high CPU nodes"). The AI analyzes real-time cluster state to provide answers.
- **Multiple Providers**:
    - **Ollama (Local)**: **Default**. Run LLMs locally for complete privacy.
    - **Google Gemini**: Use Google's high-performance cloud models.
    - **Heuristic**: Basic rule-based fallback if no AI is available.
- **Global Settings**: Configure your preferred AI provider, model names, and endpoints directly from the UI.

### 📊 Cluster Overview
- High-level metrics for Nodes, Pods, Namespaces, and Deployments.
- Quick status indicators for cluster health.

### 📈 Capacity Planning
- **Cluster Efficiency**: Visualize the gap between **Total Capacity**, **Allocatable Resources**, and **System Overhead**.
- **Resource Analysis**: Dedicated bar charts for CPU (Cores) and Memory (GiB) to help identify over-provisioning or resource bottlenecks.

### 📦 Workloads & Reliability
- **SRE Best Practices**:
    - **Linting Badges**: Automatically flags Deployments missing **Resource Limits** (OOM Risk) or **Liveness/Readiness Probes** (Availability Risk).
    - **HPA Status**: Clearly indicates if Horizontal Pod Autoscaling is enabled.
- **Deployment Tracking**: Visual progress bars for replica readiness and rolling updates.
- **Smart Pods Table**:
    - **Controller Linking**: Automatically detects and links Pods to their managing Deployments.
    - **Container Insights**: Detailed breakdown of individual container statuses, restart counts, and state reasons (e.g., `CrashLoopBackOff`).
    - **Resource Usage**: Integrated CPU/Memory usage badges based on `kubectl top` data.

### 🔍 Observability
- **Pod Log Explorer**: View the last 100 lines of logs for any container directly within the dashboard without switching to a terminal.
- **Recent Events**: Filterable timeline of cluster events (Warnings/Normal) to troubleshoot scheduling or crash issues.

### 🖥️ Nodes & Resources
- **Detailed Metrics**: Visual CPU and Memory utilization bars.
- **Historical Charts**: Interactive charts showing simulation of resource history (CPU/Memory).
- **Deep Dive**: Expandable rows revealing node conditions, kernel versions, and OS images.

### 🌐 Network Topology
- **Service Visualization**: Visualizes the relationship between Services and Pods.
- **Topology Map**: Groups Pods under their respective LoadBalancers or ClusterIP services based on label selectors.
- **Port Mapping**: Displays exposed ports and protocols clearly.

### 🌙 Modern UI/UX
- **Dark Mode**: Fully supported system-aware dark theme.
- **Responsive**: Optimized for desktop and tablet views.
- **Read-Only**: Designed securely with no write/delete capabilities exposed in the UI.

## 🚀 Getting Started

### Quick Start (Makefile)

The project includes a `Makefile` to automate local setup and execution.

1. **Install Dependencies**:
   ```bash
   make install
   ```
   *This installs dependencies for both the React frontend and Node.js backend.*

2. **Run Application**:
   ```bash
   make run
   ```
   *This starts both the backend (port 3001) and frontend (port 5173) concurrently. Open `http://localhost:5173` to view.*

### Manual Setup

If you prefer running commands manually:

#### 1. Frontend Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Run the Frontend**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.
   
   *Note: If the backend is not running, the app will automatically fall back to **Demo Mode** with mock data.*

#### 2. Backend Setup (Optional - for Real Data)

To view your actual local Kubernetes cluster (requires `kubectl` to be installed and configured in your terminal):

1. **Navigate to server directory**:
   ```bash
   cd server
   ```

2. **Install backend dependencies**:
   ```bash
   npm install
   ```

3. **Start the API Server**:
   ```bash
   npm start
   ```
   The server runs on port **3001**. The frontend is configured to proxy requests to this port.

## 🧠 AI Configuration

### Ollama (Default)
The application is pre-configured to use Ollama for local privacy.

1. Install [Ollama](https://ollama.com/).
2. Pull a model (e.g., `ollama pull llama3`).
3. Start Ollama with CORS enabled (Required for browser access):
   ```bash
   OLLAMA_ORIGINS="*" ollama serve
   ```
4. The app connects to `http://localhost:11434` by default.

### Google Gemini
1. Open Global Settings in the app (Gear icon).
2. Switch Provider to **Google Gemini**.
3. The app uses the secure environment key automatically.

## Architecture

**Current Mode: Hybrid**
- If the backend is running, the frontend fetches real data via `/api/kubectl`.
- If the backend is offline, the frontend catches the network error and seamlessly switches to **Demo Mode** mock data.

### Tech Stack
- **Frontend**: React 18, TypeScript, Tailwind CSS, Recharts
- **Backend**: Node.js, Express, Child Process
- **AI**: @google/genai, Ollama API
- **Data Source**: Local `kubectl` binary

## Security Note

The backend implements a strict **Allowlist**. Only specific `get`, `top`, and sanitized `logs` commands are permitted. Arbitrary command execution is blocked to ensure the dashboard remains read-only and secure.

## License

MIT
