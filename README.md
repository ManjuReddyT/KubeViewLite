
# KubeView Lite

**KubeView Lite** is a beautiful, modern, and read-only Kubernetes cluster dashboard designed to visualize cluster state, resources, and network topology in real-time.

Built with **React 19**, **TypeScript**, and **Tailwind CSS**, it focuses on providing a safe, aesthetically pleasing interface for monitoring Kubernetes clusters without the risk of accidental modifications.

## Features

### 📊 Cluster Overview
- High-level metrics for Nodes, Pods, Namespaces, and Deployments.
- Quick status indicators for cluster health.

### 📈 Capacity Planning (New)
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

### 🔍 Observability (New)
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

### 1. Frontend Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
   *(Note: Ensure you have `react`, `react-dom`, `recharts`, `tailwindcss`, `postcss`, `autoprefixer`, and `@vitejs/plugin-react` installed)*

2. **Run the Frontend**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.
   
   *Note: If the backend is not running, the app will automatically fall back to **Demo Mode** with mock data.*

### 2. Backend Setup (Optional - for Real Data)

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

## Architecture

**Current Mode: Hybrid**
- If the backend is running, the frontend fetches real data via `/api/kubectl`.
- If the backend is offline, the frontend catches the network error and seamlessly switches to **Demo Mode** mock data.

### Tech Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS, Recharts
- **Backend**: Node.js, Express, Child Process
- **Data Source**: Local `kubectl` binary

## Security Note

The backend implements a strict **Allowlist**. Only specific `get`, `top`, and sanitized `logs` commands are permitted. Arbitrary command execution is blocked to ensure the dashboard remains read-only and secure.

## License

MIT
