// Dashboard JavaScript
const API_BASE = '/api';

// Escape HTML to prevent XSS
function escapeHtml(str) {
  if (str == null) return '';
  const s = String(str);
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

// DOM Elements
let scanHistory = [];
let leads = [];
let discoveredBusinesses = [];
let showConvertedLeads = false;

// Initialize dashboard
document.addEventListener('DOMContentLoaded', function() {
    loadData();
    setInterval(loadData, 10000); // Refresh every 10 seconds
    setInterval(updateQueueStatus, 3000); // Poll queue status when discovering
});

// Load data from API
async function loadData() {
    try {
        const leadsUrl = `${API_BASE}/leads` + (showConvertedLeads ? '?all=1' : '');
        const [healthRes, historyRes, leadsRes] = await Promise.all([
            fetch(`${API_BASE}/health`),
            fetch(`${API_BASE}/history`),
            fetch(leadsUrl)
        ]);

        const health = await healthRes.json();
        const history = await historyRes.json();
        const leadsData = await leadsRes.json();

        scanHistory = history.scans || [];
        leads = leadsData.leads || [];

        updateStats(health, leadsData);
        updateRecentScans();
        updateLeadsList();
        
    } catch (error) {
        console.error('Error loading data:', error);
    }
}

// Update statistics
function updateStats(health, leadsData) {
    document.getElementById('totalScans').textContent = health?.scans ?? 0;
    document.getElementById('potentialRevenue').textContent = `€${leadsData?.potentialRevenue ?? 0}`;
    document.getElementById('activeLeads').textContent = leadsData?.total ?? 0;
    const countEl = document.getElementById('leadsCount');
    if (countEl) countEl.textContent = leadsData?.total ?? 0;
    const usage = health?.placesUsage;
    const usageEl = document.getElementById('placesUsageDisplay');
    if (usageEl && usage) {
        usageEl.textContent = `${usage.remaining}/${usage.dailyLimit} Discover left today`;
        usageEl.className = usage.remaining === 0 ? 'text-red-600 text-xs font-medium' : 'text-gray-500 text-xs';
    }
    const avgEl = document.getElementById('avgScore');
    if (avgEl) {
        if (scanHistory.length > 0) {
            const avgScore = scanHistory.reduce((sum, scan) => sum + (scan.score || 0), 0) / scanHistory.length;
            avgEl.textContent = `${avgScore.toFixed(1)}/15`;
        } else {
            avgEl.textContent = '0/15';
        }
    }
}

// Update recent scans list
function updateRecentScans() {
    const container = document.getElementById('recentScans');
    if (scanHistory.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-8">No scans yet. Analyze a website to see results here.</p>';
        return;
    }

    const recent = scanHistory.slice(0, 5);
    container.innerHTML = recent.map(scan => {
        const displayName = scan.businessName || scan.url || '';
        const truncatedName = displayName.slice(0, 30) + (displayName.length > 30 ? '...' : '');
        const truncatedUrl = (scan.url || '').slice(0, 40) + ((scan.url || '').length > 40 ? '...' : '');
        return `
        <div class="border border-gray-200 rounded-lg p-4 hover:bg-gray-50">
            <div class="flex justify-between items-start mb-2">
                <div class="font-semibold truncate" title="${escapeHtml(displayName)}">
                    ${escapeHtml(truncatedName)}
                </div>
                <span class="${getScoreClass(scan.score)} score-badge">
                    ${scan.score ?? 0}/15
                </span>
            </div>
            <div class="text-sm text-gray-600 mb-2 truncate" title="${escapeHtml(scan.url)}">
                ${escapeHtml(truncatedUrl)}
            </div>
            <div class="text-xs text-gray-500 mb-3">
                ${escapeHtml(scan.summary || 'No summary')}
            </div>
            <div class="flex flex-wrap gap-2">
                <button onclick="downloadReport('${escapeHtml(scan.id)}')" 
                        class="text-sm bg-indigo-600 text-white px-3 py-1.5 rounded hover:bg-indigo-700 font-medium">
                    <i class="fas fa-file-download mr-1"></i> Report
                </button>
                ${(scan.score ?? 15) < 10 ? `
                <button onclick="viewLeadDetails('${escapeHtml(scan.id)}')" 
                        class="text-sm bg-blue-600 text-white px-3 py-1.5 rounded hover:bg-blue-700 font-medium">
                    <i class="fas fa-info-circle mr-1"></i> Details
                </button>
                ` : ''}
            </div>
        </div>
    `}).join('');
}

// Update leads list
function updateLeadsList() {
    const container = document.getElementById('leadsList');
    const displayedLeads = showConvertedLeads ? leads : leads.filter(lead => lead.status !== 'converted');
    
    if (displayedLeads.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">No leads yet. Scan low-scoring websites to generate leads.</p>';
        return;
    }

    const maxShow = showConvertedLeads ? 20 : 5;
    container.innerHTML = displayedLeads.slice(0, maxShow).map(lead => {
        const displayName = lead.businessName || lead.url || '';
        const truncatedName = displayName.slice(0, 25) + (displayName.length > 25 ? '...' : '');
        const firstDetail = (lead.details?.[0] || '').slice(0, 50) + ((lead.details?.[0] || '').length > 50 ? '...' : '');
        return `
        <div class="border border-gray-200 rounded-lg p-4 hover:bg-gray-50">
            <div class="flex justify-between items-start mb-2">
                <div class="font-semibold truncate" title="${escapeHtml(displayName)}">
                    ${escapeHtml(truncatedName)}
                </div>
                <span class="bg-red-100 text-red-800 text-xs font-semibold px-2 py-1 rounded">
                    €500
                </span>
            </div>
            <div class="flex justify-between items-center mb-2 flex-wrap gap-1">
                <span class="${getScoreClass(lead.score)} score-badge">
                    Score: ${lead.score ?? 0}/15
                </span>
                <span class="text-xs font-semibold ${lead.priority === 'HIGH' ? 'text-red-600' : lead.priority === 'MEDIUM' ? 'text-yellow-600' : 'text-green-600'}">
                    ${escapeHtml(lead.priority)}
                </span>
                ${lead.status !== 'new' ? `<span class="text-xs text-gray-500">${escapeHtml(lead.status)}</span>` : ''}
            </div>
            <div class="text-xs text-gray-600 mb-2 truncate" title="${escapeHtml(lead.details?.join(', ') || '')}">
                ${escapeHtml(firstDetail)}
            </div>
            <div class="flex flex-wrap gap-2">
                <button onclick="downloadReport('${escapeHtml(lead.id)}')" 
                        class="text-sm bg-indigo-600 text-white px-3 py-1.5 rounded hover:bg-indigo-700 font-medium">
                    <i class="fas fa-file-download mr-1"></i> Report
                </button>
                <button onclick="viewLeadDetails('${escapeHtml(lead.id)}')" 
                        class="text-sm bg-blue-600 text-white px-3 py-1.5 rounded hover:bg-blue-700 font-medium">
                    <i class="fas fa-info-circle mr-1"></i> Details
                </button>
                ${lead.status !== 'converted' ? `
                <button onclick="markLeadConverted('${escapeHtml(lead.id)}')" 
                        class="text-sm bg-green-100 text-green-700 px-3 py-1.5 rounded hover:bg-green-200 font-medium">
                    Mark Converted
                </button>
                ` : ''}
            </div>
        </div>
    `}).join('');
}

// Get CSS class for score
function getScoreClass(score) {
    if (score < 5) return 'score-high';
    if (score < 10) return 'score-medium';
    return 'score-low';
}

// Analyze a website
async function analyzeWebsite() {
    const url = document.getElementById('websiteUrl').value.trim();
    const businessName = document.getElementById('businessName').value.trim();
    const category = document.getElementById('category').value;
    
    if (!url) {
        alert('Please enter a website URL');
        return;
    }
    
    // Show loading
    const analyzeBtn = document.querySelector('button[onclick="analyzeWebsite()"]');
    const originalText = analyzeBtn.innerHTML;
    analyzeBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Analyzing...';
    analyzeBtn.disabled = true;
    
    try {
        const response = await fetch(`${API_BASE}/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url, businessName, category })
        });
        
        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: 'Unknown error' }));
          throw new Error(err.error || `Request failed: ${response.status}`);
        }
        const result = await response.json();
        
        // Display results
        showResults(result);
        
        // Clear form
        document.getElementById('websiteUrl').value = '';
        document.getElementById('businessName').value = '';
        document.getElementById('category').value = '';
        
        // Reload data
        setTimeout(loadData, 1000);
        
    } catch (error) {
        console.error('Analysis error:', error);
        alert('Failed to analyze website. Please try again.');
    } finally {
        analyzeBtn.innerHTML = originalText;
        analyzeBtn.disabled = false;
    }
}

// Show analysis results
function showResults(result) {
    const resultsDiv = document.getElementById('results');
    const contentDiv = document.getElementById('resultContent');
    
    const scoreClass = getScoreClass(result.score);
    const needsUpgrade = result.score < 10;
    
    contentDiv.innerHTML = `
        <div class="bg-gray-50 rounded-lg p-6 mb-4">
            <div class="flex justify-between items-center mb-4">
                <div>
                    <h4 class="font-bold text-lg">${escapeHtml(result.businessName || result.url || '')}</h4>
                    <p class="text-gray-600 text-sm">${escapeHtml(result.url || '')}</p>
                </div>
                <div class="text-center">
                    <div class="text-3xl font-bold ${scoreClass.includes('high') ? 'text-red-600' : scoreClass.includes('medium') ? 'text-yellow-600' : 'text-green-600'}">
                        ${result.score}/15
                    </div>
                    <div class="text-sm ${needsUpgrade ? 'text-red-600 font-semibold' : 'text-green-600'}">
                        ${needsUpgrade ? '🚨 NEEDS UPGRADE' : '✅ GOOD WEBSITE'}
                    </div>
                </div>
            </div>
            
            <div class="mb-4">
                <h5 class="font-semibold mb-2">Analysis Details:</h5>
                <ul class="space-y-1">
                    ${result.details?.map(detail => `
                        <li class="flex items-start">
                            <i class="fas fa-chevron-right text-gray-400 mt-1 mr-2 text-xs"></i>
                            <span>${escapeHtml(detail)}</span>
                        </li>
                    `).join('') || '<li>No details available</li>'}
                </ul>
            </div>
            
            <div class="flex flex-wrap gap-2 mt-4">
                <button onclick="downloadReport('${escapeHtml(result.id)}')" 
                        class="bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700">
                    <i class="fas fa-file-download mr-2"></i> Download Report
                </button>
                ${needsUpgrade ? `
                <button onclick="viewLeadDetails('${escapeHtml(result.id)}')" 
                        class="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700">
                    <i class="fas fa-info-circle mr-2"></i> Details
                </button>
                ` : ''}
            </div>
            ${needsUpgrade ? `
            <div class="bg-red-50 border border-red-200 rounded-lg p-4 mt-4">
                <div class="flex items-center">
                    <i class="fas fa-euro-sign text-red-600 text-xl mr-3"></i>
                    <div>
                        <h5 class="font-bold text-red-700">Evolution Media Opportunity</h5>
                        <p class="text-red-600">This website needs improvement. Estimated value: <strong>€500</strong> for a modern rebuild.</p>
                    </div>
                </div>
            </div>
            ` : ''}
        </div>
    `;
    
    resultsDiv.classList.remove('hidden');
    resultsDiv.scrollIntoView({ behavior: 'smooth' });
}

// Scan example website
function scanExample(url, name, category) {
    document.getElementById('websiteUrl').value = url;
    document.getElementById('businessName').value = name;
    document.getElementById('category').value = category;
    analyzeWebsite();
}

// Export leads to CSV
function exportLeads() {
    window.open(`${API_BASE}/export`, '_blank');
}

// Download website analysis report (HTML, for sales)
function downloadReport(scanId) {
    window.open(`${API_BASE}/report/${encodeURIComponent(scanId)}`, '_blank');
}

// Mark lead as converted
async function markLeadConverted(leadId) {
    try {
        await fetch(`${API_BASE}/leads/${leadId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'converted' })
        });
        
        loadData();
        alert('Lead marked as converted!');
    } catch (error) {
        console.error('Error updating lead:', error);
        alert('Failed to update lead');
    }
}

