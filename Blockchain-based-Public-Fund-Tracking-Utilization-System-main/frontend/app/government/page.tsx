'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ethers } from 'ethers';
import { 
  connectWallet,
  disconnectWallet, 
  formatAddress, 
  getPublicFundProjectContract,
  parseAmount,
  formatAmount,
  getProjectStatusLabel,
  getStatusColor,
  ensureCorrectNetwork
} from '@/utils/web3';

interface Project {
  projectId: number;
  title: string;
  description: string;
  allocatedFunds: bigint;
  spentFunds: bigint;
  remainingFunds: bigint;
  status: number;
  contractorAddress: string;
  auditorAddress: string;
  createdAt: number;
}

export default function GovernmentDashboard() {
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectBudgets, setProjectBudgets] = useState<{ [key: number]: number }>({});
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Form state
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [contractorAddress, setContractorAddress] = useState('');
  const [auditorAddress, setAuditorAddress] = useState('');
  const [milestones, setMilestones] = useState([
    { title: '', description: '', amount: '', estimatedDate: '' }
  ]);
  const [allocateFunds, setAllocateFunds] = useState<{ [key: number]: string }>({});

  useEffect(() => {
    initWallet();

    // Listen for account changes
    if (typeof window !== 'undefined' && window.ethereum) {
      const handleAccountsChanged = (accounts: string[]) => {
        if (accounts.length > 0) {
          setWalletAddress(accounts[0]);
        } else {
          setWalletAddress('');
        }
      };

      window.ethereum.on('accountsChanged', handleAccountsChanged);

      return () => {
        if (window.ethereum.removeListener) {
          window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
        }
      };
    }
  }, []);

  const initWallet = async () => {
    try {
      const wallet = await connectWallet();
      setWalletAddress(wallet.address);
      await loadProjects();
    } catch (error) {
      console.error('Wallet connection failed:', error);
    }
  };

  const handleDisconnect = () => {
    console.log('🔌 Disconnect button clicked');
    try {
      disconnectWallet();
      setWalletAddress('');
      console.log('✅ Wallet disconnected');
    } catch (error) {
      console.error('❌ Error disconnecting:', error);
    }
  };

  const loadProjects = async () => {
    try {
      setLoading(true);
      
      // First ensure correct network
      try {
        await ensureCorrectNetwork();
      } catch (netError: any) {
        console.error('Network check error:', netError);
        // Continue but show specific error if check fails later
      }
      
      // Test RPC connection
      const { getProvider, NETWORK_CONFIG } = await import('@/utils/web3');
      const provider = getProvider();
      
      try {
        const network = await provider.getNetwork();
        const chainId = Number(network.chainId);
        console.log(`📡 Connected to Network: ${network.name} (Chain ID: ${chainId})`);
        
        if (chainId !== NETWORK_CONFIG.chainId) {
          throw new Error(`Wrong network detected. Current: ${chainId}, Expected: ${NETWORK_CONFIG.chainId}`);
        }
      } catch (rpcError: any) {
        console.error('RPC connection error:', rpcError);
        alert(`⚠️ Connection Error\n\n${rpcError.message || 'Cannot connect to Hardhat node.'}\n\nPlease ensure:\n1. Hardhat node is running (npm run node)\n2. MetaMask is on the "Hardhat Local" network (Chain ID: ${NETWORK_CONFIG.chainId})`);
        setProjects([]);
        setLoading(false);
        return;
      }
      
      const contract = await getPublicFundProjectContract(false);
      const contractAddress = await contract.getAddress();
      
      // Check if contract is accessible and has code
      let code = '0x';
      try {
        code = await provider.getCode(contractAddress);
        console.log(`🔍 Checking contract at ${contractAddress}`);
        console.log(`📦 Code length: ${code.length} bytes`);
        
        if (code.length < 10) {
          throw new Error('No contract code found at this address on the current network.');
        }
        
        const totalProjects = await contract.getTotalProjects();
        console.log('✅ Total projects in contract:', totalProjects.toString());
        
        if (Number(totalProjects) === 0) {
          setProjects([]);
          setLoading(false);
          return;
        }
      } catch (error: any) {
        console.error('Contract access error:', error);
        
        const network = await provider.getNetwork();
        let errorMsg = `⚠️ Cannot access contract on network "${network.name}" (Chain ID: ${network.chainId}).\n\n`;
        errorMsg += `Target Address: ${contractAddress}\n\n`;
        
        if (code.length < 10) {
          errorMsg += 'REASON: Contract not found on this network.\n';
          errorMsg += 'ACTION: Switch MetaMask to "Hardhat Local" or run "npm run deploy:local".';
        } else {
          errorMsg += `REASON: ${error.message || 'Unknown error'}\n`;
        }
        
        alert(errorMsg);
        setProjects([]);
        setLoading(false);
        return;
      }
      
      const allProjects = await contract.getAllProjects();
      console.log('Raw projects from contract:', allProjects);
      
      if (!allProjects || allProjects.length === 0) {
        setProjects([]);
        setLoading(false);
        return;
      }
      
      console.log(`Processing ${allProjects.length} projects...`);
      const projectsList = await Promise.all(
        allProjects.map(async (p: any, index: number) => {
          try {
            const projectId = Number(p.projectId);
            console.log(`  Processing project ${index + 1}/${allProjects.length}: ID ${projectId}`);
            
            // Get milestones to calculate total budget
            const milestones = await contract.getProjectMilestones(projectId);
            console.log(`    Found ${milestones.length} milestones`);
            
            let totalBudget = 0;
            for (let i = 0; i < milestones.length; i++) {
              totalBudget += parseFloat(formatAmount(milestones[i].fundAmount));
            }
            
            // Store budget for this project
            setProjectBudgets(prev => ({ ...prev, [projectId]: totalBudget }));
            
            // Auto-fill allocation field with total budget if not allocated yet
            if (Number(p.status) === 0 && !allocateFunds[projectId] && totalBudget > 0) {
              setAllocateFunds(prev => ({ ...prev, [projectId]: totalBudget.toString() }));
            }
            
            return {
              projectId,
              title: p.title,
              description: p.description,
              allocatedFunds: p.allocatedFunds,
              spentFunds: p.spentFunds,
              remainingFunds: p.remainingFunds,
              status: Number(p.status),
              contractorAddress: p.contractorAddress,
              auditorAddress: p.auditorAddress,
              createdAt: Number(p.createdAt),
            };
          } catch (error: any) {
            console.error(`❌ Error processing project ${p.projectId}:`, error);
            // Return a basic project object even if milestones fail
            return {
              projectId: Number(p.projectId),
              title: p.title || 'Unknown',
              description: p.description || '',
              allocatedFunds: p.allocatedFunds || BigInt(0),
              spentFunds: p.spentFunds || BigInt(0),
              remainingFunds: p.remainingFunds || BigInt(0),
              status: Number(p.status || 0),
              contractorAddress: p.contractorAddress || '',
              auditorAddress: p.auditorAddress || '',
              createdAt: Number(p.createdAt || 0),
            };
          }
        })
      );
      
      // Filter out null values
      const validProjects = projectsList.filter(p => p !== null);
      setProjects(validProjects);
      console.log(`✅ Loaded ${validProjects.length} projects successfully`);
    } catch (error: any) {
      console.error('❌ Error loading projects:', error);
      console.error('Error details:', {
        message: error.message,
        code: error.code,
        stack: error.stack
      });
      // Don't show alert on every error - just log it
      // alert('Error loading projects: ' + (error.message || 'Unknown error') + '\n\nMake sure Hardhat node is running.');
      setProjects([]);
    } finally {
      console.log('🏁 Finished loading projects, clearing loading state');
      setLoading(false);
    }
  };

  const addMilestone = () => {
    setMilestones([...milestones, { title: '', description: '', amount: '', estimatedDate: '' }]);
  };

  const removeMilestone = (index: number) => {
    setMilestones(milestones.filter((_, i) => i !== index));
  };

  const updateMilestone = (index: number, field: string, value: string) => {
    const updated = [...milestones];
    updated[index] = { ...updated[index], [field]: value };
    setMilestones(updated);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      setLoading(true);
      
      // Ensure we're on the correct network
      await ensureCorrectNetwork();
      
      const contract = await getPublicFundProjectContract(true);
      
      const milestoneTitles = milestones.map(m => m.title);
      const milestoneDescriptions = milestones.map(m => m.description);
      const milestoneAmounts = milestones.map(m => parseAmount(m.amount));
      const milestoneEstimatedDates = milestones.map(m => 
        Math.floor(new Date(m.estimatedDate).getTime() / 1000)
      );
      
      // Ensure addresses are checksummed (not ENS names)
      const contractorAddr = ethers.getAddress(contractorAddress.trim().toLowerCase());
      const auditorAddr = ethers.getAddress(auditorAddress.trim().toLowerCase());
      
      console.log('Creating project with:', {
        title: projectTitle,
        contractor: contractorAddr,
        auditor: auditorAddr,
        milestones: milestoneTitles.length
      });
      
      const tx = await contract.createProject(
        projectTitle,
        projectDescription,
        contractorAddr,
        auditorAddr,
        milestoneTitles,
        milestoneDescriptions,
        milestoneAmounts,
        milestoneEstimatedDates
      );
      
      const receipt = await tx.wait();
      console.log('Transaction receipt:', receipt);
      
      // Get the project ID from the transaction
      const projectCreatedEvent = receipt.logs.find((log: any) => {
        try {
          const parsed = contract.interface.parseLog(log);
          return parsed && parsed.name === 'ProjectCreated';
        } catch {
          return false;
        }
      });
      
      let projectId = null;
      if (projectCreatedEvent) {
        const parsed = contract.interface.parseLog(projectCreatedEvent);
        projectId = parsed?.args.projectId;
        console.log('Project created with ID:', projectId?.toString());
      }
      
      alert(`Project created successfully!${projectId ? ` Project ID: ${projectId}` : ''}`);
      setShowCreateForm(false);
      
      // Reset form
      setProjectTitle('');
      setProjectDescription('');
      setContractorAddress('');
      setAuditorAddress('');
      setMilestones([{ title: '', description: '', amount: '', estimatedDate: '' }]);
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects
      console.log('🔄 Reloading projects...');
      try {
        await loadProjects();
        console.log('✅ Projects reloaded successfully');
      } catch (error) {
        console.error('❌ Error reloading projects:', error);
        // Don't throw - just log the error, projects will load on next page refresh
      }
    } catch (error: any) {
      console.error('Error creating project:', error);
      alert('Failed to create project: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAllocateFunds = async (projectId: number) => {
    try {
      const amount = allocateFunds[projectId];
      if (!amount || parseFloat(amount) <= 0) {
        alert('Please enter valid amount');
        return;
      }
      
      const allocationAmount = parseFloat(amount);
      
      // Get project details to calculate total budget
      setLoading(true);
      const contract = await getPublicFundProjectContract(false);
      const projectDetails = await contract.getProjectDetails(projectId);
      const milestones = await contract.getProjectMilestones(projectId);
      
      // Calculate total budget from milestones
      let totalBudget = 0;
      for (let i = 0; i < milestones.length; i++) {
        totalBudget += parseFloat(formatAmount(milestones[i].fundAmount));
      }
      
      // Validate allocation amount
      if (allocationAmount !== totalBudget) {
        alert(`Allocation amount (${allocationAmount} ETH) must match total budget (${totalBudget} ETH).\n\nPlease allocate exactly ${totalBudget} ETH.`);
        setLoading(false);
        return;
      }
      
      // Check if already allocated
      const alreadyAllocated = parseFloat(formatAmount(projectDetails.allocatedFunds));
      if (alreadyAllocated > 0) {
        alert(`Project already has ${alreadyAllocated} ETH allocated. Cannot allocate more.`);
        setLoading(false);
        return;
      }
      
      // Ensure we're on the correct network
      await ensureCorrectNetwork();
      
      // Get contract with signer for transaction
      const contractWithSigner = await getPublicFundProjectContract(true);
      
      // Convert amount to wei
      const amountInWei = parseAmount(amount);
      
      console.log(`Allocating ${amount} ETH (${amountInWei.toString()} wei) to project ${projectId}`);
      
      const tx = await contractWithSigner.allocateFunds(projectId, {
        value: amountInWei
      });
      
      console.log('⏳ Waiting for transaction confirmation...');
      const receipt = await tx.wait();
      console.log('✅ Transaction confirmed:', receipt.hash);
      
      alert(`Successfully allocated ${amount} ETH to project!`);
      setAllocateFunds({ ...allocateFunds, [projectId]: '' });
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects
      console.log('🔄 Reloading projects after allocation...');
      try {
        await loadProjects();
        console.log('✅ Projects reloaded successfully');
      } catch (error) {
        console.error('❌ Error reloading projects:', error);
        // Don't throw - just log the error
      }
    } catch (error: any) {
      console.error('Error allocating funds:', error);
      alert('Failed to allocate funds: ' + (error.message || error.reason || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  const getTotalBudget = () => {
    return milestones.reduce((sum, m) => sum + (parseFloat(m.amount) || 0), 0);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <nav className="bg-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-4">
              <Link href="/" className="text-2xl font-bold text-primary-600">PFTUS</Link>
              <span className="text-gray-400">|</span>
              <span className="text-lg font-semibold text-gray-700">🏛️ Government Dashboard</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="flex items-center space-x-2 bg-primary-50 px-4 py-2 rounded-lg">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span className="text-sm font-medium">{formatAddress(walletAddress)}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  console.log('🔌 Button onClick triggered');
                  handleDisconnect();
                }}
                className="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm cursor-pointer"
                title="Disconnect Wallet"
                style={{ zIndex: 10 }}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Actions Bar */}
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">My Projects</h1>
          <button
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="bg-primary-600 text-white px-6 py-3 rounded-lg hover:bg-primary-700 transition-colors flex items-center space-x-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Create New Project</span>
          </button>
        </div>

        {/* Create Project Form */}
        {showCreateForm && (
          <div className="bg-white rounded-xl shadow-lg p-8 mb-8 animate-fade-in">
            <h2 className="text-2xl font-bold mb-6">Create New Project</h2>
            <form onSubmit={handleCreateProject}>
              {/* Basic Info */}
              <div className="grid md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                    placeholder="e.g., City Road Construction"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Total Budget: {getTotalBudget()} ETH
                  </label>
                  <div className="text-2xl font-bold text-primary-600">
                    {getTotalBudget()} ETH
                  </div>
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Project Description *
                </label>
                <textarea
                  required
                  rows={3}
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                  placeholder="Detailed project description..."
                />
              </div>

              <div className="grid md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Contractor Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={contractorAddress}
                    onChange={(e) => setContractorAddress(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent font-mono text-sm"
                    placeholder="0x..."
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Auditor Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={auditorAddress}
                    onChange={(e) => setAuditorAddress(e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent font-mono text-sm"
                    placeholder="0x..."
                  />
                </div>
              </div>

              {/* Milestones */}
              <div className="mb-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-semibold">Milestones</h3>
                  <button
                    type="button"
                    onClick={addMilestone}
                    className="text-primary-600 hover:text-primary-700 flex items-center space-x-1"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Add Milestone</span>
                  </button>
                </div>

                {milestones.map((milestone, index) => (
                  <div key={index} className="bg-gray-50 p-4 rounded-lg mb-4">
                    <div className="flex justify-between items-center mb-3">
                      <span className="font-medium text-gray-700">Milestone #{index + 1}</span>
                      {milestones.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeMilestone(index)}
                          className="text-red-600 hover:text-red-700"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid md:grid-cols-2 gap-4">
                      <input
                        type="text"
                        required
                        value={milestone.title}
                        onChange={(e) => updateMilestone(index, 'title', e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-lg"
                        placeholder="Milestone title"
                      />
                      <input
                        type="number"
                        step="0.001"
                        required
                        value={milestone.amount}
                        onChange={(e) => updateMilestone(index, 'amount', e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-lg"
                        placeholder="Amount (ETH)"
                      />
                      <input
                        type="date"
                        required
                        value={milestone.estimatedDate}
                        onChange={(e) => updateMilestone(index, 'estimatedDate', e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-lg"
                      />
                      <textarea
                        required
                        value={milestone.description}
                        onChange={(e) => updateMilestone(index, 'description', e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-lg"
                        placeholder="Description"
                        rows={1}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex space-x-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-primary-600 text-white px-8 py-3 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-50"
                >
                  {loading ? 'Creating...' : 'Create Project'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="bg-gray-200 text-gray-700 px-8 py-3 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Projects List */}
        {loading && projects.length === 0 ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading projects...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-white rounded-xl shadow-lg p-12 text-center">
            <div className="text-6xl mb-4">📋</div>
            <h3 className="text-xl font-semibold text-gray-700 mb-2">No Projects Yet</h3>
            <p className="text-gray-500">Create your first project to get started</p>
          </div>
        ) : (
          <div className="grid gap-6">
            {projects.map((project) => (
              <div key={project.projectId} className="bg-white rounded-xl shadow-lg p-6 card-hover">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <div className="flex items-center space-x-3 mb-2">
                      <h3 className="text-xl font-bold text-gray-900">{project.title}</h3>
                      <span className={`px-3 py-1 rounded-full text-xs font-medium text-white ${getStatusColor(project.status, 'project')}`}>
                        {getProjectStatusLabel(project.status)}
                      </span>
                    </div>
                    <p className="text-gray-600">{project.description}</p>
                  </div>
                  <Link 
                    href={`/explorer/${project.projectId}`}
                    className="text-primary-600 hover:text-primary-700 flex items-center space-x-1"
                  >
                    <span>View Details</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>

                <div className="grid md:grid-cols-4 gap-4 mb-4">
                  <div className="bg-blue-50 p-4 rounded-lg">
                    <div className="text-sm text-gray-600 mb-1">Allocated</div>
                    <div className="text-xl font-bold text-blue-600">{formatAmount(project.allocatedFunds)} ETH</div>
                  </div>
                  <div className="bg-green-50 p-4 rounded-lg">
                    <div className="text-sm text-gray-600 mb-1">Spent</div>
                    <div className="text-xl font-bold text-green-600">{formatAmount(project.spentFunds)} ETH</div>
                  </div>
                  <div className="bg-purple-50 p-4 rounded-lg">
                    <div className="text-sm text-gray-600 mb-1">Remaining</div>
                    <div className="text-xl font-bold text-purple-600">{formatAmount(project.remainingFunds)} ETH</div>
                  </div>
                  <div className="bg-orange-50 p-4 rounded-lg">
                    <div className="text-sm text-gray-600 mb-1">Project ID</div>
                    <div className="text-xl font-bold text-orange-600">#{project.projectId}</div>
                  </div>
                </div>

                {/* Allocate Funds */}
                {project.status === 0 && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                    <div className="mb-2">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Allocate Funds
                        {projectBudgets[project.projectId] && (
                          <span className="text-gray-500 ml-2">
                            (Total Budget: {projectBudgets[project.projectId]} ETH)
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="flex items-center space-x-4">
                      <div className="flex-1">
                        <input
                          type="number"
                          step="0.001"
                          value={allocateFunds[project.projectId] || ''}
                          onChange={(e) => setAllocateFunds({ ...allocateFunds, [project.projectId]: e.target.value })}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                          placeholder={`Amount to allocate (ETH)${projectBudgets[project.projectId] ? ` - Should be ${projectBudgets[project.projectId]} ETH` : ''}`}
                        />
                        {projectBudgets[project.projectId] && (
                          <p className="text-xs text-gray-600 mt-1">
                            💡 Enter exactly {projectBudgets[project.projectId]} ETH to match total milestone budget
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => handleAllocateFunds(project.projectId)}
                        disabled={loading}
                        className="bg-primary-600 text-white px-6 py-2 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        Allocate Funds
                      </button>
                    </div>
                  </div>
                )}

                <div className="text-sm text-gray-500 mt-4">
                  Created: {new Date(project.createdAt * 1000).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

