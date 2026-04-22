'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  connectWallet,
  disconnectWallet, 
  formatAddress, 
  getPublicFundProjectContract,
  formatAmount,
  getMilestoneStatusLabel,
  getStatusColor
} from '@/utils/web3';
import { uploadProofDocument } from '@/utils/ipfs';

interface Milestone {
  milestoneId: number;
  title: string;
  description: string;
  fundAmount: bigint;
  status: number;
  proofHash: string;
  requestedAt: number;
  rejectionReason: string;
}

interface Project {
  projectId: number;
  title: string;
  description: string;
  milestones: Milestone[];
}

export default function ContractorDashboard() {
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingProof, setUploadingProof] = useState<{ [key: string]: boolean }>({});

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

  useEffect(() => {
    if (walletAddress) {
      console.log('🔄 Wallet address changed, reloading projects...');
      loadMyProjects();
    }
  }, [walletAddress]);

  const initWallet = async () => {
    try {
      const wallet = await connectWallet();
      setWalletAddress(wallet.address);
      // loadMyProjects will be called by useEffect when walletAddress is set
    } catch (error) {
      console.error('Wallet connection failed:', error);
    }
  };

  const handleDisconnect = () => {
    disconnectWallet();
    setWalletAddress('');
  };

  const loadMyProjects = async () => {
    try {
      setLoading(true);
      
      // First ensure correct network
      try {
        const { ensureCorrectNetwork } = await import('@/utils/web3');
        await ensureCorrectNetwork();
      } catch (netError: any) {
        console.error('Network check error:', netError);
        // Continue but show specific error if check fails later
      }
      
      if (!walletAddress) {
        console.log('⚠️ No wallet address - cannot load projects');
        setProjects([]);
        setLoading(false);
        return;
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
      try {
        const code = await provider.getCode(contractAddress);
        console.log(`🔍 Checking contract at ${contractAddress}`);
        
        if (code.length < 10) {
          throw new Error('No contract code found at this address on the current network.');
        }
      } catch (error: any) {
        console.error('Contract access error:', error);
        
        const network = await provider.getNetwork();
        let errorMsg = `⚠️ Cannot access contract on network "${network.name}" (Chain ID: ${network.chainId}).\n\n`;
        errorMsg += `Target Address: ${contractAddress}\n\n`;
        errorMsg += 'REASON: Contract not found on this network.\n';
        errorMsg += 'ACTION: Switch MetaMask to "Hardhat Local" or run "npm run deploy:local".';
        
        alert(errorMsg);
        setProjects([]);
        setLoading(false);
        return;
      }
      
      const allProjects = await contract.getAllProjects();
      console.log(`📋 Found ${allProjects.length} total projects`);
      
      // Filter projects where connected wallet is contractor
      const contractorAddressLower = walletAddress.toLowerCase();
      console.log('🔍 Filtering for contractor address:', contractorAddressLower);
      
      const filteredProjects = allProjects.filter((p: any) => {
        const projectContractor = p.contractorAddress.toLowerCase();
        const matches = projectContractor === contractorAddressLower;
        console.log(`  Project ${p.projectId}: contractor=${projectContractor}, matches=${matches}`);
        return matches;
      });
      
      console.log(`✅ Found ${filteredProjects.length} projects for this contractor`);
      
      const myProjects = await Promise.all(
        filteredProjects.map(async (p: any) => {
          try {
            console.log(`  Processing project ${p.projectId}...`);
            const milestones = await contract.getProjectMilestones(p.projectId);
            console.log(`    Found ${milestones.length} milestones`);
            return {
              projectId: Number(p.projectId),
              title: p.title,
              description: p.description,
              milestones: milestones.map((m: any) => ({
                milestoneId: Number(m.milestoneId),
                title: m.title,
                description: m.description,
                fundAmount: m.fundAmount,
                status: Number(m.status),
                proofHash: m.proofHash,
                requestedAt: Number(m.requestedAt),
                rejectionReason: m.rejectionReason,
              })),
            };
          } catch (error) {
            console.error(`Error processing project ${p.projectId}:`, error);
            return null;
          }
        })
      );
      
      const validProjects = myProjects.filter(p => p !== null);
      console.log(`✅ Loaded ${validProjects.length} valid projects`);
      setProjects(validProjects);
    } catch (error) {
      console.error('❌ Error loading projects:', error);
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestMilestone = async (projectId: number, milestoneId: number) => {
    try {
      setLoading(true);
      console.log(`📝 Requesting milestone ${milestoneId} for project ${projectId}...`);
      
      // Ensure we're on the correct network
      const { ensureCorrectNetwork } = await import('@/utils/web3');
      await ensureCorrectNetwork();
      
      const contract = await getPublicFundProjectContract(true);
      
      console.log('⏳ Sending transaction...');
      const tx = await contract.requestMilestoneRelease(projectId, milestoneId);
      
      console.log('⏳ Waiting for transaction confirmation...');
      const receipt = await tx.wait();
      console.log('✅ Transaction confirmed:', receipt.hash);
      
      alert('Milestone requested successfully!');
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects
      console.log('🔄 Reloading projects after milestone request...');
      try {
        await loadMyProjects();
        console.log('✅ Projects reloaded successfully');
      } catch (error) {
        console.error('❌ Error reloading projects:', error);
        // Don't throw - just log the error
      }
    } catch (error: any) {
      console.error('❌ Error requesting milestone:', error);
      alert('Failed to request milestone: ' + (error.message || error.reason || 'Unknown error'));
    } finally {
      console.log('🏁 Finished milestone request, clearing loading state');
      setLoading(false);
    }
  };

  const handleSubmitProof = async (projectId: number, milestoneId: number, file: File, milestoneStatus?: number) => {
    const key = `${projectId}-${milestoneId}`;
    try {
      setUploadingProof({ ...uploadingProof, [key]: true });
      console.log(`📤 Uploading proof for milestone ${milestoneId} of project ${projectId}...`);
      
      // Upload to IPFS
      console.log('⏳ Uploading to IPFS...');
      const { ipfsHash, contentHash } = await uploadProofDocument(file);
      console.log('✅ IPFS upload complete. Hash:', ipfsHash);
      
      // Ensure we're on the correct network
      const { ensureCorrectNetwork } = await import('@/utils/web3');
      await ensureCorrectNetwork();
      
      // Submit proof hash to contract
      const contract = await getPublicFundProjectContract(true);
      
      // Check if milestone is rejected (status 4) - use resubmitMilestone instead
      const isRejected = milestoneStatus === 4;
      
      if (isRejected) {
        console.log('🔄 Milestone is rejected - using resubmitMilestone...');
      } else {
        console.log('⏳ Submitting proof to contract...');
      }
      
      const tx = isRejected 
        ? await contract.resubmitMilestone(projectId, milestoneId, ipfsHash)
        : await contract.submitProof(projectId, milestoneId, ipfsHash);
      
      console.log('⏳ Waiting for transaction confirmation...');
      const receipt = await tx.wait();
      console.log('✅ Transaction confirmed:', receipt.hash);
      
      // Clear uploading state immediately after transaction
      console.log('🏁 Clearing upload state');
      setUploadingProof((prev) => ({ ...prev, [key]: false }));
      
      alert(isRejected ? 'Proof resubmitted successfully!' : 'Proof submitted successfully!');
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects (don't wait for it - do it in background)
      console.log('🔄 Reloading projects after proof submission...');
      loadMyProjects().then(() => {
        console.log('✅ Projects reloaded successfully');
      }).catch((error) => {
        console.error('❌ Error reloading projects:', error);
        // Don't block - just log the error
      });
    } catch (error: any) {
      console.error('❌ Error submitting proof:', error);
      // Clear uploading state on error too
      setUploadingProof((prev) => ({ ...prev, [key]: false }));
      alert('Failed to submit proof: ' + (error.message || error.reason || 'Unknown error'));
    }
  };

  const handleFileUpload = (projectId: number, milestoneId: number, e: React.ChangeEvent<HTMLInputElement>, milestoneStatus?: number) => {
    const file = e.target.files?.[0];
    if (file) {
      handleSubmitProof(projectId, milestoneId, file, milestoneStatus);
    }
  };

  const getMilestoneActionButton = (project: Project, milestone: Milestone) => {
    const key = `${project.projectId}-${milestone.milestoneId}`;
    
    switch (milestone.status) {
      case 0: // Pending
        return (
          <button
            onClick={() => handleRequestMilestone(project.projectId, milestone.milestoneId)}
            disabled={loading}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 text-sm"
          >
            Request Release
          </button>
        );
      
      case 1: // In Progress
        return (
          <div>
            <input
              type="file"
              id={`file-${key}`}
              className="hidden"
              onChange={(e) => handleFileUpload(project.projectId, milestone.milestoneId, e, milestone.status)}
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            />
            <label
              htmlFor={`file-${key}`}
              className={`bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors cursor-pointer inline-block text-sm ${uploadingProof[key] ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {uploadingProof[key] ? 'Uploading...' : 'Upload Proof'}
            </label>
          </div>
        );
      
      case 2: // Under Review
        return (
          <span className="text-sm text-orange-600 font-medium">⏳ Awaiting Approval</span>
        );
      
      case 3: // Approved
        return (
          <span className="text-sm text-green-600 font-medium flex items-center">
            <svg className="w-5 h-5 mr-1" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
            </svg>
            Approved & Paid
          </span>
        );
      
      case 4: // Rejected
        return (
          <div className="flex flex-col items-start space-y-2">
            <span className="text-sm text-red-600 font-medium">❌ Rejected</span>
            <input
              type="file"
              id={`file-resubmit-${key}`}
              className="hidden"
              onChange={(e) => handleFileUpload(project.projectId, milestone.milestoneId, e, milestone.status)}
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            />
            <label
              htmlFor={`file-resubmit-${key}`}
              className="bg-yellow-600 text-white px-3 py-1 rounded text-xs hover:bg-yellow-700 transition-colors cursor-pointer"
            >
              Resubmit
            </label>
          </div>
        );
      
      default:
        return null;
    }
  };

  const getProjectProgress = (milestones: Milestone[]) => {
    const approved = milestones.filter(m => m.status === 3).length;
    return (approved / milestones.length) * 100;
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
              <span className="text-lg font-semibold text-gray-700">🏗️ Contractor Dashboard</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="flex items-center space-x-2 bg-purple-50 px-4 py-2 rounded-lg">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span className="text-sm font-medium">{formatAddress(walletAddress)}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  console.log('🔌 Disconnect button clicked (contractor)');
                  handleDisconnect();
                }}
                className="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm cursor-pointer"
                title="Disconnect Wallet"
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">My Projects</h1>

        {loading && projects.length === 0 ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading projects...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-white rounded-xl shadow-lg p-12 text-center">
            <div className="text-6xl mb-4">🏗️</div>
            <h3 className="text-xl font-semibold text-gray-700 mb-2">No Projects Assigned</h3>
            <p className="text-gray-500">You haven't been assigned to any projects yet</p>
          </div>
        ) : (
          <div className="space-y-6">
            {projects.map((project) => (
              <div key={project.projectId} className="bg-white rounded-xl shadow-lg p-6">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900 mb-2">{project.title}</h2>
                    <p className="text-gray-600">{project.description}</p>
                  </div>
                  <Link 
                    href={`/explorer/${project.projectId}`}
                    className="text-purple-600 hover:text-purple-700 flex items-center space-x-1"
                  >
                    <span>View Public</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                  </Link>
                </div>

                {/* Progress Bar */}
                <div className="mb-6">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm font-medium text-gray-700">Project Progress</span>
                    <span className="text-sm font-medium text-gray-900">{getProjectProgress(project.milestones).toFixed(0)}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-3">
                    <div 
                      className="bg-gradient-to-r from-purple-500 to-purple-600 h-3 rounded-full progress-bar"
                      style={{ width: `${getProjectProgress(project.milestones)}%` }}
                    ></div>
                  </div>
                </div>

                {/* Milestones */}
                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-900 mb-3">Milestones</h3>
                  {project.milestones.map((milestone) => (
                    <div key={milestone.milestoneId} className="bg-gray-50 rounded-lg p-4 border-l-4 border-purple-500">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex-1">
                          <div className="flex items-center space-x-3 mb-2">
                            <h4 className="font-semibold text-gray-900">
                              #{milestone.milestoneId + 1} {milestone.title}
                            </h4>
                            <span className={`px-2 py-1 rounded-full text-xs font-medium text-white ${getStatusColor(milestone.status, 'milestone')}`}>
                              {getMilestoneStatusLabel(milestone.status)}
                            </span>
                          </div>
                          <p className="text-sm text-gray-600 mb-2">{milestone.description}</p>
                          <div className="flex items-center space-x-4 text-sm">
                            <span className="text-gray-700 font-medium">
                              💰 {formatAmount(milestone.fundAmount)} ETH
                            </span>
                            {milestone.proofHash && (
                              <span className="text-green-600 flex items-center">
                                <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                                </svg>
                                Proof Submitted
                              </span>
                            )}
                          </div>
                          {milestone.rejectionReason && (
                            <div className="mt-2 bg-red-50 border border-red-200 rounded p-2">
                              <p className="text-sm text-red-700">
                                <strong>Rejection Reason:</strong> {milestone.rejectionReason}
                              </p>
                            </div>
                          )}
                        </div>
                        <div className="ml-4">
                          {getMilestoneActionButton(project, milestone)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Summary */}
                <div className="mt-6 pt-6 border-t border-gray-200">
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                      <div className="text-2xl font-bold text-gray-900">
                        {project.milestones.filter(m => m.status === 3).length}/{project.milestones.length}
                      </div>
                      <div className="text-sm text-gray-600">Milestones Completed</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-green-600">
                        {formatAmount(
                          project.milestones
                            .filter(m => m.status === 3)
                            .reduce((sum, m) => sum + m.fundAmount, BigInt(0))
                        )} ETH
                      </div>
                      <div className="text-sm text-gray-600">Funds Received</div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-purple-600">
                        {formatAmount(
                          project.milestones.reduce((sum, m) => sum + m.fundAmount, BigInt(0))
                        )} ETH
                      </div>
                      <div className="text-sm text-gray-600">Total Budget</div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

