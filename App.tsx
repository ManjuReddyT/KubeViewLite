
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { fetchClusterData, switchContext } from './services/kubectlService';
import { ClusterState, ViewMode, AIConfig } from './types';
import { OverviewPanel, NodesView, PodsTable, DeploymentsTable, ServiceMap, EventsList, NetworkView, StorageView, AutomationView, CapacityView } from './components/DashboardComponents';
import { IconSun, IconMoon, IconRefreshcw, IconShield, IconActivity, IconBox, IconServer, IconLayers, IconGlobe, IconClock, IconChevronDown, IconDatabase, IconZap, IconTrendingUp, IconSettings, IconMessageSquare } from './components/Icons';
import { GlobalSettings } from './components/GlobalSettings';
import { ChatWidget } from './components/ChatWidget';

export default function App() {
  const [data, setData] = useState<ClusterState>({
    context: '',
    availableContexts: [],
    nodes: [],
    pods: [],
    deployments: [],
    services: [],
    events: [],
    pvcs: [],
    cronJobs: [],
    hpas: [],
    nodeMetrics: [],
    podMetrics: [],
    lastUpdated: null,
    loading: true,
    error: null,
  });

  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [darkMode, setDarkMode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState<number>(60000); // Default to 1m (60000ms)
  const [selectedNamespace, setSelectedNamespace] = useState<string>('all');
  
  // Settings & AI State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [aiConfig, setAiConfig] = useState<AIConfig>({
      provider: 'ollama',
      ollamaUrl: 'http://localhost:11434',
      ollamaModel: 'llama3'
  });

  // Initialize Dark Mode based on system preference
  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setDarkMode(true);
    }
  }, []);

  // Update HTML class for Tailwind Dark Mode
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    const newData = await fetchClusterData();
    setData(prev => ({ ...prev, ...newData, loading: false, lastUpdated: new Date() }));
    setRefreshing(false);
  }, []);

  // Initial Load & Polling
  useEffect(() => {
    loadData();
    
    if (refreshInterval > 0) {
      const interval = setInterval(loadData, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [loadData, refreshInterval]);

  // Handle Context Switch
  const handleContextChange = async (newContext: string) => {
      setRefreshing(true);
      const success = await switchContext(newContext);
      if (success) {
          // Add small delay for kubectl to settle
          setTimeout(() => {
            loadData();
          }, 500);
      } else {
          setRefreshing(false);
          alert("Failed to switch context. Check console for details.");
      }
  };

  // Extract unique namespaces
  const namespaces = useMemo(() => {
    const ns = new Set<string>();
    data.pods.forEach(p => p.metadata.namespace && ns.add(p.metadata.namespace));
    data.deployments.forEach(d => d.metadata.namespace && ns.add(d.metadata.namespace));
    return Array.from(ns).sort();
  }, [data.pods, data.deployments]);

  const NavButton = ({ id, label, icon: Icon }: { id: ViewMode, label: string, icon: any }) => (
    <button
      onClick={() => setViewMode(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
        viewMode === id
          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 relative">
      
      {/* Safety Banner */}
      <div className="bg-indigo-600 text-white px-4 py-1 text-xs font-bold text-center flex items-center justify-center gap-2">
        <IconShield className="w-3 h-3" />
        READ-ONLY MODE — No cluster modifications possible
      </div>

      {/* Top Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-10 backdrop-blur-md bg-opacity-80 dark:bg-opacity-80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg">
                <IconActivity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white hidden sm:block">
                KubeView <span className="text-blue-500 font-light">Lite</span>
              </h1>
              <div className="flex items-center gap-1 mt-0.5">
                  <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Ctx:</span>
                  <select 
                      value={data.context}
                      onChange={(e) => handleContextChange(e.target.value)}
                      className="bg-transparent text-[10px] font-mono text-slate-600 dark:text-slate-300 border-none p-0 cursor-pointer focus:ring-0 hover:text-blue-500"
                  >
                      {data.availableContexts.map(ctx => (
                          <option key={ctx} value={ctx}>{ctx}</option>
                      ))}
                      {data.availableContexts.length === 0 && <option value={data.context}>{data.context}</option>}
                  </select>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {data.lastUpdated && (
                <div className="hidden xl:flex text-xs text-slate-400 items-center gap-1 mr-2">
                    <span>Updated: {data.lastUpdated.toLocaleTimeString()}</span>
                </div>
            )}

            {/* Namespace Filter */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-3 py-1.5 relative border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] uppercase text-slate-500 font-bold mr-2 tracking-wider">NS:</span>
              <select 
                value={selectedNamespace} 
                onChange={(e) => setSelectedNamespace(e.target.value)}
                className="bg-transparent text-sm font-medium border-none focus:ring-0 text-slate-700 dark:text-slate-200 cursor-pointer appearance-none pr-6 outline-none min-w-[6rem] max-w-[10rem] truncate"
              >
                <option value="all">All Namespaces</option>
                {namespaces.map(ns => (
                  <option key={ns} value={ns}>{ns}</option>
                ))}
              </select>
              <IconChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
            </div>
            
            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 mx-1 hidden sm:block"></div>
            
            {/* Refresh Interval Selector */}
            <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-800 rounded-full px-3 py-1.5 relative">
              <IconClock className="w-3.5 h-3.5 text-slate-500 mr-2" />
              <select 
                value={refreshInterval} 
                onChange={(e) => setRefreshInterval(Number(e.target.value))}
                className="bg-transparent text-xs font-medium border-none focus:ring-0 text-slate-700 dark:text-slate-300 cursor-pointer appearance-none pr-4 outline-none min-w-[3rem]"
              >
                <option value={0}>Off</option>
                <option value={10000}>10s</option>
                <option value={30000}>30s</option>
                <option value={60000}>1m</option>
                <option value={300000}>5m</option>
              </select>
              <IconChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
            </div>

            <button
                onClick={() => loadData()}
                disabled={refreshing}
                className={`p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500 dark:text-slate-400 ${refreshing ? 'animate-spin' : ''}`}
                title="Refresh Data Now"
            >
                <IconRefreshcw className="w-5 h-5" />
            </button>

             <button
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500 dark:text-slate-400"
              title="Global Settings"
            >
              <IconSettings className="w-5 h-5" />
            </button>

            <button
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-500 dark:text-slate-400"
              title="Toggle Theme"
            >
              {darkMode ? <IconSun className="w-5 h-5" /> : <IconMoon className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mb-8 pb-4 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
            <NavButton id="overview" label="Overview" icon={IconActivity} />
            <NavButton id="nodes" label="Nodes" icon={IconServer} />
            <NavButton id="workloads" label="Workloads" icon={IconBox} />
            <NavButton id="capacity" label="Capacity" icon={IconTrendingUp} />
            <NavButton id="storage" label="Storage" icon={IconDatabase} />
            <NavButton id="automation" label="Automation" icon={IconZap} />
            <NavButton id="network" label="Network" icon={IconGlobe} />
            <NavButton id="events" label="Events" icon={IconLayers} />
        </div>

        {/* Error Boundary Display */}
        {data.error && (
            <div className="mb-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4 rounded-lg flex items-start gap-3">
                <div className="text-red-500 mt-0.5"><IconShield className="w-5 h-5" /></div>
                <div>
                    <h3 className="font-bold text-red-800 dark:text-red-300">Connection Error</h3>
                    <p className="text-sm text-red-600 dark:text-red-400 mt-1">{data.error}</p>
                    <p className="text-xs text-red-500 mt-2">Displaying cached or mock data if available.</p>
                </div>
            </div>
        )}

        {/* Loading State */}
        {data.loading && !data.lastUpdated ? (
            <div className="flex flex-col items-center justify-center h-64 text-slate-400 animate-pulse">
                <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
                <p>Connecting to Cluster...</p>
            </div>
        ) : (
            <div className="space-y-6 animate-fade-in">
                
                {/* Always show high-level stats on overview */}
                {viewMode === 'overview' && (
                    <>
                        <OverviewPanel state={data} namespaceFilter={selectedNamespace} />
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                            <DeploymentsTable 
                                deployments={data.deployments} 
                                pods={data.pods} 
                                metrics={data.podMetrics}
                                hpas={data.hpas}
                                namespaceFilter={selectedNamespace} 
                            />
                            <EventsList events={data.events} namespaceFilter={selectedNamespace} />
                        </div>
                    </>
                )}

                {viewMode === 'nodes' && <NodesView nodes={data.nodes} metrics={data.nodeMetrics} />}
                
                {viewMode === 'workloads' && (
                    <div className="space-y-6">
                        <DeploymentsTable 
                            deployments={data.deployments} 
                            pods={data.pods} 
                            metrics={data.podMetrics}
                            hpas={data.hpas}
                            namespaceFilter={selectedNamespace} 
                        />
                        <PodsTable 
                            pods={data.pods} 
                            metrics={data.podMetrics} 
                            deployments={data.deployments} 
                            namespaceFilter={selectedNamespace} 
                        />
                    </div>
                )}

                {viewMode === 'capacity' && (
                    <CapacityView nodes={data.nodes} pods={data.pods} />
                )}

                {viewMode === 'storage' && (
                    <StorageView pvcs={data.pvcs} namespaceFilter={selectedNamespace} />
                )}

                {viewMode === 'automation' && (
                    <AutomationView cronJobs={data.cronJobs} hpas={data.hpas} namespaceFilter={selectedNamespace} />
                )}
                
                {viewMode === 'network' && (
                    <NetworkView 
                        services={data.services} 
                        pods={data.pods} 
                        namespaceFilter={selectedNamespace} 
                    />
                )}
                
                {viewMode === 'events' && <EventsList events={data.events} namespaceFilter={selectedNamespace} />}
            </div>
        )}
      </main>

      {/* Global Modals */}
      <GlobalSettings 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        config={aiConfig}
        onUpdateConfig={setAiConfig}
        chatEnabled={chatEnabled}
        onToggleChat={setChatEnabled}
      />
      
      <ChatWidget 
        isOpen={chatEnabled}
        config={aiConfig}
        clusterState={data}
      />

    </div>
  );
}
