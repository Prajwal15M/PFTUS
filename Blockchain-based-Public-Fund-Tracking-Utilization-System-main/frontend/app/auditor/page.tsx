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
import { getIPFSUrl } from '@/utils/ipfs';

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
  contractorAddress: string;
  milestones: Milestone[];
}

export default function AuditorDashboard() {
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState<{project: Project, milestone: Milestone} | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);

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
      
      console.log('🔍 Loading projects for auditor:', walletAddress);
      const allProjects = await contract.getAllProjects();
      console.log(`📋 Found ${allProjects.length} total projects`);
      
      // Filter projects where connected wallet is auditor
      const auditorAddressLower = walletAddress.toLowerCase();
      console.log('🔍 Filtering for auditor address:', auditorAddressLower);
      
      const filteredProjects = allProjects.filter((p: any) => {
        const projectAuditor = p.auditorAddress.toLowerCase();
        const matches = projectAuditor === auditorAddressLower;
        console.log(`  Project ${p.projectId}: auditor=${projectAuditor}, matches=${matches}`);
        return matches;
      });
      
      console.log(`✅ Found ${filteredProjects.length} projects for this auditor`);
      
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
              contractorAddress: p.contractorAddress,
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

  const handleApproveMilestone = async (projectId: number, milestoneId: number) => {
    if (!confirm('Are you sure you want to approve this milestone? Funds will be released to the contractor.')) {
      return;
    }

    try {
      setLoading(true);
      console.log(`✅ Approving milestone ${milestoneId} for project ${projectId}...`);
      
      // Ensure we're on the correct network
      const { ensureCorrectNetwork } = await import('@/utils/web3');
      await ensureCorrectNetwork();
      
      const contract = await getPublicFundProjectContract(true);
      
      console.log('⏳ Sending approval transaction...');
      const tx = await contract.approveMilestone(projectId, milestoneId);
      
      console.log('⏳ Waiting for transaction confirmation...');
      const receipt = await tx.wait();
      console.log('✅ Transaction confirmed:', receipt.hash);
      
      // Clear loading state immediately after transaction
      console.log('🏁 Clearing loading state');
      setLoading(false);
      
      alert('Milestone approved successfully! Funds released and NFT minted.');
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects (don't wait for it - do it in background)
      console.log('🔄 Reloading projects after approval...');
      loadMyProjects().then(() => {
        console.log('✅ Projects reloaded successfully');
      }).catch((error) => {
        console.error('❌ Error reloading projects:', error);
        // Don't block - just log the error
      });
    } catch (error: any) {
      console.error('❌ Error approving milestone:', error);
      // Clear loading state on error too
      setLoading(false);
      alert('Failed to approve milestone: ' + (error.message || error.reason || 'Unknown error'));
    }
  };

  const handleRejectMilestone = async () => {
    if (!selectedMilestone) return;
    if (!rejectionReason.trim()) {
      alert('Please provide a rejection reason');
      return;
    }

    try {
      setLoading(true);
      const projectId = selectedMilestone.project.projectId;
      const milestoneId = selectedMilestone.milestone.milestoneId;
      
      console.log(`❌ Rejecting milestone ${milestoneId} for project ${projectId}...`);
      console.log(`   Reason: ${rejectionReason}`);
      
      // Ensure we're on the correct network
      const { ensureCorrectNetwork } = await import('@/utils/web3');
      await ensureCorrectNetwork();
      
      const contract = await getPublicFundProjectContract(true);
      
      console.log('⏳ Sending rejection transaction...');
      const tx = await contract.rejectMilestone(
        projectId,
        milestoneId,
        rejectionReason
      );
      
      console.log('⏳ Waiting for transaction confirmation...');
      const receipt = await tx.wait();
      console.log('✅ Transaction confirmed:', receipt.hash);
      
      // Clear loading state immediately after transaction
      console.log('🏁 Clearing loading state');
      setLoading(false);
      
      // Clear modal state immediately
      setShowRejectModal(false);
      setRejectionReason('');
      setSelectedMilestone(null);
      
      alert('Milestone rejected. Contractor can resubmit with corrections.');
      
      // Wait a moment for blockchain state to update
      console.log('⏳ Waiting for blockchain state to update...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Reload projects (don't wait for it - do it in background)
      console.log('🔄 Reloading projects after rejection...');
      loadMyProjects().then(() => {
        console.log('✅ Projects reloaded successfully');
      }).catch((error) => {
        console.error('❌ Error reloading projects:', error);
        // Don't block - just log the error
      });
    } catch (error: any) {
      console.error('❌ Error rejecting milestone:', error);
      // Clear loading state on error too
      setLoading(false);
      alert('Failed to reject milestone: ' + (error.message || error.reason || 'Unknown error'));
    }
  };

  const openRejectModal = (project: Project, milestone: Milestone) => {
    setSelectedMilestone({ project, milestone });
    setShowRejectModal(true);
  };

  const getPendingReviews = () => {
    return projects.reduce((count, project) => {
      return count + project.milestones.filter(m => m.status === 2).length;
    }, 0);
  };

  const getTotalApproved = () => {
    return projects.reduce((count, project) => {
      return count + project.milestones.filter(m => m.status === 3).length;
    }, 0);
  };

  const getTotalRejected = () => {
    return projects.reduce((count, project) => {
      return count + project.milestones.filter(m => m.status === 4).length;
    }, 0);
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
              <span className="text-lg font-semibold text-gray-700">✅ Auditor Dashboard</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="flex items-center space-x-2 bg-green-50 px-4 py-2 rounded-lg">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span className="text-sm font-medium">{formatAddress(walletAddress)}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  console.log('🔌 Disconnect button clicked (auditor)');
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
        {/* Stats */}
        <div className="grid md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Total Projects</p>
                <p className="text-3xl font-bold text-gray-900">{projects.length}</p>
              </div>
              <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z"/>
                  <path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3z" clipRule="evenodd"/>
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Pending Reviews</p>
                <p className="text-3xl font-bold text-orange-600">{getPendingReviews()}</p>
              </div>
              <div className="w-12 h-12 bg-orange-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-orange-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd"/>
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Approved</p>
                <p className="text-3xl font-bold text-green-600">{getTotalApproved()}</p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
                </svg>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Rejected</p>
                <p className="text-3xl font-bold text-red-600">{getTotalRejected()}</p>
              </div>
              <div className="w-12 h-12 bg-red-100 rounded-lg flex items-center justify-center">
                <svg className="w-6 h-6 text-red-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/>
                </svg>
              </div>
            </div>
          </div>
        </div>

        <h1 className="text-3xl font-bold text-gray-900 mb-8">Projects to Audit</h1>

        {loading && projects.length === 0 ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading projects...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-white rounded-xl shadow-lg p-12 text-center">
            <div className="text-6xl mb-4">✅</div>
            <h3 className="text-xl font-semibold text-gray-700 mb-2">No Projects Assigned</h3>
            <p className="text-gray-500">You haven't been assigned as auditor for any projects yet</p>
          </div>
        ) : (
          <div className="space-y-6">
            {projects.map((project) => (
              <div key={project.projectId} className="bg-white rounded-xl shadow-lg p-6">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900 mb-2">{project.title}</h2>
                    <p className="text-gray-600 mb-2">{project.description}</p>
                    <p className="text-sm text-gray-500">
                      Contractor: <span className="font-mono">{formatAddress(project.contractorAddress)}</span>
                    </p>
                  </div>
                  <Link 
                    href={`/explorer/${project.projectId}`}
                    className="text-green-600 hover:text-green-700 flex items-center space-x-1"
                  >
                    <span>View Public</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                  </Link>
                </div>

                {/* Milestones for Review */}
                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-900">Milestones</h3>
                  {project.milestones.map((milestone) => (
                    <div 
                      key={milestone.milestoneId} 
                      className={`rounded-lg p-4 border-l-4 ${
                        milestone.status === 2 ? 'bg-orange-50 border-orange-500' : 
                        milestone.status === 3 ? 'bg-green-50 border-green-500' :
                        milestone.status === 4 ? 'bg-red-50 border-red-500' :
                        'bg-gray-50 border-gray-300'
                      }`}
                    >
                      <div className="flex justify-between items-start">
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
                          <div className="flex items-center space-x-4 text-sm mb-3">
                            <span className="text-gray-700 font-medium">
                              💰 {formatAmount(milestone.fundAmount)} ETH
                            </span>
                            {milestone.requestedAt > 0 && (
                              <span className="text-gray-500">
                                Requested: {new Date(milestone.requestedAt * 1000).toLocaleDateString()}
                              </span>
                            )}
                          </div>

                          {/* Proof Document */}
                          {milestone.proofHash && (
                            <div className="bg-white border border-gray-200 rounded p-3 mb-3">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center space-x-2">
                                  <svg className="w-5 h-5 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd"/>
                                  </svg>
                                  <span className="text-sm font-medium text-gray-700">Proof Document</span>
                                </div>
                                <a
                                  href={getIPFSUrl(milestone.proofHash)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:text-blue-700 text-sm flex items-center space-x-1"
                                >
                                  <span>View Document</span>
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                  </svg>
                                </a>
                              </div>
                              <p className="text-xs text-gray-500 mt-1 font-mono break-all">
                                IPFS: {milestone.proofHash.slice(0, 20)}...
                              </p>
                            </div>
                          )}

                          {/* Rejection Reason */}
                          {milestone.rejectionReason && (
                            <div className="bg-red-100 border border-red-300 rounded p-2">
                              <p className="text-sm text-red-700">
                                <strong>Previous Rejection:</strong> {milestone.rejectionReason}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="ml-4 flex flex-col space-y-2">
                          {milestone.status === 2 && (
                            <>
                              <button
                                onClick={() => handleApproveMilestone(project.projectId, milestone.milestoneId)}
                                disabled={loading}
                                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 text-sm flex items-center space-x-1 whitespace-nowrap"
                              >
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                                </svg>
                                <span>Approve</span>
                              </button>
                              <button
                                onClick={() => openRejectModal(project, milestone)}
                                disabled={loading}
                                className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 text-sm flex items-center space-x-1 whitespace-nowrap"
                              >
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd"/>
                                </svg>
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                          {milestone.status === 3 && (
                            <span className="text-sm text-green-600 font-medium flex items-center">
                              <svg className="w-5 h-5 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
                              </svg>
                              Approved
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full mx-4">
            <h3 className="text-xl font-bold text-gray-900 mb-4">Reject Milestone</h3>
            <p className="text-gray-600 mb-4">
              Please provide a clear reason for rejection so the contractor can make corrections.
            </p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              rows={4}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent mb-4"
              placeholder="E.g., Proof document is incomplete, measurements don't match specifications..."
            />
            <div className="flex space-x-3">
              <button
                onClick={handleRejectMilestone}
                disabled={loading || !rejectionReason.trim()}
                className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {loading ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
              <button
                onClick={() => {
                  setShowRejectModal(false);
                  setRejectionReason('');
                  setSelectedMilestone(null);
                }}
                disabled={loading}
                className="flex-1 bg-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

