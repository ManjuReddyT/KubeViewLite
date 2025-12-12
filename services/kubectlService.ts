

import { ClusterState, K8sCronJob, K8sDeployment, K8sEvent, K8sHPA, K8sList, K8sNode, K8sPod, K8sPVC, K8sService, NodeMetrics, PodMetrics } from "../types";

const API_ENDPOINT = '/api/kubectl';

// Safe command validation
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

async function fetchKubectl(command: string): Promise<any> {
  // Client-side Allowlist check
  const isStatic = ALLOWED_STATIC_COMMANDS.includes(command);
  const isLogs = command.startsWith('kubectl logs');
  const isCtxSwitch = command.startsWith('kubectl config use-context');
  
  if (!isStatic && !isLogs && !isCtxSwitch) {
    console.warn(`Command blocked by client-side allowlist: ${command}`);
    return getMockData(command);
  }

  try {
    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });

    if (!response.ok) {
        console.warn(`Backend unreachable (${response.status}), utilizing Mock Data provider.`);
        return getMockData(command);
    }

    const contentType = response.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") !== -1) {
      return await response.json();
    } else {
      return await response.text();
    }
  } catch (err) {
    console.warn("Network error, utilizing Mock Data provider.");
    return getMockData(command);
  }
}

export const fetchPodLogs = async (namespace: string, podName: string): Promise<string> => {
    return fetchKubectl(`kubectl logs -n ${namespace} ${podName} --tail=100`);
};

export const switchContext = async (contextName: string): Promise<boolean> => {
    try {
        await fetchKubectl(`kubectl config use-context ${contextName}`);
        return true;
    } catch (e) {
        console.error("Failed to switch context", e);
        return false;
    }
};

// --- Metrics Parsers ---

function parseNodeMetrics(output: string): NodeMetrics[] {
  if (!output || typeof output !== 'string') return [];
  const lines = output.trim().split('\n').slice(1);
  return lines.map(line => {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) return null;
    return {
      name: parts[0],
      cpu: parts[1],
      cpuPercent: parts[2],
      memory: parts[3],
      memoryPercent: parts[4]
    };
  }).filter(Boolean) as NodeMetrics[];
}

function parsePodMetrics(output: string): PodMetrics[] {
  if (!output || typeof output !== 'string') return [];
  const lines = output.trim().split('\n').slice(1);
  return lines.map(line => {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) return null;
    return {
      namespace: parts[0],
      name: parts[1],
      cpu: parts[2],
      memory: parts[3]
    };
  }).filter(Boolean) as PodMetrics[];
}

// --- Main Aggregator ---

export const fetchClusterData = async (): Promise<Partial<ClusterState>> => {
  try {
    const [nodesRes, podsRes, deployRes, svcRes, pvcRes, cronRes, hpaRes, eventsRes, nodeMetRes, podMetRes, ctxRes, contextsListRes] = await Promise.all([
      fetchKubectl('kubectl get nodes -o json'),
      fetchKubectl('kubectl get pods --all-namespaces -o json'),
      fetchKubectl('kubectl get deployments --all-namespaces -o json'),
      fetchKubectl('kubectl get services --all-namespaces -o json'),
      fetchKubectl('kubectl get pvc --all-namespaces -o json'),
      fetchKubectl('kubectl get cronjobs --all-namespaces -o json'),
      fetchKubectl('kubectl get hpa --all-namespaces -o json'),
      fetchKubectl("kubectl get events --all-namespaces --sort-by='.lastTimestamp' -o json"),
      fetchKubectl('kubectl top nodes'),
      fetchKubectl('kubectl top pods --all-namespaces'),
      fetchKubectl('kubectl config current-context'),
      fetchKubectl('kubectl config get-contexts -o name')
    ]);

    // Parse available contexts
    let availableContexts: string[] = [];
    if (typeof contextsListRes === 'string') {
        availableContexts = contextsListRes.trim().split('\n').filter(Boolean);
    } else if (Array.isArray(contextsListRes)) {
        // Mock data fallback usually returns object or string, handle edge case
        availableContexts = ['minikube-demo', 'prod-cluster', 'staging'];
    }

    return {
      nodes: (nodesRes as K8sList<K8sNode>)?.items || [],
      pods: (podsRes as K8sList<K8sPod>)?.items || [],
      deployments: (deployRes as K8sList<K8sDeployment>)?.items || [],
      services: (svcRes as K8sList<K8sService>)?.items || [],
      pvcs: (pvcRes as K8sList<K8sPVC>)?.items || [],
      cronJobs: (cronRes as K8sList<K8sCronJob>)?.items || [],
      hpas: (hpaRes as K8sList<K8sHPA>)?.items || [],
      events: (eventsRes as K8sList<K8sEvent>)?.items?.reverse().slice(0, 50) || [],
      nodeMetrics: typeof nodeMetRes === 'string' ? parseNodeMetrics(nodeMetRes) : [],
      podMetrics: typeof podMetRes === 'string' ? parsePodMetrics(podMetRes) : [],
      context: typeof ctxRes === 'string' ? ctxRes.trim() : 'demo-context',
      availableContexts: availableContexts.length ? availableContexts : ['demo-context'],
      error: null,
      lastUpdated: new Date()
    };
  } catch (error: any) {
    console.error("Failed to fetch cluster data:", error);
    return {
      error: error.message || "Failed to connect to cluster API",
      loading: false
    };
  }
};


