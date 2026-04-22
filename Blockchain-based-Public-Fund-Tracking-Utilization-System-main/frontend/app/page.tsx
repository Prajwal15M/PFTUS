'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { connectWallet, disconnectWallet, formatAddress } from '@/utils/web3';

export default function Home() {
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [connecting, setConnecting] = useState(false);

  const handleConnect = async () => {
    try {
      setConnecting(true);
      const wallet = await connectWallet();
      setWalletAddress(wallet.address);
    } catch (error) {
      console.error('Connection error:', error);
      alert('Failed to connect wallet. Please install MetaMask.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectWallet();
    setWalletAddress('');
  };

  useEffect(() => {
    // Check if already connected
    if (typeof window !== 'undefined' && window.ethereum) {
      // Get initial account
      window.ethereum.request({ method: 'eth_accounts' }).then((accounts: string[]) => {
        if (accounts.length > 0) {
          setWalletAddress(accounts[0]);
        }
      });

      // Listen for account changes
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

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <nav className="bg-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <h1 className="text-2xl font-bold text-primary-600">PFTUS</h1>
            </div>
            <div>
              {walletAddress ? (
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
                      console.log('🔌 Disconnect button clicked (home page)');
                      handleDisconnect();
                    }}
                    className="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-300 transition-colors text-sm cursor-pointer"
                    title="Disconnect Wallet"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleConnect}
                  disabled={connecting}
                  className="bg-primary-600 text-white px-6 py-2 rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-50"
                >
                  {connecting ? 'Connecting...' : 'Connect Wallet'}
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center mb-16 animate-fade-in">
          <h1 className="text-5xl font-bold text-gray-900 mb-4">
            Public Fund Tracking & Utilization System
          </h1>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">
            Bringing transparency, accountability, and public trust to government fund allocation
            through blockchain technology.
          </p>
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-3 gap-8 mb-16">
          <div className="bg-white p-8 rounded-xl shadow-lg card-hover">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">Milestone-Based Escrow</h3>
            <p className="text-gray-600">Funds released only on verifiable progress milestones, preventing misuse.</p>
          </div>

          <div className="bg-white p-8 rounded-xl shadow-lg card-hover">
            <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">Zero-Knowledge Proofs</h3>
            <p className="text-gray-600">Verify spending without exposing sensitive invoice details.</p>
          </div>

          <div className="bg-white p-8 rounded-xl shadow-lg card-hover">
            <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">NFT Approval Stamps</h3>
            <p className="text-gray-600">Unique verification tokens for each approved milestone.</p>
          </div>
        </div>

        {/* Dashboard Links */}
        <div className="bg-white rounded-2xl shadow-xl p-8">
          <h2 className="text-3xl font-bold text-center mb-8">Access Dashboard</h2>
          <div className="grid md:grid-cols-4 gap-6">
            <Link href="/government" className="block group">
              <div className="bg-gradient-to-br from-blue-500 to-blue-600 p-6 rounded-xl text-white hover:shadow-2xl transition-all transform hover:-translate-y-1">
                <div className="text-4xl mb-3">🏛️</div>
                <h3 className="text-xl font-bold mb-2">Government</h3>
                <p className="text-blue-100 text-sm">Create projects & allocate funds</p>
              </div>
            </Link>

            <Link href="/contractor" className="block group">
              <div className="bg-gradient-to-br from-purple-500 to-purple-600 p-6 rounded-xl text-white hover:shadow-2xl transition-all transform hover:-translate-y-1">
                <div className="text-4xl mb-3">🏗️</div>
                <h3 className="text-xl font-bold mb-2">Contractor</h3>
                <p className="text-purple-100 text-sm">Request milestone funds</p>
              </div>
            </Link>

            <Link href="/auditor" className="block group">
              <div className="bg-gradient-to-br from-green-500 to-green-600 p-6 rounded-xl text-white hover:shadow-2xl transition-all transform hover:-translate-y-1">
                <div className="text-4xl mb-3">✅</div>
                <h3 className="text-xl font-bold mb-2">Auditor</h3>
                <p className="text-green-100 text-sm">Verify & approve milestones</p>
              </div>
            </Link>

            <Link href="/explorer" className="block group">
              <div className="bg-gradient-to-br from-orange-500 to-orange-600 p-6 rounded-xl text-white hover:shadow-2xl transition-all transform hover:-translate-y-1">
                <div className="text-4xl mb-3">🌐</div>
                <h3 className="text-xl font-bold mb-2">Public Explorer</h3>
                <p className="text-orange-100 text-sm">View transparent fund flow</p>
              </div>
            </Link>
          </div>
        </div>

        {/* Stats Section */}
        <div className="grid md:grid-cols-4 gap-6 mt-16">
          <div className="bg-white p-6 rounded-xl shadow-lg text-center">
            <div className="text-3xl font-bold text-blue-600">100%</div>
            <div className="text-gray-600 mt-2">Transparency</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-lg text-center">
            <div className="text-3xl font-bold text-green-600">Real-time</div>
            <div className="text-gray-600 mt-2">Tracking</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-lg text-center">
            <div className="text-3xl font-bold text-purple-600">Immutable</div>
            <div className="text-gray-600 mt-2">Records</div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-lg text-center">
            <div className="text-3xl font-bold text-orange-600">Zero</div>
            <div className="text-gray-600 mt-2">Misappropriation</div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-gray-900 text-white py-8 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-gray-400">
            © 2025 PFTUS - Blockchain-based Public Fund Tracking & Utilization System
          </p>
          <p className="text-gray-500 text-sm mt-2">
            Built for transparency, accountability, and public trust in governance
          </p>
        </div>
      </footer>
    </main>
  );
}