// View/edit lead details (mini CRM modal)
async function viewLeadDetails(leadId) {
    let lead = leads.find(l => l.id === leadId);
    if (!lead) {
        // Lead may not be in local list yet (e.g. bulk scan). Fetch from API.
        try {
            const res = await fetch(`${API_BASE}/leads/${encodeURIComponent(leadId)}`);
            if (!res.ok) return;
            lead = await res.json();
        } catch (e) { return; }
    }
    const modal = document.getElementById('leadModal');
    const content = document.getElementById('leadModalContent');
    content.innerHTML = `
        <div class="space-y-4">
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Business</label>
                <p class="font-semibold text-gray-900">${escapeHtml(lead.businessName || 'Unknown')}</p>
            </div>
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Website</label>
                <a href="${escapeHtml(lead.url)}" target="_blank" class="text-blue-600 hover:underline">${escapeHtml(lead.url)}</a>
            </div>
            <div class="flex gap-4">
                <div>
                    <label class="block text-gray-600 text-sm font-medium mb-1">Score</label>
                    <span class="${getScoreClass(lead.score)} score-badge">${lead.score ?? 0}/15</span>
                </div>
                <div>
                    <label class="block text-gray-600 text-sm font-medium mb-1">Priority</label>
                    <span class="font-medium">${escapeHtml(lead.priority || 'MEDIUM')}</span>
                </div>
            </div>
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Status</label>
                <select id="leadModalStatus" class="w-full p-2 border border-gray-300 rounded-lg">
                    <option value="new" ${lead.status === 'new' ? 'selected' : ''}>New</option>
                    <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Contacted</option>
                    <option value="followup" ${lead.status === 'followup' ? 'selected' : ''}>Follow-up</option>
                    <option value="converted" ${lead.status === 'converted' ? 'selected' : ''}>Converted</option>
                </select>
            </div>
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Phone</label>
                <input type="text" id="leadModalPhone" value="${escapeHtml(lead.phone || '')}" 
                       class="w-full p-2 border border-gray-300 rounded-lg" placeholder="+353...">
            </div>
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Email</label>
                <input type="email" id="leadModalEmail" value="${escapeHtml(lead.email || '')}" 
                       class="w-full p-2 border border-gray-300 rounded-lg" placeholder="contact@...">
            </div>
            <div>
                <label class="block text-gray-600 text-sm font-medium mb-1">Notes</label>
                <textarea id="leadModalNotes" rows="4" class="w-full p-2 border border-gray-300 rounded-lg" 
                          placeholder="Call scheduled for...">${escapeHtml(lead.notes || '')}</textarea>
            </div>
            <div class="flex flex-wrap gap-2 pt-2">
                <button onclick="downloadReport('${escapeHtml(lead.id)}')" 
                        class="bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700">
                    <i class="fas fa-file-download mr-2"></i> Download Report
                </button>
                <button onclick="saveLeadFromModal('${escapeHtml(lead.id)}')" 
                        class="flex-1 bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700">
                    Save Changes
                </button>
                <button onclick="closeLeadModal()" 
                        class="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50">
                    Close
                </button>
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeLeadModal() {
    document.getElementById('leadModal').classList.add('hidden');
    document.getElementById('leadModal').classList.remove('flex');
}

async function saveLeadFromModal(leadId) {
    const status = document.getElementById('leadModalStatus').value;
    const phone = document.getElementById('leadModalPhone').value.trim();
    const email = document.getElementById('leadModalEmail').value.trim();
    const notes = document.getElementById('leadModalNotes').value.trim();
    try {
        const res = await fetch(`${API_BASE}/leads/${leadId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, phone, email, notes })
        });
        if (!res.ok) throw new Error('Failed to save');
        const updated = await res.json();
        const idx = leads.findIndex(l => l.id === leadId);
        if (idx >= 0) leads[idx] = updated;
        closeLeadModal();
        loadData();
    } catch (e) {
        alert('Failed to save lead');
    }
}

