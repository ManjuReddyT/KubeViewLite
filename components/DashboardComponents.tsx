import React, { useMemo, useState, useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, Legend, ReferenceLine } from 'recharts';
import { ClusterState, K8sNode, K8sPod, K8sDeployment, K8sService, K8sEvent, NodeMetrics, PodMetrics, K8sPVC, K8sCronJob, K8sHPA } from '../types';
import { IconServer, IconBox, IconActivity, IconLayers, IconGlobe, IconSearch, IconAlertCircle, IconChevronDown, IconChevronUp, IconBarChart2, IconX, IconDatabase, IconCalendar, IconZap, IconSettings, IconTerminal, IconPieChart, IconTrendingUp } from './Icons';
import { fetchPodLogs } from '../services/kubectlService';

// --- UI Atoms ---

export const Card: React.FC<{ children?: React.ReactNode; className?: string }> = ({ children, className = "" }) => (
  <div className={`bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden ${className}`}>
    {children}
  </div>
);

export const Badge = ({ status, level }: { status: string; level?: 'success' | 'warning' | 'error' | 'info' | 'neutral' }) => {
  let color = "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700";
  const s = status?.toString().toLowerCase() || 'unknown';
  
  if (level === 'success' || (!level && ['running', 'ready', 'succeeded', 'true', 'normal', 'clusterip', 'active', 'bound'].includes(s))) {
    color = "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 border border-green-200 dark:border-green-800";
  } else if (level === 'warning' || (!level && ['pending', 'containercreating', 'warning', 'nodeport'].includes(s))) {
    color = "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300 border border-yellow-200 dark:border-yellow-800";
  } else if (level === 'error' || (!level && ['failed', 'crashloopbackoff', 'error', 'false'].includes(s))) {
    color = "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 border border-red-200 dark:border-red-800";
  } else if (level === 'info' || (!level && ['loadbalancer'].includes(s))) {
    color = "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800";
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${color}`}>
      {status}
    </span>
  );
};

export const ProgressBar = ({ percentage, label, subLabel, colorClass = "bg-blue-600" }: { percentage: number, label?: string, subLabel?: React.ReactNode, colorClass?: string }) => (
  <div className="w-full">
    {label && <div className="flex justify-between text-xs mb-1 text-slate-500 dark:text-slate-400">
      <span>{label}</span>
      <span className="font-mono">{subLabel || `${Math.round(percentage)}%`}</span>
    </div>}
    <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2">
      <div className={`${colorClass} h-2 rounded-full transition-all duration-500`} style={{ width: `${Math.min(percentage, 100)}%` }}></div>
    </div>
  </div>
);

// --- Helpers ---

const parseCpu = (val: string | undefined): number => {
  if (!val) return 0;
  if (val.endsWith('m')) return parseInt(val);
  return parseFloat(val) * 1000;
};

const parseMem = (val: string | undefined): number => {
  if (!val) return 0;
  if (val.endsWith('Ki')) return parseInt(val) / 1024;
  if (val.endsWith('Mi')) return parseInt(val);
  if (val.endsWith('Gi')) return parseInt(val) * 1024;
  return parseInt(val);
};

const matchLabels = (selector: Record<string, string> | undefined, labels: Record<string, string> | undefined): boolean => {
  if (!selector || Object.keys(selector).length === 0) return false;
  if (!labels) return false;
  for (const key in selector) {
    if (labels[key] !== selector[key]) return false;
  }
  return true;
};

const aggregateDeploymentMetrics = (deployment: K8sDeployment, allPods: K8sPod[], allMetrics: PodMetrics[]) => {
    const relevantPods = allPods.filter(p => 
        p.metadata.namespace === deployment.metadata.namespace && 
        matchLabels(deployment.spec.selector.matchLabels, p.metadata.labels)
    );

    let totalCpuUsage = 0; // millicores
    let totalMemUsage = 0; // MiB

    relevantPods.forEach(pod => {
        const metric = allMetrics.find(m => m.name === pod.metadata.name && m.namespace === pod.metadata.namespace);
        if (metric) {
            totalCpuUsage += parseCpu(metric.cpu);
            totalMemUsage += parseMem(metric.memory);
        }
    });
    
    return {
        podsCount: relevantPods.length,
        cpuUsage: totalCpuUsage,
        memUsage: totalMemUsage,
    };
};

const generateMockHistory = (currentCpu: number, currentMem: number) => {
  return Array.from({length: 30}).map((_, i) => {
      const noise = Math.random() * 0.4 - 0.2; 
      return {
          time: new Date(Date.now() - (30 - i) * 60000).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
          cpu: Math.max(0, Math.round(currentCpu * (1 + noise))),
          memory: Math.max(0, Math.round(currentMem * (1 + noise))),
      };
  });
};

// --- Sub-Views ---

export const OverviewPanel = ({ state, namespaceFilter }: { state: ClusterState, namespaceFilter: string }) => {
  const filteredPods = state.pods.filter(p => namespaceFilter === 'all' || p.metadata.namespace === namespaceFilter);
  const filteredDeployments = state.deployments.filter(d => namespaceFilter === 'all' || d.metadata.namespace === namespaceFilter);
  const nodesUsed = new Set(filteredPods.map(p => p.spec.nodeName).filter(Boolean)).size;
  const healthyNodes = state.nodes.filter(n => n.status.conditions?.find(c => c.type === 'Ready')?.status === 'True').length;
  const runningPods = filteredPods.filter(p => p.status.phase === 'Running').length;
  
  const stats = [
    { 
        label: namespaceFilter === 'all' ? 'Total Nodes' : 'Nodes In Use', 
        value: namespaceFilter === 'all' ? state.nodes.length : nodesUsed, 
        sub: namespaceFilter === 'all' ? `${healthyNodes} Ready` : `${state.nodes.length} Total`, 
        icon: IconServer, 
        color: 'text-blue-500' 
    },
    { 
        label: 'Total Pods', 
        value: filteredPods.length, 
        sub: `${runningPods} Running`, 
        icon: IconBox, 
        color: 'text-purple-500' 
    },
    { 
        label: 'Deployments', 
        value: filteredDeployments.length, 
        sub: namespaceFilter === 'all' ? 'Cluster Wide' : `in ${namespaceFilter}`, 
        icon: IconActivity, 
        color: 'text-emerald-500' 
    },
    { 
        label: 'Events (1h)', 
        value: state.events.filter(e => namespaceFilter === 'all' || e.involvedObject.namespace === namespaceFilter).length, 
        sub: 'Recorded', 
        icon: IconLayers, 
        color: 'text-indigo-500' 
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
      {stats.map((stat, i) => (
        <Card key={i} className="p-6">
          <div className="flex items-center">
            <div className={`p-3 rounded-full bg-slate-100 dark:bg-slate-800 ${stat.color} mr-4`}>
              <stat.icon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">{stat.value}</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">{stat.sub}</p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
};

export const NodesView = ({ nodes, metrics }: { nodes: K8sNode[], metrics: NodeMetrics[] }) => {
  const [sortKey, setSortKey] = useState<'name' | 'cpu' | 'memory' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filter, setFilter] = useState('');
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
  const [chartNodeId, setChartNodeId] = useState<string | null>(null);

  const processedNodes = useMemo(() => {
    return nodes
      .filter(n => {
        const term = filter.toLowerCase();
        const matchesName = n.metadata.name.toLowerCase().includes(term);
        const matchesLabel = n.metadata.labels && Object.entries(n.metadata.labels).some(([k,v]) => k.toLowerCase().includes(term) || v.toLowerCase().includes(term));
        const matchesStatus = n.status.conditions.some(c => c.type === 'Ready' && c.status.toLowerCase().includes(term));
        return matchesName || matchesLabel || matchesStatus;
      })
      .sort((a, b) => {
        const metA = metrics.find(m => m.name === a.metadata.name);
        const metB = metrics.find(m => m.name === b.metadata.name);
        let valA: any = 0, valB: any = 0;

        switch (sortKey) {
          case 'name': valA = a.metadata.name; valB = b.metadata.name; break;
          case 'status': 
            valA = a.status.conditions.find(c => c.type === 'Ready')?.status === 'True' ? 1 : 0;
            valB = b.status.conditions.find(c => c.type === 'Ready')?.status === 'True' ? 1 : 0;
            break;
          case 'cpu': valA = parseCpu(metA?.cpu); valB = parseCpu(metB?.cpu); break;
          case 'memory': valA = parseMem(metA?.memory); valB = parseMem(metB?.memory); break;
        }
        if (valA < valB) return sortDir === 'asc' ? -1 : 1;
        if (valA > valB) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
  }, [nodes, metrics, filter, sortKey, sortDir]);

  const handleSort = (key: any) => {
    if (sortKey === key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  
  const selectedNodeForChart = chartNodeId ? nodes.find(n => n.metadata.name === chartNodeId) : null;
  const selectedNodeMetrics = chartNodeId ? metrics.find(m => m.name === chartNodeId) : null;
  const chartData = selectedNodeMetrics ? generateMockHistory(parseCpu(selectedNodeMetrics.cpu), parseMem(selectedNodeMetrics.memory)) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-center bg-white dark:bg-slate-800 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="relative w-full sm:w-96">
            <IconSearch className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input type="text" placeholder="Search nodes..." className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 dark:border-slate-600 rounded-md bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <div className="flex gap-2">
            <button onClick={() => handleSort('name')} className="px-3 py-1.5 text-xs font-medium bg-slate-100 rounded">Name</button>
            <button onClick={() => handleSort('cpu')} className="px-3 py-1.5 text-xs font-medium bg-slate-100 rounded">CPU</button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {processedNodes.map(node => {
          const met = metrics.find(m => m.name === node.metadata.name);
          const cpuP = met ? parseInt(met.cpuPercent.replace('%', '')) : 0;
          const memP = met ? parseInt(met.memoryPercent.replace('%', '')) : 0;
          const isReady = node.status.conditions.find(c => c.type === 'Ready')?.status === 'True';
          const isExpanded = expandedNodeId === node.metadata.name;
          return (
            <Card key={node.metadata.uid} className={`flex flex-col transition-all duration-300 ${isExpanded ? 'row-span-2' : ''}`}>
              <div className="p-5 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-800/50">
                <div className="flex items-center gap-2">
                  <IconServer className={`w-5 h-5 ${isReady ? 'text-slate-400' : 'text-red-500'}`} />
                  <h3 className="font-semibold text-slate-800 dark:text-slate-200">{node.metadata.name}</h3>
                </div>
                <Badge status={isReady ? 'Ready' : 'NotReady'} level={isReady ? 'success' : 'error'} />
              </div>
              <div className="p-5 space-y-4 flex-grow">
                <div className="space-y-4">
                  <ProgressBar percentage={cpuP} label="CPU" subLabel={met?.cpu || 'N/A'} colorClass={cpuP > 80 ? 'bg-red-500' : 'bg-blue-500'} />
                  <ProgressBar percentage={memP} label="Memory" subLabel={met?.memory || 'N/A'} colorClass={memP > 80 ? 'bg-red-500' : 'bg-purple-500'} />
                </div>
                <div className="flex gap-2 mt-4 pt-2">
                    <button onClick={() => setExpandedNodeId(isExpanded ? null : node.metadata.name)} className="flex-1 flex justify-center items-center gap-1 text-xs font-medium py-2 rounded bg-slate-50 dark:bg-slate-700 text-slate-600 dark:text-slate-200">
                        {isExpanded ? 'Hide Details' : 'Details'} <IconChevronDown className="w-3 h-3" />
                    </button>
                    <button onClick={() => setChartNodeId(node.metadata.name)} className="flex-1 flex justify-center items-center gap-1 text-xs font-medium py-2 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300"><IconBarChart2 className="w-3 h-3" /> Chart</button>
                </div>
              </div>
              {isExpanded && (
                  <div className="px-5 pb-5 bg-slate-50/50 dark:bg-slate-900/20 border-t border-slate-100 dark:border-slate-700 text-sm">
                      <div className="mt-4"><h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Conditions</h4>
                        <div className="space-y-1">{node.status.conditions.map((c, i) => (<div key={i} className="text-xs">{c.type}: {c.status}</div>))}</div>
                      </div>
                  </div>
              )}
            </Card>
          );
        })}
      </div>
      {chartNodeId && selectedNodeForChart && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-3xl h-96 overflow-hidden flex flex-col">
                  <div className="p-4 border-b flex justify-between"><h3 className="font-bold">Metrics: {selectedNodeForChart.metadata.name}</h3><button onClick={() => setChartNodeId(null)}><IconX className="w-5" /></button></div>
                  <div className="flex-grow p-4"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><Area type="monotone" dataKey="cpu" stroke="#3b82f6" fill="#3b82f6" /><Area type="monotone" dataKey="memory" stroke="#8b5cf6" fill="#8b5cf6" /></AreaChart></ResponsiveContainer></div>
              </div>
          </div>
      )}
    </div>
  );
};

export const DeploymentsList = ({ deployments, pods, metrics, hpas, namespaceFilter }: { deployments: K8sDeployment[], pods: K8sPod[], metrics: PodMetrics[], hpas: K8sHPA[], namespaceFilter: string }) => {
    
    const filteredDeployments = useMemo(() => {
        return deployments.filter(d => namespaceFilter === 'all' || d.metadata.namespace === namespaceFilter);
    }, [deployments, namespaceFilter]);

    const [expandedDepId, setExpandedDepId] = useState<string | null>(null);

    return (
    <div className="grid grid-cols-1 gap-6 mb-8">
        {filteredDeployments.map(d => {
            const stats = aggregateDeploymentMetrics(d, pods, metrics);
            const hpa = hpas.find(h => h.metadata.namespace === d.metadata.namespace && h.spec.scaleTargetRef.name === d.metadata.name);

            // Validation Checks (SRE Best Practices)
            const missingLimits = d.spec.template.spec.containers.some(c => !c.resources?.limits?.cpu || !c.resources?.limits?.memory);
            const missingProbes = d.spec.template.spec.containers.some(c => !c.livenessProbe || !c.readinessProbe);

            const hpaCpuTarget = hpa?.spec.metrics?.find(m => m.resource?.name === 'cpu')?.resource?.target?.averageUtilization;
            const cpuHeuristicMax = Math.max(stats.cpuUsage * 2, 1000 * stats.podsCount); 
            const cpuPercent = cpuHeuristicMax > 0 ? (stats.cpuUsage / cpuHeuristicMax) * 100 : 0;
            const memHeuristicMax = Math.max(stats.memUsage * 2, 1024 * stats.podsCount);
            const memPercent = memHeuristicMax > 0 ? (stats.memUsage / memHeuristicMax) * 100 : 0;
            
            const isExpanded = expandedDepId === d.metadata.uid;

            return (
            <Card key={d.metadata.uid} className="p-0">
                <div className="p-5">
                    <div className="flex justify-between items-start mb-4">
                        <div className="flex items-start gap-3">
                             <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 rounded-lg">
                                <IconLayers className="w-6 h-6" />
                             </div>
                             <div>
                                <h4 className="font-bold text-slate-800 dark:text-white text-lg">{d.metadata.name}</h4>
                                <div className="flex flex-wrap gap-2 mt-1">
                                    <span className="text-xs bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded text-slate-500 dark:text-slate-400 font-mono">ns: {d.metadata.namespace}</span>
                                    {hpa && <span className="text-xs bg-purple-100 dark:bg-purple-900/30 px-2 py-0.5 rounded text-purple-600 dark:text-purple-300 font-bold flex items-center gap-1"><IconZap className="w-3 h-3"/> HPA Enabled</span>}
                                    {missingLimits && <span className="text-xs bg-red-100 dark:bg-red-900/30 px-2 py-0.5 rounded text-red-600 dark:text-red-300 font-bold flex items-center gap-1">No Limits</span>}
                                    {missingProbes && <span className="text-xs bg-orange-100 dark:bg-orange-900/30 px-2 py-0.5 rounded text-orange-600 dark:text-orange-300 font-bold flex items-center gap-1">No Probes</span>}
                                </div>
                             </div>
                        </div>
                        <div className="text-right">
                            <div className="text-2xl font-bold text-slate-800 dark:text-white">
                                {d.status.readyReplicas || 0} <span className="text-sm font-normal text-slate-400">/ {d.spec.replicas}</span>
                            </div>
                            <div className="text-xs text-slate-500 uppercase font-semibold">Replicas</div>
                        </div>
                    </div>

                    {/* Progress & HPA Stats */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-6">
                        <div className="space-y-4">
                            <div>
                                <div className="flex justify-between items-end mb-1">
                                    <span className="text-xs font-medium text-slate-500">Replica Status</span>
                                    <span className="text-xs text-slate-400">{((d.status.readyReplicas || 0) / d.spec.replicas * 100).toFixed(0)}% Ready</span>
                                </div>
                                <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-1.5">
                                    <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${(d.status.readyReplicas || 0) / d.spec.replicas * 100}%` }}></div>
                                </div>
                            </div>
                            {hpa && (
                                <div className="grid grid-cols-3 gap-2 text-center bg-purple-50 dark:bg-purple-900/10 p-2 rounded text-xs border border-purple-100 dark:border-purple-800/30">
                                    <div><div className="text-slate-400">Min Pods</div><div className="font-bold text-purple-700 dark:text-purple-300">{hpa.spec.minReplicas || 1}</div></div>
                                    <div><div className="text-slate-400">Max Pods</div><div className="font-bold text-purple-700 dark:text-purple-300">{hpa.spec.maxReplicas}</div></div>
                                    <div><div className="text-slate-400">Current</div><div className="font-bold text-purple-700 dark:text-purple-300">{hpa.status.currentReplicas}</div></div>
                                </div>
                            )}
                        </div>
                        
                        <div className="space-y-3">
                             {/* CPU Usage */}
                             <div>
                                <div className="flex justify-between items-end mb-1">
                                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Total CPU Usage</span>
                                    <div className="text-right">
                                        <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">{stats.cpuUsage}m</span>
                                        {hpaCpuTarget && <span className="text-[10px] text-slate-400 ml-1">(Target: {hpaCpuTarget}%)</span>}
                                    </div>
                                </div>
                                <div className="w-full bg-slate-100 dark:bg-slate-900/50 h-1.5 rounded-full overflow-hidden">
                                   <div className={`h-full rounded-full ${cpuPercent > 70 ? 'bg-orange-500' : 'bg-blue-500'}`} style={{ width: `${Math.min(cpuPercent, 100)}%` }}></div>
                                </div>
                             </div>

                             {/* Memory Usage */}
                             <div>
                                <div className="flex justify-between items-end mb-1">
                                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Total Memory Usage</span>
                                    <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">{Math.round(stats.memUsage)}Mi</span>
                                </div>
                                <div className="w-full bg-slate-100 dark:bg-slate-900/50 h-1.5 rounded-full overflow-hidden">
                                   <div className={`h-full rounded-full ${memPercent > 70 ? 'bg-orange-500' : 'bg-indigo-500'}`} style={{ width: `${Math.min(memPercent, 100)}%` }}></div>
                                </div>
                             </div>
                        </div>
                    </div>
                </div>

                <div 
                    onClick={() => setExpandedDepId(isExpanded ? null : d.metadata.uid)}
                    className="bg-slate-50 dark:bg-slate-900/30 border-t border-slate-100 dark:border-slate-700 px-5 py-2 flex justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                    <IconChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                </div>

                {isExpanded && (
                    <div className="p-5 border-t border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/20">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div>
                                <h5 className="text-xs font-bold uppercase text-slate-400 mb-3 flex items-center gap-2"><IconSettings className="w-3 h-3"/> Update Strategy</h5>
                                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded p-3 text-sm">
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="text-slate-500">Type:</div>
                                        <div className="font-mono">{d.spec.strategy?.type || 'RollingUpdate'}</div>
                                        {d.spec.strategy?.type === 'RollingUpdate' && (
                                            <>
                                                <div className="text-slate-500">Max Surge:</div>
                                                <div className="font-mono">{d.spec.strategy?.rollingUpdate?.maxSurge || '25%'}</div>
                                                <div className="text-slate-500">Max Unavailable:</div>
                                                <div className="font-mono">{d.spec.strategy?.rollingUpdate?.maxUnavailable || '25%'}</div>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div>
                                <h5 className="text-xs font-bold uppercase text-slate-400 mb-3 flex items-center gap-2"><IconBox className="w-3 h-3"/> Container Spec</h5>
                                <div className="space-y-2">
                                    {d.spec.template.spec.containers.map((c, idx) => (
                                        <div key={idx} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded p-3 text-sm">
                                            <div className="font-bold text-slate-700 dark:text-slate-200 mb-1 flex justify-between">
                                                {c.name}
                                                <div className="flex gap-1">
                                                    {!c.livenessProbe && <span className="text-[10px] text-red-500 bg-red-50 dark:bg-red-900/20 px-1 rounded">No Liveness</span>}
                                                    {!c.readinessProbe && <span className="text-[10px] text-orange-500 bg-orange-50 dark:bg-orange-900/20 px-1 rounded">No Readiness</span>}
                                                </div>
                                            </div>
                                            <div className="text-xs text-slate-500 font-mono mb-2">{c.image}</div>
                                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                                                <span className="text-slate-400">CPU Req:</span>
                                                <span className="font-mono text-right">{c.resources?.requests?.cpu || '-'}</span>
                                                <span className="text-slate-400">Mem Req:</span>
                                                <span className="font-mono text-right">{c.resources?.requests?.memory || '-'}</span>
                                                <span className="text-slate-400">Limits:</span>
                                                <span className={`font-mono text-right ${!c.resources?.limits ? 'text-red-500' : ''}`}>
                                                    {c.resources?.limits?.cpu || '-'} / {c.resources?.limits?.memory || '-'}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </Card>
        );})}
        {filteredDeployments.length === 0 && (
             <div className="col-span-full text-center py-12 text-slate-500 dark:text-slate-400 italic">
                {namespaceFilter !== 'all' ? `No deployments found in namespace "${namespaceFilter}"` : 'No deployments found.'}
             </div>
        )}
    </div>
    );
};

export const StorageView = ({ pvcs, namespaceFilter }: { pvcs: K8sPVC[], namespaceFilter: string }) => {
    const filteredPVCs = pvcs.filter(p => namespaceFilter === 'all' || p.metadata.namespace === namespaceFilter);

    return (
        <div className="space-y-6">
            <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <IconDatabase className="w-6 h-6 text-blue-500" />
                Persistent Storage
            </h2>
            <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 uppercase text-xs font-semibold">
                        <tr>
                            <th className="px-6 py-3">Status</th>
                            <th className="px-6 py-3">Claim Name</th>
                            <th className="px-6 py-3">Namespace</th>
                            <th className="px-6 py-3">Capacity</th>
                            <th className="px-6 py-3">Access Mode</th>
                            <th className="px-6 py-3">Storage Class</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {filteredPVCs.map((pvc, i) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                <td className="px-6 py-4"><Badge status={pvc.status.phase} /></td>
                                <td className="px-6 py-4 font-medium text-slate-700 dark:text-slate-200">{pvc.metadata.name}</td>
                                <td className="px-6 py-4 text-slate-500">{pvc.metadata.namespace}</td>
                                <td className="px-6 py-4 font-mono">{pvc.status.capacity?.storage || pvc.spec.resources.requests.storage}</td>
                                <td className="px-6 py-4 text-xs">{pvc.spec.accessModes.join(', ')}</td>
                                <td className="px-6 py-4 text-slate-500">{pvc.spec.storageClassName || '-'}</td>
                            </tr>
                        ))}
                         {filteredPVCs.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-slate-500">No PVCs found.</td></tr>}
                    </tbody>
                </table>
                </div>
            </Card>
        </div>
    );
};

export const AutomationView = ({ cronJobs, hpas, namespaceFilter }: { cronJobs: K8sCronJob[], hpas: K8sHPA[], namespaceFilter: string }) => {
    const filteredCron = cronJobs.filter(c => namespaceFilter === 'all' || c.metadata.namespace === namespaceFilter);
    const filteredHpa = hpas.filter(h => namespaceFilter === 'all' || h.metadata.namespace === namespaceFilter);

    return (
        <div className="space-y-8">
            {/* CronJobs Section */}
            <div>
                <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2 mb-4">
                    <IconCalendar className="w-6 h-6 text-orange-500" />
                    CronJobs
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredCron.map(cj => (
                        <Card key={cj.metadata.uid} className="p-4 flex flex-col justify-between">
                            <div>
                                <div className="flex justify-between items-start">
                                    <div>
                                        <h4 className="font-bold text-slate-800 dark:text-white">{cj.metadata.name}</h4>
                                        <div className="text-xs text-slate-500">ns: {cj.metadata.namespace}</div>
                                    </div>
                                    <div className="bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded text-xs font-mono">
                                        {cj.spec.schedule}
                                    </div>
                                </div>
                                <div className="mt-4 flex gap-4 text-sm">
                                    <div>
                                        <div className="text-[10px] uppercase text-slate-400 font-bold">Last Schedule</div>
                                        <div className="text-slate-700 dark:text-slate-300">
                                            {cj.status.lastScheduleTime ? new Date(cj.status.lastScheduleTime).toLocaleString() : 'Never'}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] uppercase text-slate-400 font-bold">Suspend</div>
                                        <div className={`font-bold ${cj.spec.suspend ? 'text-orange-500' : 'text-green-500'}`}>
                                            {cj.spec.suspend ? 'Yes' : 'No'}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    ))}
                    {filteredCron.length === 0 && <div className="text-slate-500 italic p-4">No CronJobs found.</div>}
                </div>
            </div>

            {/* HPA Section */}
            <div>
                <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2 mb-4">
                    <IconZap className="w-6 h-6 text-purple-500" />
                    Horizontal Pod Autoscalers
                </h2>
                 <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 uppercase text-xs font-semibold">
                                <tr>
                                    <th className="px-6 py-3">HPA Name</th>
                                    <th className="px-6 py-3">Namespace</th>
                                    <th className="px-6 py-3">Target</th>
                                    <th className="px-6 py-3">Min/Max</th>
                                    <th className="px-6 py-3">Replicas</th>
                                    <th className="px-6 py-3">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                {filteredHpa.map((hpa, i) => {
                                    // Extract simple metric text
                                    const metric = hpa.spec.metrics?.[0];
                                    const targetVal = metric?.resource?.target?.averageUtilization 
                                        ? `${metric.resource.target.averageUtilization}%` 
                                        : 'N/A';
                                    const currentVal = hpa.status.currentMetrics?.[0]?.resource?.current?.averageUtilization
                                        ? `${hpa.status.currentMetrics[0].resource.current.averageUtilization}%`
                                        : 'unknown';

                                    return (
                                    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                        <td className="px-6 py-4 font-medium text-slate-700 dark:text-slate-200">{hpa.metadata.name}</td>
                                        <td className="px-6 py-4 text-slate-500">{hpa.metadata.namespace}</td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-1">
                                                <span className="text-xs font-mono bg-slate-100 dark:bg-slate-700 px-1 rounded">{hpa.spec.scaleTargetRef.name}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 font-mono">{hpa.spec.minReplicas || 1} / {hpa.spec.maxReplicas}</td>
                                        <td className="px-6 py-4 font-bold text-purple-600 dark:text-purple-400">{hpa.status.currentReplicas}</td>
                                        <td className="px-6 py-4 text-xs">
                                            {metric?.resource?.name.toUpperCase()}: {currentVal} / {targetVal}
                                        </td>
                                    </tr>
                                )})}
                                {filteredHpa.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-slate-500">No HPAs found.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </div>
    );
};