// --- Mock Data Generator (For Demo Mode) ---
function getMockData(command: string): any {
  return new Promise((resolve) => {
    setTimeout(() => {
      // 0. Context Switching (Mock)
      if (command.includes('config use-context')) {
          return resolve("Switched to context " + command.split(' ').pop());
      }
      if (command.includes('config get-contexts')) {
          return resolve("minikube-demo\nproduction-aws\nstaging-gcp");
      }

      // 1. Context
      if(command.includes('config current-context')) {
         return resolve('minikube-demo');
      }
      
      // 2. Logs
      if(command.includes('kubectl logs')) {
          const timestamp = new Date().toISOString();
          return resolve(`[${timestamp}] INFO: Starting application...
[${timestamp}] INFO: Loading configuration from /etc/config/app.yaml
[${timestamp}] INFO: Connecting to database at db.default.svc.cluster.local...
[${timestamp}] INFO: Connection established.
[${timestamp}] INFO: Server listening on port 8080
[${timestamp}] WARN: High latency detected on upstream service
[${timestamp}] INFO: Health check passed.`);
      }

      // 3. Nodes
      if (command.includes('nodes -o json')) {
        return resolve({
          items: [
            { metadata: { name: 'worker-node-01', uid: 'n1', creationTimestamp: '2023-10-01T10:00:00Z', labels: { 'kubernetes.io/os': 'linux' } }, status: { capacity: { cpu: '4', memory: '16Gi', pods: '110' }, allocatable: { cpu: '3.8', memory: '15.5Gi', pods: '110' }, conditions: [{ type: 'Ready', status: 'True' }], nodeInfo: { kubeletVersion: 'v1.28.2', osImage: 'Ubuntu 22.04 LTS' }, addresses: [{type: 'InternalIP', address: '10.0.0.4'}] } },
            { metadata: { name: 'worker-node-02', uid: 'n2', creationTimestamp: '2023-10-01T10:05:00Z', labels: { 'kubernetes.io/os': 'linux' } }, status: { capacity: { cpu: '8', memory: '32Gi', pods: '110' }, allocatable: { cpu: '7.8', memory: '31Gi', pods: '110' }, conditions: [{ type: 'Ready', status: 'True' }], nodeInfo: { kubeletVersion: 'v1.28.2', osImage: 'Ubuntu 22.04 LTS' }, addresses: [{type: 'InternalIP', address: '10.0.0.5'}] } },
            { metadata: { name: 'control-plane', uid: 'n3', creationTimestamp: '2023-09-30T08:00:00Z', labels: { 'node-role.kubernetes.io/control-plane': '' } }, status: { capacity: { cpu: '4', memory: '8Gi', pods: '110' }, allocatable: { cpu: '3.8', memory: '7.5Gi', pods: '110' }, conditions: [{ type: 'Ready', status: 'True' }], nodeInfo: { kubeletVersion: 'v1.28.2', osImage: 'Ubuntu 22.04 LTS' }, addresses: [{type: 'InternalIP', address: '10.0.0.2'}] } }
          ]
        });
      }

      // 4. Pods (Standard & Top)
      if (command.includes('pods')) {
        if (command.includes('top')) {
            return resolve(`NAMESPACE\tNAME\tCPU(cores)\tMEMORY(bytes)\ndefault\tnginx-web-x92s\t50m\t120Mi\nkube-system\tcoredns-78fcd69978\t8m\t20Mi`);
        } else {
            const pods = [];
            // Generate some frontend pods
            for(let i=0; i<3; i++) {
                pods.push({
                    metadata: { 
                        name: `frontend-app-${Math.random().toString(36).substring(7)}`, 
                        namespace: 'default', 
                        uid: `front-${i}`, 
                        creationTimestamp: new Date().toISOString(),
                        labels: { app: 'frontend', tier: 'web' }
                    },
                    status: { 
                        phase: 'Running', 
                        startTime: new Date().toISOString(), 
                        podIP: `10.244.0.${10+i}`,
                        containerStatuses: [{ name: 'frontend', ready: true, restartCount: 0, image: 'frontend:v1.2', state: { running: { startedAt: new Date().toISOString() } } }]
                    },
                    spec: { containers: [{name: 'frontend', image: 'frontend:v1.2'}] }
                });
            }
            // Generate redis pod
            pods.push({
                metadata: { 
                    name: `redis-cache-${Math.random().toString(36).substring(7)}`, 
                    namespace: 'default', 
                    uid: `redis-0`, 
                    creationTimestamp: new Date().toISOString(),
                    labels: { app: 'redis', role: 'cache' }
                },
                status: { 
                    phase: 'Running', 
                    startTime: new Date().toISOString(), 
                    podIP: `10.244.0.20`,
                    containerStatuses: [{ name: 'redis', ready: true, restartCount: 1, image: 'redis:6-alpine', state: { running: { startedAt: new Date().toISOString() } } }]
                },
                spec: { containers: [{name: 'redis', image: 'redis:6-alpine'}] }
            });
             // Generate payment pods
             for(let i=0; i<2; i++) {
                pods.push({
                    metadata: { 
                        name: `payment-service-${Math.random().toString(36).substring(7)}`, 
                        namespace: 'finance', 
                        uid: `pay-${i}`, 
                        creationTimestamp: new Date().toISOString(),
                        labels: { app: 'payment', tier: 'backend' }
                    },
                    status: { 
                        phase: i === 0 ? 'Running' : 'Pending', 
                        startTime: new Date().toISOString(), 
                        podIP: i === 0 ? `10.244.1.5` : undefined,
                        containerStatuses: i === 0 
                            ? [{ name: 'pay', ready: true, restartCount: 2, image: 'payment:v2', state: { running: { startedAt: new Date().toISOString() } } }]
                            : []
                    },
                    spec: { containers: [{name: 'pay', image: 'payment:v2'}] }
                });
            }
            return resolve({ items: pods });
        }
      }

      // 5. Deployments
      if (command.includes('deployments')) {
        return resolve({
            items: [
                { 
                    metadata: { name: 'frontend-app', uid: 'd1', namespace: 'default', labels: { app: 'frontend' }, creationTimestamp: new Date(Date.now() - 10000000).toISOString() }, 
                    spec: { 
                        replicas: 3, 
                        strategy: { type: 'RollingUpdate', rollingUpdate: { maxSurge: '25%', maxUnavailable: '25%' } },
                        selector: { matchLabels: { app: 'frontend' } },
                        template: { spec: { containers: [{ name: 'frontend', image: 'frontend:v1.2', resources: { requests: { cpu: '100m', memory: '128Mi' }, limits: { cpu: '500m', memory: '512Mi' } }, livenessProbe: {}, readinessProbe: {} }] } } 
                    }, 
                    status: { replicas: 3, readyReplicas: 3, availableReplicas: 3 } 
                },
                { 
                    metadata: { name: 'redis-cache', uid: 'd2', namespace: 'default', labels: { app: 'redis' }, creationTimestamp: new Date(Date.now() - 20000000).toISOString() }, 
                    spec: { 
                        replicas: 1, 
                        selector: { matchLabels: { app: 'redis' } },
                        template: { spec: { containers: [{ name: 'redis', image: 'redis:6-alpine', livenessProbe: {}, readinessProbe: {} }] } }
                    }, 
                    status: { replicas: 1, readyReplicas: 1, availableReplicas: 1 } 
                },
                { 
                    metadata: { name: 'payment-service', uid: 'd3', namespace: 'finance', labels: { app: 'payment' }, creationTimestamp: new Date(Date.now() - 5000000).toISOString() }, 
                    spec: { 
                        replicas: 2, 
                        selector: { matchLabels: { app: 'payment' } },
                        template: { spec: { containers: [{ name: 'pay', image: 'payment:v2', readinessProbe: {httpGet: {path: '/health'}} }] } }
                    }, 
                    status: { replicas: 2, readyReplicas: 1, availableReplicas: 1 } 
                }
            ]
        });
      }

      // 6. Services
      if (command.includes('services')) {
          return resolve({
              items: [
                  { metadata: { name: 'kubernetes', uid: 's1', namespace: 'default' }, spec: { type: 'ClusterIP', clusterIP: '10.96.0.1', ports: [{port: 443, targetPort: 6443, protocol: 'TCP'}] } },
                  { metadata: { name: 'frontend-lb', uid: 's2', namespace: 'default', labels: { app: 'frontend' } }, spec: { type: 'LoadBalancer', clusterIP: '10.96.0.100', selector: { app: 'frontend' }, ports: [{port: 80, targetPort: 8080, protocol: 'TCP', name: 'http'}] } },
                  { metadata: { name: 'redis-internal', uid: 's3', namespace: 'default', labels: { app: 'redis' } }, spec: { type: 'ClusterIP', clusterIP: '10.96.0.25', selector: { app: 'redis' }, ports: [{port: 6379, targetPort: 6379, protocol: 'TCP'}] } }
              ]
          });
      }

      // 7. PVC
      if (command.includes('pvc')) {
          return resolve({
              items: [
                  { metadata: { name: 'redis-data', uid: 'pvc1', namespace: 'default' }, spec: { accessModes: ['ReadWriteOnce'], resources: { requests: { storage: '10Gi' } }, storageClassName: 'standard' }, status: { phase: 'Bound', capacity: { storage: '10Gi' } } },
                  { metadata: { name: 'logs-pvc', uid: 'pvc2', namespace: 'finance' }, spec: { accessModes: ['ReadWriteMany'], resources: { requests: { storage: '50Gi' } }, storageClassName: 'nfs-client' }, status: { phase: 'Bound', capacity: { storage: '50Gi' } } }
              ]
          });
      }

      // 8. CronJobs
      if (command.includes('cronjobs')) {
          return resolve({
              items: [
                  { metadata: { name: 'daily-backup', uid: 'cj1', namespace: 'default' }, spec: { schedule: '0 0 * * *', suspend: false }, status: { lastScheduleTime: new Date(Date.now() - 3600000 * 2).toISOString(), active: [] } },
                  { metadata: { name: 'report-gen', uid: 'cj2', namespace: 'finance' }, spec: { schedule: '*/15 * * * *', suspend: true }, status: { lastScheduleTime: new Date(Date.now() - 86400000).toISOString(), active: [] } }
              ]
          });
      }

      // 9. HPA
      if (command.includes('hpa')) {
          return resolve({
              items: [
                  { 
                      metadata: { name: 'frontend-hpa', uid: 'hpa1', namespace: 'default' }, 
                      spec: { scaleTargetRef: { kind: 'Deployment', name: 'frontend-app' }, minReplicas: 2, maxReplicas: 10, metrics: [{ type: 'Resource', resource: { name: 'cpu', target: { type: 'Utilization', averageUtilization: 50 } } }] }, 
                      status: { currentReplicas: 3, currentMetrics: [{ type: 'Resource', resource: { name: 'cpu', current: { averageUtilization: 35 } } }] } 
                  }
              ]
          });
      }

      // 10. Events
      if (command.includes('events')) {
          return resolve({
              items: [
                  { metadata: { name: 'evt-1', uid: 'e1' }, involvedObject: { kind: 'Pod', name: 'frontend-app-x92s', namespace: 'default' }, type: 'Normal', reason: 'Scheduled', message: 'Successfully assigned default/frontend-app-x92s to worker-node-01', lastTimestamp: new Date(Date.now() - 1000 * 60).toISOString(), count: 1 },
                  { metadata: { name: 'evt-2', uid: 'e2' }, involvedObject: { kind: 'Pod', name: 'payment-service-x88', namespace: 'finance' }, type: 'Warning', reason: 'BackOff', message: 'Back-off restarting failed container', lastTimestamp: new Date(Date.now() - 1000 * 300).toISOString(), count: 5 }
              ]
          });
      }

      // 11. Top Nodes
      if (command.includes('top nodes')) {
          return resolve(`NAME\tCPU(cores)\tCPU%\tMEMORY(bytes)\tMEMORY%\nworker-node-01\t250m\t6%\t2048Mi\t12%\nworker-node-02\t400m\t5%\t4096Mi\t12%\ncontrol-plane\t150m\t3%\t1024Mi\t12%`);
      }

      // Fallback for any missed commands
      resolve({});
    }, 600);
  });
}