function showAllLeads() {
    showConvertedLeads = !showConvertedLeads;
    const btn = document.getElementById('showAllLeadsBtn');
    btn.innerHTML = showConvertedLeads
        ? '<i class="fas fa-filter mr-2"></i> Active leads only'
        : '<i class="fas fa-users mr-2"></i> View All Leads (incl. converted)';
    loadData();
}

// Discover businesses via Google Places
async function discoverBusinesses() {
    const location = document.getElementById('discoverLocation').value.trim();
    if (!location) {
        alert('Please enter a location (e.g. Dublin, Ireland)');
        return;
    }
    const category = document.getElementById('discoverCategory').value;
    const btn = document.getElementById('discoverBtn');
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Searching...';
    btn.disabled = true;

    try {
        const response = await fetch(`${API_BASE}/discover`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ location, category })
        });
        const data = await response.json();

        if (!response.ok) {
            if (response.status === 429) {
                throw new Error(data.error + (data.retryAfter ? ` (wait ${data.retryAfter}s)` : ''));
            }
            throw new Error(data.error || data.details || 'Discover failed');
        }

        discoveredBusinesses = data.businesses || [];
        const listEl = document.getElementById('discoverResultsList');
        const resultsEl = document.getElementById('discoverResults');
        const queueBtn = document.getElementById('queueScanBtn');

        if (discoveredBusinesses.length === 0) {
            listEl.innerHTML = '<p class="text-gray-500 text-sm">No businesses with websites found. Try a different location or category.</p>';
        } else {
            listEl.innerHTML = discoveredBusinesses.map((b, i) => `
                <div class="flex justify-between items-center py-2 border-b border-gray-200 last:border-0 text-sm">
                    <div>
                        <span class="font-medium">${escapeHtml(b.displayName || b.name || 'Unknown')}</span>
                        <span class="text-gray-500 ml-2">${escapeHtml((b.websiteUri || '').replace(/^https?:\/\//, ''))}</span>
                    </div>
                </div>
            `).join('');
            queueBtn.disabled = false;
        }
        resultsEl.classList.remove('hidden');
    } catch (error) {
        console.error('Discover error:', error);
        alert(error.message || 'Failed to discover businesses. Check that GOOGLE_PLACES_API_KEY is set in .env');
    } finally {
        btn.innerHTML = originalHtml;
        btn.disabled = false;
    }
}