export const PodsTable = ({ pods, metrics, deployments, namespaceFilter }: { pods: K8sPod[], metrics: PodMetrics[], deployments: K8sDeployment[], namespaceFilter: string }) => {
  const [filter, setFilter] = useState('');
  const [expandedPodId, setExpandedPodId] = useState<string | null>(null);
  const [logsPod, setLogsPod] = useState<{name: string, namespace: string} | null>(null);
  const [logsContent, setLogsContent] = useState<string>('');
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (logsPod) {
        setLoadingLogs(true);
        fetchPodLogs(logsPod.namespace, logsPod.name)
            .then(data => setLogsContent(data))
            .catch(err => setLogsContent(`Error fetching logs: ${err.message}`))
            .finally(() => setLoadingLogs(false));
    }
  }, [logsPod]);
  
  const filteredPods = useMemo(() => {
    let result = pods;
    if (namespaceFilter !== 'all') {
        result = result.filter(p => p.metadata.namespace === namespaceFilter);
    }
    result = result.filter(p => 
      p.metadata.name.toLowerCase().includes(filter.toLowerCase()) || 
      (p.metadata.namespace && p.metadata.namespace.toLowerCase().includes(filter.toLowerCase()))
    );
    return result;
  }, [pods, filter, namespaceFilter]);

  const getUsageLevel = (val: string | undefined, type: 'cpu' | 'memory'): 'warning' | 'neutral' => {
    if (!val) return 'neutral';
    if (type === 'cpu') {
       if (val.endsWith('m')) return parseInt(val) > 500 ? 'warning' : 'neutral';
       return parseFloat(val) > 0.5 ? 'warning' : 'neutral';
    } else {
       if (val.endsWith('Gi')) return 'warning';
       if (val.endsWith('Mi')) return parseInt(val) > 512 ? 'warning' : 'neutral';
    }
    return 'neutral';
  };

  return (
    <>
    <Card className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-center gap-4">
        <h3 className="font-semibold text-lg flex items-center gap-2">
            <IconBox className="w-5 h-5 text-purple-500" />
            Workloads & Pods
        </h3>
        <div className="relative w-full sm:w-64">
            <IconSearch className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input 
                type="text" 
                placeholder="Search visible pods..." 
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 dark:border-slate-600 rounded-md bg-slate-50 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
            />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 uppercase text-xs font-semibold">
            <tr>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3">Name</th>
              <th className="px-6 py-3">Containers</th>
              <th className="px-6 py-3">Controller</th>
              <th className="px-6 py-3">Usage</th>
              <th className="px-6 py-3">Restarts</th>
              <th className="px-6 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {filteredPods.map(pod => {
              const metric = metrics.find(m => m.name === pod.metadata.name && m.namespace === pod.metadata.namespace);
              const cpuLevel = getUsageLevel(metric?.cpu, 'cpu');
              const memLevel = getUsageLevel(metric?.memory, 'memory');
              const readyCount = pod.status.containerStatuses?.filter(c => c.ready).length || 0;
              const totalCount = pod.spec.containers.length;
              const restartCount = pod.status.containerStatuses?.reduce((acc, curr) => acc + curr.restartCount, 0) || 0;
              
              const controller = deployments.find(d => 
                 d.metadata.namespace === pod.metadata.namespace && 
                 matchLabels(d.spec.selector.matchLabels, pod.metadata.labels)
              );
              const isExpanded = expandedPodId === pod.metadata.uid;

              return (
              <React.Fragment key={pod.metadata.uid}>
                <tr className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${isExpanded ? 'bg-slate-50 dark:bg-slate-800/50' : ''}`}>
                    <td className="px-6 py-4"><Badge status={pod.status.phase} /></td>
                    <td className="px-6 py-4">
                        <div className="font-medium text-slate-700 dark:text-slate-200 max-w-xs truncate" title={pod.metadata.name}>{pod.metadata.name}</div>
                        <div className="text-xs text-slate-400">{pod.metadata.namespace}</div>
                    </td>
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400">
                        <span className={`font-mono ${readyCount === totalCount ? 'text-green-600 dark:text-green-400' : 'text-orange-500'}`}>
                            {readyCount}/{totalCount}
                        </span> Ready
                    </td>
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400">
                         {controller ? (
                             <div className="flex items-center gap-1 text-xs bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 px-2 py-1 rounded w-fit">
                                 <IconLayers className="w-3 h-3" />
                                 {controller.metadata.name}
                             </div>
                         ) : (
                             <span className="text-xs text-slate-400 italic">Standalone</span>
                         )}
                    </td>
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400 text-xs">
                        <div className="flex gap-2">
                            {metric?.cpu ? <Badge status={metric.cpu} level={cpuLevel} /> : <span className="text-slate-300">-</span>}
                            {metric?.memory ? <Badge status={metric.memory} level={memLevel} /> : <span className="text-slate-300">-</span>}
                        </div>
                    </td>
                    <td className="px-6 py-4 text-slate-500 dark:text-slate-400">{restartCount}</td>
                    <td className="px-6 py-4 flex gap-2">
                        <button onClick={() => setLogsPod({name: pod.metadata.name, namespace: pod.metadata.namespace || 'default'})} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500" title="View Logs">
                             <IconTerminal className="w-4 h-4" />
                        </button>
                        <button onClick={() => setExpandedPodId(isExpanded ? null : pod.metadata.uid)} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500">
                            {isExpanded ? <IconChevronUp className="w-4 h-4" /> : <IconChevronDown className="w-4 h-4" />}
                        </button>
                    </td>
                </tr>
                {isExpanded && (
                    <tr className="bg-slate-50/50 dark:bg-slate-900/30">
                        <td colSpan={7} className="px-6 py-4">
                            <div className="text-sm">
                                <h4 className="font-bold text-slate-500 text-xs uppercase mb-2">Container Statuses</h4>
                                <div className="grid grid-cols-1 gap-2">
                                    {pod.status.containerStatuses?.map((cs, idx) => (
                                        <div key={idx} className="flex items-center justify-between p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                                            <div className="flex items-center gap-3">
                                                <div className={`w-2 h-2 rounded-full ${cs.ready ? 'bg-green-500' : 'bg-red-500'}`}></div>
                                                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{cs.name}</span>
                                                <span className="text-xs text-slate-400">{cs.image}</span>
                                            </div>
                                            <div className="text-xs text-slate-500 flex gap-4 items-center">
                                                <span>Restarts: {cs.restartCount}</span>
                                                <span className="capitalize">State: {Object.keys(cs.state)[0]}</span>
                                                {cs.lastState?.terminated && (
                                                    <span className="text-red-500 font-bold">
                                                        Last Exit: {cs.lastState.terminated.exitCode} ({cs.lastState.terminated.reason})
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="mt-3 flex gap-4 text-xs text-slate-500">
                                    <div><span className="font-bold">Pod IP:</span> {pod.status.podIP || 'Pending'}</div>
                                    <div><span className="font-bold">Node:</span> {pod.spec.nodeName || 'Pending'}</div>
                                </div>
                            </div>
                        </td>
                    </tr>
                )}
              </React.Fragment>
            )})}
            {filteredPods.length === 0 && (
                <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                        {namespaceFilter !== 'all' ? `No pods found in namespace "${namespaceFilter}"` : 'No pods found.'}
                    </td>
                </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>

    {/* Log Viewer Modal */}
    {logsPod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
             <div className="bg-slate-900 rounded-xl shadow-2xl w-full max-w-4xl h-[32rem] overflow-hidden border border-slate-700 flex flex-col">
                  <div className="p-4 border-b border-slate-700 flex justify-between items-center bg-slate-800">
                      <div>
                          <h3 className="font-bold text-slate-200 flex items-center gap-2">
                              <IconTerminal className="text-green-500" />
                              Logs: {logsPod.name}
                          </h3>
                          <p className="text-xs text-slate-400">Tail: Last 100 lines</p>
                      </div>
                      <button onClick={() => setLogsPod(null)} className="p-2 hover:bg-slate-700 rounded-full transition-colors">
                          <IconX className="w-5 h-5 text-slate-400" />
                      </button>
                  </div>
                  <div className="flex-grow p-4 overflow-auto font-mono text-xs text-slate-300 whitespace-pre-wrap">
                      {loadingLogs ? (
                          <div className="flex justify-center items-center h-full text-slate-500 animate-pulse">Loading logs...</div>
                      ) : (
                          logsContent || "No logs available."
                      )}
                  </div>
             </div>
        </div>
    )}
    </>
  );
};

export const CapacityView = ({ nodes, pods }: { nodes: K8sNode[], pods: K8sPod[] }) => {
    // Calculate total cluster resources
    const stats = useMemo(() => {
        let totalCpuCap = 0; // Cores
        let totalMemCap = 0; // GiB
        let totalCpuAlloc = 0;
        let totalMemAlloc = 0;

        nodes.forEach(n => {
             // Parse Capacity
             totalCpuCap += parseCpu(n.status.capacity.cpu) / 1000;
             totalMemCap += parseMem(n.status.capacity.memory) / 1024;
             // Parse Allocatable
             totalCpuAlloc += parseCpu(n.status.allocatable.cpu) / 1000;
             totalMemAlloc += parseMem(n.status.allocatable.memory) / 1024;
        });

        return {
            totalCpuCap,
            totalMemCap,
            totalCpuAlloc,
            totalMemAlloc,
            overheadCpu: totalCpuCap - totalCpuAlloc,
            overheadMem: totalMemCap - totalMemAlloc
        };
    }, [nodes]);

    // Calculate aggregated pod requests
    const usage = useMemo(() => {
        let totalCpuReq = 0;
        let totalMemReq = 0;
        
        pods.forEach(p => {
             // Only count active pods (Running or Pending waiting to be scheduled)
             if (p.status.phase === 'Running' || p.status.phase === 'Pending') {
                 p.spec.containers.forEach(c => {
                     totalCpuReq += parseCpu(c.resources?.requests?.cpu);
                     totalMemReq += parseMem(c.resources?.requests?.memory);
                 });
             }
        });

        return {
            cpuReq: totalCpuReq / 1000, // Cores
            memReq: totalMemReq / 1024  // GiB
        };
    }, [pods]);

    const cpuAllocatedPercent = stats.totalCpuAlloc > 0 ? (usage.cpuReq / stats.totalCpuAlloc) * 100 : 0;
    const memAllocatedPercent = stats.totalMemAlloc > 0 ? (usage.memReq / stats.totalMemAlloc) * 100 : 0;

    const data = [
        { 
            name: 'CPU (Cores)', 
            capacity: stats.totalCpuCap, 
            requested: usage.cpuReq,
            allocatable: Math.max(0, stats.totalCpuAlloc - usage.cpuReq), // Remaining free allocatable
            overhead: stats.overheadCpu 
        },
        { 
            name: 'Memory (GiB)', 
            capacity: stats.totalMemCap, 
            requested: usage.memReq,
            allocatable: Math.max(0, stats.totalMemAlloc - usage.memReq), // Remaining free allocatable
            overhead: stats.overheadMem 
        },
    ];

    return (
        <div className="space-y-6">
             <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
                 <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                    <IconTrendingUp className="w-6 h-6 text-green-500" />
                    Cluster Capacity Planning
                 </h2>
                 <span className="text-xs bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full text-slate-500">
                     Aggregated from {nodes.length} Nodes & {pods.length} Pods
                 </span>
             </div>

             {/* Summary Stats Cards */}
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card className="p-5 flex items-center justify-between bg-blue-50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-800">
                    <div>
                        <p className="text-sm font-medium text-blue-600 dark:text-blue-300">Total CPU Requested</p>
                        <div className="flex items-baseline gap-2">
                            <h3 className="text-2xl font-bold text-slate-800 dark:text-white">{usage.cpuReq.toFixed(2)} <span className="text-sm font-normal text-slate-500">Cores</span></h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                            of {stats.totalCpuAlloc.toFixed(1)} Allocatable Cores
                        </p>
                    </div>
                    <div className="flex flex-col items-end">
                        <div className="text-xl font-bold text-blue-600 dark:text-blue-400">{cpuAllocatedPercent.toFixed(1)}%</div>
                        <div className="text-xs text-slate-400">Utilized</div>
                    </div>
                </Card>

                <Card className="p-5 flex items-center justify-between bg-purple-50 dark:bg-purple-900/10 border-purple-100 dark:border-purple-800">
                    <div>
                        <p className="text-sm font-medium text-purple-600 dark:text-purple-300">Total Memory Requested</p>
                        <div className="flex items-baseline gap-2">
                            <h3 className="text-2xl font-bold text-slate-800 dark:text-white">{usage.memReq.toFixed(2)} <span className="text-sm font-normal text-slate-500">GiB</span></h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                            of {stats.totalMemAlloc.toFixed(1)} Allocatable GiB
                        </p>
                    </div>
                    <div className="flex flex-col items-end">
                        <div className="text-xl font-bold text-purple-600 dark:text-purple-400">{memAllocatedPercent.toFixed(1)}%</div>
                        <div className="text-xs text-slate-400">Utilized</div>
                    </div>
                </Card>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                 {/* CPU Card */}
                 <Card className="p-6">
                     <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200 mb-4 flex items-center gap-2">
                         <IconActivity className="w-5 h-5 text-blue-500"/> CPU Capacity
                     </h3>
                     <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                             <BarChart data={[data[0]]} layout="vertical">
                                 <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                 <XAxis type="number" />
                                 <YAxis type="category" dataKey="name" hide />
                                 <RechartsTooltip cursor={{fill: 'transparent'}} />
                                 <Legend />
                                 <Bar dataKey="requested" name="Requested" stackId="a" fill="#2563eb" />
                                 <Bar dataKey="allocatable" name="Free Allocatable" stackId="a" fill="#93c5fd" /> 
                                 <Bar dataKey="overhead" name="System Overhead" stackId="a" fill="#94a3b8" />
                             </BarChart>
                        </ResponsiveContainer>
                     </div>
                     <div className="mt-4 grid grid-cols-2 gap-4 text-center">
                         <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded">
                             <div className="text-xs text-slate-500">Total Cores</div>
                             <div className="text-xl font-bold text-slate-800 dark:text-white">{stats.totalCpuCap.toFixed(1)}</div>
                         </div>
                         <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded">
                             <div className="text-xs text-blue-500">Allocatable</div>
                             <div className="text-xl font-bold text-blue-700 dark:text-blue-300">{stats.totalCpuAlloc.toFixed(1)}</div>
                         </div>
                     </div>
                 </Card>

                 {/* Memory Card */}
                 <Card className="p-6">
                     <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200 mb-4 flex items-center gap-2">
                         <IconDatabase className="w-5 h-5 text-purple-500"/> Memory Capacity
                     </h3>
                     <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                             <BarChart data={[data[1]]} layout="vertical">
                                 <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                 <XAxis type="number" />
                                 <YAxis type="category" dataKey="name" hide />
                                 <RechartsTooltip cursor={{fill: 'transparent'}} />
                                 <Legend />
                                 <Bar dataKey="requested" name="Requested" stackId="a" fill="#7c3aed" />
                                 <Bar dataKey="allocatable" name="Free Allocatable" stackId="a" fill="#c4b5fd" />
                                 <Bar dataKey="overhead" name="System Overhead" stackId="a" fill="#94a3b8" />
                             </BarChart>
                        </ResponsiveContainer>
                     </div>
                     <div className="mt-4 grid grid-cols-2 gap-4 text-center">
                         <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded">
                             <div className="text-xs text-slate-500">Total GiB</div>
                             <div className="text-xl font-bold text-slate-800 dark:text-white">{stats.totalMemCap.toFixed(1)}</div>
                         </div>
                         <div className="bg-purple-50 dark:bg-purple-900/20 p-3 rounded">
                             <div className="text-xs text-purple-500">Allocatable</div>
                             <div className="text-xl font-bold text-purple-700 dark:text-purple-300">{stats.totalMemAlloc.toFixed(1)}</div>
                         </div>
                     </div>
                 </Card>
             </div>
        </div>
    );
};

// ... [Keep other components: ServiceMap, NetworkView, EventsList]
export const ServiceMap = ({ services }: { services: K8sService[] }) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {services.map(svc => (
            <Card key={svc.metadata.uid} className="flex flex-col h-full hover:shadow-md transition-all">
                <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-start bg-slate-50 dark:bg-slate-800/50">
                    <div>
                        <h4 className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                             <IconGlobe className="w-4 h-4 text-indigo-500" />
                             {svc.metadata.name}
                        </h4>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-1 block">ns: {svc.metadata.namespace}</span>
                    </div>
                    <Badge status={svc.spec.type} />
                </div>
                <div className="p-4 flex-grow space-y-4">
                    <div>
                        <div className="text-[10px] uppercase text-slate-400 font-bold tracking-wider mb-1">Cluster IP</div>
                        <div className="font-mono text-sm text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 px-2 py-1 rounded inline-block border border-slate-200 dark:border-slate-700">{svc.spec.clusterIP}</div>
                    </div>
                    <div>
                        <div className="text-[10px] uppercase text-slate-400 font-bold tracking-wider mb-1">Ports</div>
                        <div className="flex flex-wrap gap-2">
                            {svc.spec.ports.map((p, i) => (
                                <span key={i} className="text-xs bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 px-2 py-1 rounded border border-indigo-100 dark:border-indigo-800/50 font-mono">{p.port}:{p.targetPort}/{p.protocol}</span>
                            ))}
                        </div>
                    </div>
                </div>
            </Card>
        ))}
        {services.length === 0 && <div className="col-span-full text-center p-12 text-slate-500">No services found.</div>}
    </div>
);

export const NetworkView = ({ services, pods, namespaceFilter }: { services: K8sService[], pods: K8sPod[], namespaceFilter: string }) => {
    // Group Pods by Service using selectors
    const topology = useMemo(() => {
        const filteredServices = services.filter(s => namespaceFilter === 'all' || s.metadata.namespace === namespaceFilter);
        return filteredServices.map(svc => {
            const relatedPods = pods.filter(pod => 
                pod.metadata.namespace === svc.metadata.namespace && 
                matchLabels(svc.spec.selector, pod.metadata.labels)
            );
            return { service: svc, pods: relatedPods };
        });
    }, [services, pods, namespaceFilter]);

    return (
        <div className="space-y-8">
            <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <IconGlobe className="w-6 h-6 text-indigo-500" />
                Network Topology {namespaceFilter !== 'all' && <span className="text-sm font-normal text-slate-400">({namespaceFilter})</span>}
            </h2>
            <div className="grid grid-cols-1 gap-8">
                {topology.map(({ service, pods }, i) => (
                    <div key={service.metadata.uid} className="relative bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm overflow-hidden">
                        <div className="absolute left-8 top-16 bottom-6 w-0.5 bg-indigo-100 dark:bg-slate-700"></div>
                        <div className="flex items-start gap-4 relative z-10">
                            <div className="p-3 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-300"><IconGlobe className="w-6 h-6" /></div>
                            <div className="flex-grow">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-lg font-bold text-slate-800 dark:text-white">{service.metadata.name}</h3>
                                        <div className="flex gap-2 text-xs mt-1">
                                            <span className="bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded text-slate-600 dark:text-slate-300 font-mono">{service.spec.clusterIP}</span>
                                            <span className="text-slate-400">ns: {service.metadata.namespace}</span>
                                            <span className="text-indigo-500 font-medium">{service.spec.type}</span>
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        {service.spec.ports.map((p, idx) => (
                                            <div key={idx} className="text-center px-3 py-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
                                                <div className="text-[10px] uppercase text-slate-400 font-bold">{p.protocol}</div>
                                                <div className="font-mono text-sm font-bold text-slate-700 dark:text-slate-200">{p.port}:{p.targetPort}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="mt-6 ml-4">
                                    <h4 className="text-xs font-bold uppercase text-slate-400 mb-3 flex items-center gap-2"><div className="w-2 h-2 bg-indigo-400 rounded-full"></div>Load Balancing to {pods.length} Endpoints</h4>
                                    {pods.length > 0 ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                            {pods.map(pod => (
                                                <div key={pod.metadata.uid} className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700/50 rounded-lg hover:border-indigo-200 dark:hover:border-indigo-800 transition-colors">
                                                    <div className={`w-2.5 h-2.5 rounded-full ${pod.status.phase === 'Running' ? 'bg-green-500 shadow-sm shadow-green-500/50' : 'bg-yellow-500'}`}></div>
                                                    <div className="min-w-0"><div className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{pod.metadata.name}</div><div className="text-xs text-slate-400 font-mono">{pod.status.podIP || 'No IP'}</div></div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-sm text-slate-400 italic bg-slate-50 dark:bg-slate-900/30 p-3 rounded">No healthy endpoints found matching selector.</div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
                {topology.length === 0 && <div className="col-span-full text-center py-12 text-slate-500 dark:text-slate-400 italic">{namespaceFilter !== 'all' ? `No services found in namespace "${namespaceFilter}"` : 'No services configured.'}</div>}
            </div>
        </div>
    );
};

export const EventsList = ({ events, namespaceFilter }: { events: K8sEvent[], namespaceFilter: string }) => {
    const filteredEvents = useMemo(() => {
        return events.filter(e => namespaceFilter === 'all' || e.involvedObject.namespace === namespaceFilter);
    }, [events, namespaceFilter]);

    return (
    <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700">
             <h3 className="font-semibold text-lg flex items-center gap-2"><IconAlertCircle className="w-5 h-5 text-orange-500" />Recent Cluster Events {namespaceFilter !== 'all' && <span className="text-sm font-normal text-slate-400">({namespaceFilter})</span>}</h3>
        </div>
        <div className="overflow-x-auto">
             <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 uppercase text-xs font-semibold">
                    <tr><th className="px-6 py-3">Type</th><th className="px-6 py-3">Object</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Message</th><th className="px-6 py-3">Time Ago</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {filteredEvents.map((evt, i) => {
                         const timeDiff = Math.floor((new Date().getTime() - new Date(evt.lastTimestamp).getTime()) / 60000); 
                         let timeDisplay = `${timeDiff}m ago`;
                         if (timeDiff > 60) timeDisplay = `${Math.floor(timeDiff/60)}h ago`;
                         if (timeDiff < 1) timeDisplay = 'Just now';
                         return (
                        <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="px-6 py-4"><span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${evt.type === 'Warning' ? 'text-red-700 bg-red-100 dark:bg-red-900/30 dark:text-red-300' : 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-400'}`}>{evt.type}</span></td>
                            <td className="px-6 py-4"><div className="text-slate-900 dark:text-slate-200 font-medium">{evt.involvedObject.kind}</div><div className="text-xs text-slate-500">{evt.involvedObject.name}</div></td>
                            <td className="px-6 py-4 text-slate-700 dark:text-slate-300 font-medium">{evt.reason}</td>
                            <td className="px-6 py-4 text-slate-500 dark:text-slate-400 max-w-sm truncate" title={evt.message}>{evt.message}</td>
                            <td className="px-6 py-4 text-slate-400 dark:text-slate-500 text-xs whitespace-nowrap">{timeDisplay}</td>
                        </tr>
                    )})}
                    {filteredEvents.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No events found</td></tr>}
                </tbody>
             </table>
        </div>
    </Card>
    );
};