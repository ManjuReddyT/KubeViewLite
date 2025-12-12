

// Kubernetes JSON Output Interfaces

export interface K8sList<T> {
  kind: string;
  apiVersion: string;
  items: T[];
}

export interface K8sMetadata {
  name: string;
  namespace?: string;
  uid: string;
  creationTimestamp: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: Array<{
    apiVersion: string;
    kind: string;
    name: string;
    uid: string;
    controller?: boolean;
    blockOwnerDeletion?: boolean;
  }>;
}

export interface K8sNode {
  metadata: K8sMetadata;
  status: {
    capacity: {
      cpu: string;
      memory: string;
      pods: string;
    };
    allocatable: {
      cpu: string;
      memory: string;
      pods: string;
    };
    conditions: Array<{
      type: string;
      status: "True" | "False" | "Unknown";
      reason?: string;
      message?: string;
    }>;
    nodeInfo: {
      kernelVersion: string;
      osImage: string;
      containerRuntimeVersion: string;
      kubeletVersion: string;
    };
    addresses: Array<{
      type: string;
      address: string;
    }>;
  };
}

export interface K8sPod {
  metadata: K8sMetadata;
  spec: {
    nodeName?: string;
    containers: Array<{
      name: string;
      image: string;
      resources?: {
        requests?: { cpu?: string; memory?: string };
        limits?: { cpu?: string; memory?: string };
      };
    }>;
  };
  status: {
    phase: "Pending" | "Running" | "Succeeded" | "Failed" | "Unknown";
    conditions?: Array<{
      type: string;
      status: "True" | "False";
    }>;
    containerStatuses?: Array<{
      name: string;
      ready: boolean;
      restartCount: number;
      image: string;
      state: {
        running?: { startedAt: string };
        waiting?: { reason: string; message?: string };
        terminated?: { reason: string; exitCode: number; message?: string };
      };
      lastState?: {
        terminated?: { reason: string; exitCode: number };
      }
    }>;
    podIP?: string;
    startTime?: string;
  };
}

export interface K8sDeployment {
  metadata: K8sMetadata;
  spec: {
    replicas: number;
    selector: { matchLabels: Record<string, string> };
    strategy?: {
      type: string;
      rollingUpdate?: {
        maxSurge?: string | number;
        maxUnavailable?: string | number;
      }
    };
    template: {
      spec: {
        containers: Array<{
          name: string;
          image: string;
          resources?: {
            requests?: { cpu?: string; memory?: string };
            limits?: { cpu?: string; memory?: string };
          };
          livenessProbe?: any;
          readinessProbe?: any;
        }>;
      };
    };
  };
  status: {
    replicas: number;
    readyReplicas?: number;
    updatedReplicas?: number;
    availableReplicas?: number;
  };
}

export interface K8sService {
  metadata: K8sMetadata;
  spec: {
    type: "ClusterIP" | "NodePort" | "LoadBalancer" | "ExternalName";
    clusterIP: string;
    ports: Array<{
      port: number;
      targetPort: number | string;
      protocol: string;
      name?: string;
    }>;
    selector?: Record<string, string>;
  };
}

export interface K8sEvent {
  metadata: K8sMetadata;
  involvedObject: {
    kind: string;
    name: string;
    namespace?: string;
  };
  reason: string;
  message: string;
  type: "Normal" | "Warning";
  lastTimestamp: string;
  count: number;
}

export interface K8sPVC {
  metadata: K8sMetadata;
  spec: {
    accessModes: string[];
    resources: { requests: { storage: string } };
    storageClassName?: string;
    volumeName?: string;
  };
  status: {
    phase: string;
    capacity?: { storage: string };
  };
}

export interface K8sCronJob {
  metadata: K8sMetadata;
  spec: {
    schedule: string;
    suspend?: boolean;
    concurrencyPolicy?: string;
    successfulJobsHistoryLimit?: number;
    failedJobsHistoryLimit?: number;
  };
  status: {
    lastScheduleTime?: string;
    active?: Array<{}>;
  };
}

export interface K8sHPA {
  metadata: K8sMetadata;
  spec: {
    scaleTargetRef: {
      kind: string;
      name: string;
    };
    minReplicas?: number;
    maxReplicas: number;
    metrics?: Array<{
      type: string;
      resource?: {
        name: string;
        target?: { type: string; averageUtilization?: number };
      };
    }>;
  };
  status: {
    currentReplicas: number;
    currentMetrics?: Array<{
      type: string;
      resource?: {
        name: string;
        current?: { averageUtilization?: number; averageValue?: string };
      };
    }>;
  };
}

// Metrics Interfaces
export interface NodeMetrics {
  name: string;
  cpu: string; // e.g. "100m"
  cpuPercent: string; // e.g. "5%"
  memory: string; // e.g. "1000Mi"
  memoryPercent: string; // e.g. "10%"
}

export interface PodMetrics {
  namespace: string;
  name: string;
  cpu: string;
  memory: string;
}

// App State Interfaces
export interface ClusterState {
  context: string;
  availableContexts: string[];
  nodes: K8sNode[];
  pods: K8sPod[];
  deployments: K8sDeployment[];
  services: K8sService[];
  events: K8sEvent[];
  pvcs: K8sPVC[];
  cronJobs: K8sCronJob[];
  hpas: K8sHPA[];
  nodeMetrics: NodeMetrics[];
  podMetrics: PodMetrics[];
  lastUpdated: Date | null;
  loading: boolean;
  error: string | null;
}

export type ViewMode = 'overview' | 'nodes' | 'workloads' | 'capacity' | 'network' | 'storage' | 'automation' | 'events';

// AI Interfaces
export interface AIConfig {
    provider: 'gemini' | 'ollama' | 'heuristic';
    ollamaUrl?: string;
    ollamaModel?: string;
    geminiKey?: string; // Kept for type compatibility, though unused in favor of env
}

export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: number;
}