// Add discovered businesses to queue and start scanning
async function queueAndScanDiscovered() {
    if (discoveredBusinesses.length === 0) return;
    const btn = document.getElementById('queueScanBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Queuing...';

    try {
        const response = await fetch(`${API_BASE}/queue/scan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ businesses: discoveredBusinesses })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to queue');
        document.getElementById('queueStatus').classList.remove('hidden');
        document.getElementById('queueStatus').textContent = `Queued ${data.queued} websites. ${data.queueLength} in queue.`;
        loadData();
    } catch (error) {
        alert(error.message || 'Failed to queue scans');
    } finally {
        btn.innerHTML = '<i class="fas fa-play mr-2"></i> Scan All';
        btn.disabled = false;
    }
}

// Poll queue status
async function updateQueueStatus() {
    const statusEl = document.getElementById('queueStatus');
    if (statusEl.classList.contains('hidden')) return;
    try {
        const res = await fetch(`${API_BASE}/queue/status`);
        const data = await res.json();
        if (data.pending > 0 || data.processing) {
            statusEl.textContent = data.processing
                ? `Scanning... ${data.pending} remaining`
                : `${data.pending} in queue`;
            loadData();
        } else {
            statusEl.textContent = 'All done!';
            setTimeout(() => statusEl.classList.add('hidden'), 3000);
        }
    } catch (_) {}
}

// Clear all data
async function clearData() {
    if (confirm('Are you sure you want to clear all scan history and leads? This cannot be undone.')) {
        try {
            const response = await fetch(`${API_BASE}/clear`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirm: true })
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.error || 'Failed to clear data');
            }
            scanHistory = [];
            leads = [];
            updateRecentScans();
            updateLeadsList();
            updateStats({ scans: 0 }, { total: 0, potentialRevenue: 0 });
            document.getElementById('avgScore').textContent = '0/15';
            alert('All data cleared!');
        } catch (error) {
            console.error('Error clearing data:', error);
            alert('Failed to clear data');
        }
    }
}

// Backup all data
function backupData() {
    window.open(`${API_BASE}/backup`, '_blank');
}

// Restore from backup file
async function restoreData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async (e) => {
        const file = e.target?.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            const res = await fetch(`${API_BASE}/restore`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: text
            });
            const result = await res.json();
            if (!res.ok) throw new Error(result.error || 'Restore failed');
            alert(`Restored ${result.imported} items.${result.errors?.length ? ` ${result.errors.length} errors.` : ''}`);
            loadData();
        } catch (err) {
            alert('Restore failed: ' + (err.message || 'Invalid file'));
        }
    };
    input.click();
}
