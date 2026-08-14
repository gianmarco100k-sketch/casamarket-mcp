// State Management
let currentUser = null;
let selectedProduct = null;
let selectedModality = null;
let selectedDestination = 'Lima';
let balanceHidden = localStorage.getItem('balance_hidden') === 'true';

// Catalog State
let catalogCurrentPage = 1;
let catalogTotalPages = 1;
let catalogSearchQuery = '';
let catalogSelectedCategory = '';
let targetUploadSku = null; // SKU placeholder when uploading product photo

// Chart.js Instances
let commissionHistoryChart = null;
let commissionModalityChart = null;

// DOM Elements
const authSection = document.getElementById('auth-section');
const mainSection = document.getElementById('main-section');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const showRegisterLink = document.getElementById('show-register');
const showLoginLink = document.getElementById('show-login');

// Inputs login
const loginUser = document.getElementById('login-user');
const loginPass = document.getElementById('login-pass');
// Inputs register
const regUser = document.getElementById('reg-user');
const regName = document.getElementById('reg-name');
const regPseudonym = document.getElementById('reg-pseudonym');
const regPass = document.getElementById('reg-pass');
const selectedEmojiInput = document.getElementById('selected-emoji');
const fileUploadInput = document.getElementById('file-upload');
const avatarPreview = document.getElementById('avatar-preview');

// Sidebar Info & Badges
const sidebarAvatar = document.getElementById('sidebar-avatar');
const sidebarUserName = document.getElementById('sidebar-user-name');
const sidebarUserPseudonym = document.getElementById('sidebar-user-pseudonym');
const btnLogout = document.getElementById('btn-logout');

// Sidebar Menu Buttons
const menuDashboard = document.getElementById('menu-dashboard');
const menuRegisterSale = document.getElementById('menu-register-sale');
const menuWallet = document.getElementById('menu-wallet');
const menuCatalog = document.getElementById('menu-catalog');
const menuProfile = document.getElementById('menu-profile');

// View Containers
const viewDashboard = document.getElementById('view-dashboard');
const viewRegisterSale = document.getElementById('view-register-sale');
const viewWallet = document.getElementById('view-wallet');
const viewCatalog = document.getElementById('view-catalog');
const viewProfile = document.getElementById('view-profile');

// Dashboard Stats View
const dashStatInvoiced = document.getElementById('dash-stat-invoiced');
const dashStatSales = document.getElementById('dash-stat-sales');
const dashStatItems = document.getElementById('dash-stat-items');
const dashStatLocations = document.getElementById('dash-stat-locations');
const rankingsList = document.getElementById('rankings-list');

// Sales Form
const skuSearch = document.getElementById('sku-search');
const autocompleteResults = document.getElementById('autocomplete-results');
const selectedProductCard = document.getElementById('selected-product-card');
const selectedProductImage = document.getElementById('selected-product-image');
const selectedProductSku = document.getElementById('selected-product-sku');
const selectedProductName = document.getElementById('selected-product-name');
const selectedProductCategory = document.getElementById('selected-product-category');
const selectedProductPacking = document.getElementById('selected-product-packing');
const modalityGrid = document.getElementById('modality-grid');
const destLima = document.getElementById('dest-lima');
const destProvincia = document.getElementById('dest-provincia');
const quantityInput = document.getElementById('quantity-input');
const btnRegisterSale = document.getElementById('btn-register-sale');
const previewTotal = document.getElementById('preview-total');
const previewCommission = document.getElementById('preview-commission');

// Wallet Panel
const walletBalanceAmount = document.getElementById('wallet-balance-amount');
const btnHideWallet = document.getElementById('btn-hide-wallet');
const btnExportExcel = document.getElementById('btn-export-excel');
const walletTableBody = document.getElementById('wallet-table-body');

// Catalog View
const catalogSearch = document.getElementById('catalog-search');
const catalogCategoryFilter = document.getElementById('catalog-category-filter');
const catalogProductsGrid = document.getElementById('catalog-products-grid');
const btnCatalogPrev = document.getElementById('btn-catalog-prev');
const btnCatalogNext = document.getElementById('btn-catalog-next');
const catalogPageIndicator = document.getElementById('catalog-page-indicator');
const productImageUploader = document.getElementById('product-image-uploader');

// Profile Edit Form & Inputs
const profileEditForm = document.getElementById('profile-edit-form');
const profileAvatarDisplay = document.getElementById('profile-avatar-display');
const profileSelectedEmoji = document.getElementById('profile-selected-emoji');
const profileFileUpload = document.getElementById('profile-file-upload');
const profileUsername = document.getElementById('profile-username');
const profileName = document.getElementById('profile-name');
const profilePseudonym = document.getElementById('profile-pseudonym');
const profilePassword = document.getElementById('profile-password');

// Default product photo placeholder icon
const PRODUCT_PLACEHOLDER_ICON = '🧸';

// Toast Helper
function showToast(message, type = 'success') {
    const existing = document.querySelector('.toast-msg');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast-msg ${type}`;
    toast.innerHTML = `
        <span>${type === 'success' ? '✓' : '✗'}</span>
        <span>${message}</span>
    `;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// Format Currency Utility
function formatCurrency(amount) {
    return `S/ ${parseFloat(amount).toFixed(2)}`;
}

// DOM Init
document.addEventListener('DOMContentLoaded', () => {
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        initApp();
    } else {
        showAuthScreen('login');
    }

    setupAuthListeners();
    setupNavigationListeners();
    setupSalesListeners();
    setupCatalogListeners();
    setupProfileListeners();
});

// Setup Auth Screens toggle
function showAuthScreen(screen) {
    authSection.classList.remove('hidden');
    mainSection.classList.add('hidden');
    
    if (screen === 'login') {
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
    } else {
        registerForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
        resetRegisterForm();
    }
}

function resetRegisterForm() {
    regUser.value = '';
    regName.value = '';
    regPseudonym.value = '';
    regPass.value = '';
    selectedEmojiInput.value = '👤';
    avatarPreview.innerHTML = '👤';
    document.querySelectorAll('.emoji-btn').forEach(btn => btn.classList.remove('selected'));
    document.querySelector('.emoji-btn[data-emoji="👤"]').classList.add('selected');
}

// Setup Auth Event Handlers
function setupAuthListeners() {
    showRegisterLink.addEventListener('click', (e) => {
        e.preventDefault();
        showAuthScreen('register');
    });

    showLoginLink.addEventListener('click', (e) => {
        e.preventDefault();
        showAuthScreen('login');
    });

    // Emoji select on Registration Form
    document.querySelectorAll('#register-form .emoji-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#register-form .emoji-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            const emoji = btn.getAttribute('data-emoji');
            selectedEmojiInput.value = emoji;
            avatarPreview.innerHTML = emoji;
        });
    });

    // Custom profile image upload on Registration Form
    fileUploadInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(event) {
            const base64Str = event.target.result;
            selectedEmojiInput.value = base64Str;
            avatarPreview.innerHTML = `<img src="${base64Str}" alt="Preview">`;
            document.querySelectorAll('#register-form .emoji-btn').forEach(b => b.classList.remove('selected'));
        };
        reader.readAsDataURL(file);
    });

    // Login submit
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = loginUser.value.trim();
        const password = loginPass.value;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            const data = await res.json();
            if (!res.ok) {
                showToast(data.error || 'Error al iniciar sesión', 'error');
                return;
            }

            currentUser = data;
            localStorage.setItem('user', JSON.stringify(currentUser));
            showToast(`¡Bienvenido, ${currentUser.pseudonym || currentUser.name}!`);
            initApp();
        } catch (err) {
            console.error(err);
            showToast('Error de conexión', 'error');
        }
    });

    // Register submit
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = regUser.value.trim();
        const name = regName.value.trim();
        const pseudonym = regPseudonym.value.trim();
        const password = regPass.value;
        const avatar = selectedEmojiInput.value;

        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, name, pseudonym, password, avatar })
            });

            const data = await res.json();
            if (!res.ok) {
                showToast(data.error || 'Error en el registro', 'error');
                return;
            }

            currentUser = data;
            localStorage.setItem('user', JSON.stringify(currentUser));
            showToast(`¡Registro exitoso!`);
            initApp();
        } catch (err) {
            console.error(err);
            showToast('Error al registrar usuario', 'error');
        }
    });

    // Logout Button
    btnLogout.addEventListener('click', () => {
        currentUser = null;
        localStorage.removeItem('user');
        showAuthScreen('login');
        loginUser.value = '';
        loginPass.value = '';
    });
}

// Navigation & Tab Switching
function setupNavigationListeners() {
    const navButtons = [menuDashboard, menuRegisterSale, menuWallet, menuCatalog, menuProfile];
    const views = [viewDashboard, viewRegisterSale, viewWallet, viewCatalog, viewProfile];

    function activateTab(activeBtn, activeView) {
        navButtons.forEach(btn => btn.classList.remove('active'));
        views.forEach(v => v.classList.add('hidden'));

        activeBtn.classList.add('active');
        activeView.classList.remove('hidden');
    }

    menuDashboard.addEventListener('click', () => {
        activateTab(menuDashboard, viewDashboard);
        fetchRankings();
    });

    menuRegisterSale.addEventListener('click', () => {
        activateTab(menuRegisterSale, viewRegisterSale);
        resetSalesForm();
    });

    menuWallet.addEventListener('click', () => {
        activateTab(menuWallet, viewWallet);
        fetchWalletData();
    });

    menuCatalog.addEventListener('click', () => {
        activateTab(menuCatalog, viewCatalog);
        catalogCurrentPage = 1;
        fetchCatalogProducts();
    });

    menuProfile.addEventListener('click', () => {
        activateTab(menuProfile, viewProfile);
        loadProfileData();
    });
}

// Initialize Application once Logged-in
function initApp() {
    authSection.classList.add('hidden');
    mainSection.classList.remove('hidden');

    // Load active sidebar details
    sidebarUserName.textContent = currentUser.name;
    sidebarUserPseudonym.textContent = `@${currentUser.pseudonym || currentUser.username}`;
    renderAvatar(sidebarAvatar, currentUser.avatar);

    // Default view: Dashboard
    menuDashboard.click();
}

function renderAvatar(container, avatarStr) {
    if (!avatarStr) {
        container.innerHTML = '👤';
    } else if (avatarStr.startsWith('data:image/')) {
        container.innerHTML = `<img src="${avatarStr}" alt="Avatar">`;
    } else {
        container.innerHTML = avatarStr;
    }
}

// ==================== TAB: DASHBOARD & RANKINGS ==================== */
async function fetchRankings() {
    try {
        const res = await fetch('/api/sales/rankings');
        if (!res.ok) return;

        const rankings = await res.json();
        
        // Calculate aggregations
        let totalInvoiced = 0;
        let totalSales = 0;
        let totalItems = 0;
        let provCount = 0;
        let limaCount = 0;

        rankings.forEach(u => {
            totalInvoiced += u.total_invoiced;
            totalSales += u.num_sales;
            totalItems += u.products_sold;
            provCount += u.provincia_count;
            limaCount += u.lima_count;
        });

        dashStatInvoiced.textContent = formatCurrency(totalInvoiced);
        dashStatSales.textContent = totalSales;
        dashStatItems.textContent = totalItems;
        dashStatLocations.textContent = `${provCount} P / ${limaCount} L`;

        renderRankingsLeaderboard(rankings);
    } catch (err) {
        console.error("Error retrieving rankings:", err);
    }
}

function renderRankingsLeaderboard(rankings) {
    rankingsList.innerHTML = '';

    if (rankings.length === 0) {
        rankingsList.innerHTML = `
            <div style="text-align: center; color: var(--text-dark); padding: 2rem;">
                No se han registrado ventas en el sistema aún.
            </div>
        `;
        return;
    }

    rankings.forEach((user, index) => {
        const rank = index + 1;
        const isCurrentUser = user.username.toLowerCase() === currentUser.username.toLowerCase();
        
        const item = document.createElement('div');
        item.className = `leaderboard-item rank-${rank <= 3 ? rank : 'other'}`;
        if (isCurrentUser) {
            item.style.borderColor = 'rgba(34, 211, 238, 0.4)';
            item.style.background = 'rgba(34, 211, 238, 0.05)';
        }

        let rankBadge = rank;
        if (rank === 1) rankBadge = '🥇';
        else if (rank === 2) rankBadge = '🥈';
        else if (rank === 3) rankBadge = '🥉';

        let avatarHtml = `<div class="leaderboard-avatar">👤</div>`;
        if (user.avatar) {
            if (user.avatar.startsWith('data:image/')) {
                avatarHtml = `<div class="leaderboard-avatar"><img src="${user.avatar}" alt="Avatar"></div>`;
            } else {
                avatarHtml = `<div class="leaderboard-avatar">${user.avatar}</div>`;
            }
        }

        item.innerHTML = `
            <span class="leaderboard-rank">${rankBadge}</span>
            ${avatarHtml}
            <span class="leaderboard-name" title="${user.name}">${user.name} ${isCurrentUser ? ' (Tú)' : ''}</span>
            
            <div class="leaderboard-metric">
                <span class="metric-val">${user.num_sales}</span>
                <span class="metric-label">Ventas</span>
            </div>
            
            <div class="leaderboard-metric">
                <span class="metric-val">${user.products_sold}</span>
                <span class="metric-label">Uds</span>
            </div>
            
            <div class="leaderboard-metric invoiced">
                <span class="metric-val">${formatCurrency(user.total_invoiced)}</span>
                <span class="metric-label">Facturado</span>
            </div>
        `;
        rankingsList.appendChild(item);
    });
}

// ==================== TAB: REGISTER SALE ==================== */
function setupSalesListeners() {
    // Autocomplete product input key listener
    let searchDebounceTimer;
    skuSearch.addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimer);
        const query = e.target.value;

        if (query.length < 2) {
            autocompleteResults.classList.add('hidden');
            return;
        }

        searchDebounceTimer = setTimeout(async () => {
            try {
                const res = await fetch(`/api/products/search?q=${encodeURIComponent(query)}`);
                const products = await res.json();
                renderAutocompleteDropdown(products);
            } catch (err) {
                console.error(err);
            }
        }, 200);
    });

    // Close autocomplete lists when clicking outside
    document.addEventListener('click', (e) => {
        if (!skuSearch.contains(e.target) && !autocompleteResults.contains(e.target)) {
            autocompleteResults.classList.add('hidden');
        }
    });

    destLima.addEventListener('click', () => {
        selectedDestination = 'Lima';
        destLima.classList.add('active');
        destProvincia.classList.remove('active');
        updateSalesCalculations();
    });

    destProvincia.addEventListener('click', () => {
        selectedDestination = 'Provincia';
        destProvincia.classList.add('active');
        destLima.classList.remove('active');
        updateSalesCalculations();
    });

    quantityInput.addEventListener('input', updateSalesCalculations);

    // Register sale submit
    btnRegisterSale.addEventListener('click', async () => {
        if (!selectedProduct) {
            showToast('Por favor busca y selecciona un producto', 'error');
            return;
        }
        if (!selectedModality) {
            showToast('Por favor selecciona una modalidad de precio', 'error');
            return;
        }

        const qty = parseInt(quantityInput.value, 10);
        if (isNaN(qty) || qty <= 0) {
            showToast('Por favor ingresa una cantidad válida', 'error');
            return;
        }

        const priceSelected = selectedProduct[selectedModality === 'web' ? 'precio_web' : `precio_${selectedModality}`];

        const salePayload = {
            seller: currentUser.username,
            sku: selectedProduct.sku,
            quantity: qty,
            modality: selectedModality,
            price_selected: priceSelected,
            destination: selectedDestination
        };

        try {
            btnRegisterSale.disabled = true;
            btnRegisterSale.textContent = 'Registrando...';

            const res = await fetch('/api/sales/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(salePayload)
            });

            const data = await res.json();
            if (!res.ok) {
                showToast(data.error || 'Error al registrar venta', 'error');
                return;
            }

            showToast('Venta registrada exitosamente');
            resetSalesForm();
        } catch (err) {
            console.error(err);
            showToast('Error de conexión al registrar venta', 'error');
        } finally {
            btnRegisterSale.disabled = false;
            btnRegisterSale.textContent = 'Registrar Venta';
        }
    });
}

function renderAutocompleteDropdown(products) {
    autocompleteResults.innerHTML = '';
    autocompleteResults.classList.remove('hidden');

    products.forEach(p => {
        const item = document.createElement('div');
        item.className = 'autocomplete-item';

        let imageHtml = p.image 
            ? `<img src="${p.image}" alt="${p.sku}">` 
            : PRODUCT_PLACEHOLDER_ICON;

        item.innerHTML = `
            <div class="autocomplete-img-box">${imageHtml}</div>
            <div class="autocomplete-details">
                <span class="autocomplete-sku">${p.sku}</span>
                <span class="autocomplete-name" title="${p.nombre}">${p.nombre}</span>
            </div>
        `;

        item.addEventListener('click', () => {
            selectProductForSale(p);
            autocompleteResults.classList.add('hidden');
        });
        autocompleteResults.appendChild(item);
    });
}

function selectProductForSale(product) {
    selectedProduct = product;
    skuSearch.value = product.sku;

    // Populate preview card
    selectedProductSku.textContent = product.sku;
    selectedProductName.textContent = product.nombre;
    selectedProductCategory.textContent = product.category;
    selectedProductPacking.textContent = `Packing: ${product.packing || 1} uds/caja`;
    
    if (product.image) {
        selectedProductImage.innerHTML = `<img src="${product.image}" alt="${product.sku}">`;
    } else {
        selectedProductImage.innerHTML = PRODUCT_PLACEHOLDER_ICON;
    }
    selectedProductCard.classList.remove('hidden');

    // Pricing Options Card Grid
    renderPricingCards(product);
}

function renderPricingCards(product) {
    modalityGrid.innerHTML = '';
    selectedModality = null;

    const pricingOptions = [
        { key: 'caja', label: 'Precio x Caja', price: product.precio_caja, commission: '1% comision' },
        { key: 'mayor', label: 'Precio x Mayor', price: product.precio_mayor, commission: '1% comision' },
        { key: 'mayor_unidad', label: 'Mayor Unidad', price: product.precio_mayor_unidad, commission: '1% comision' },
        { key: 'minorista', label: 'Precio Minorista', price: product.precio_minorista, commission: 'S/ 2.00 por ud' },
        { key: 'web', label: 'Ventas Web', price: product.precio_web, commission: 'S/ 2.00 por ud' }
    ];

    let firstAvailable = null;

    pricingOptions.forEach(opt => {
        const card = document.createElement('div');
        card.className = `modality-card ${['minorista', 'web'].includes(opt.key) ? 'retail' : ''}`;

        if (opt.price === null || opt.price === undefined) {
            card.style.opacity = '0.4';
            card.style.cursor = 'not-allowed';
            card.innerHTML = `
                <span class="modality-label">${opt.label}</span>
                <span class="modality-price">AGOTADO</span>
                <span class="modality-commission-hint">${opt.commission}</span>
            `;
        } else {
            card.innerHTML = `
                <span class="modality-label">${opt.label}</span>
                <span class="modality-price">${formatCurrency(opt.price)}</span>
                <span class="modality-commission-hint">${opt.commission}</span>
            `;

            if (!firstAvailable) firstAvailable = opt.key;

            card.addEventListener('click', () => {
                document.querySelectorAll('.modality-card').forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                selectedModality = opt.key;
                updateSalesCalculations();
            });
        }
        modalityGrid.appendChild(card);
    });

    if (firstAvailable) {
        selectedModality = firstAvailable;
        const activeCardIdx = pricingOptions.findIndex(o => o.key === firstAvailable);
        modalityGrid.children[activeCardIdx].classList.add('active');
        updateSalesCalculations();
    }
}

function updateSalesCalculations() {
    if (!selectedProduct || !selectedModality) {
        previewTotal.textContent = formatCurrency(0);
        previewCommission.textContent = formatCurrency(0);
        return;
    }

    const qty = parseInt(quantityInput.value, 10);
    if (isNaN(qty) || qty <= 0) {
        previewTotal.textContent = formatCurrency(0);
        previewCommission.textContent = formatCurrency(0);
        return;
    }

    const priceField = selectedModality === 'web' ? 'precio_web' : `precio_${selectedModality}`;
    const price = selectedProduct[priceField];

    if (price === null) return;

    const total = qty * price;
    let commission = 0;

    if (['caja', 'mayor', 'mayor_unidad'].includes(selectedModality)) {
        commission = total * 0.01;
    } else {
        commission = qty * 2.00;
    }

    previewTotal.textContent = formatCurrency(total);
    previewCommission.textContent = formatCurrency(commission);
}

function resetSalesForm() {
    selectedProduct = null;
    selectedModality = null;
    skuSearch.value = '';
    quantityInput.value = '1';
    selectedProductCard.classList.add('hidden');
    modalityGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; color: var(--text-dark); padding: 1.5rem; font-size: 0.85rem;">
            Busca y selecciona un producto para visualizar sus opciones de precios
        </div>
    `;
    previewTotal.textContent = formatCurrency(0);
    previewCommission.textContent = formatCurrency(0);
    destLima.click();
}

// ==================== TAB: BILLETERA / WALLET ==================== */
async function fetchWalletData() {
    try {
        const res = await fetch(`/api/sales/my-wallet?username=${encodeURIComponent(currentUser.username)}`);
        if (!res.ok) return;

        const data = await res.json();
        
        btnHideWallet.setAttribute('data-balance', data.balance);
        updateWalletDisplayVisibility();
        
        // Render logs history table
        renderWalletTable(data.sales);

        // Render Growth Trend charts
        renderWalletCharts(data.sales);

    } catch (err) {
        console.error("Error retrieving wallet:", err);
    }
}

// Hide/Show balance eye button listener
btnHideWallet.addEventListener('click', () => {
    balanceHidden = !balanceHidden;
    localStorage.setItem('balance_hidden', balanceHidden);
    updateWalletDisplayVisibility();
});

function updateWalletDisplayVisibility() {
    const val = btnHideWallet.getAttribute('data-balance') || '0';
    if (balanceHidden) {
        walletBalanceAmount.textContent = 'S/ ••••';
        btnHideWallet.innerHTML = '👁️';
    } else {
        walletBalanceAmount.textContent = formatCurrency(val);
        btnHideWallet.innerHTML = '🔒';
    }
}

// Export Excel Click handler
btnExportExcel.addEventListener('click', () => {
    const url = `/api/sales/export-excel?username=${encodeURIComponent(currentUser.username)}`;
    window.location.href = url;
    showToast('Reporte Excel descargado');
});

function renderWalletTable(sales) {
    walletTableBody.innerHTML = '';

    if (sales.length === 0) {
        walletTableBody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align: center; color: var(--text-dark); padding: 2rem;">
                    No has registrado ninguna venta comisionada.
                </td>
            </tr>
        `;
        return;
    }

    sales.forEach(s => {
        const tr = document.createElement('tr');

        const dateStr = new Date(s.date).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
        
        let modalityLabel = 'Mayor';
        if (s.modality === 'caja') modalityLabel = 'Precio Caja';
        else if (s.modality === 'mayor_unidad') modalityLabel = 'Mayor Unidad';
        else if (s.modality === 'minorista') modalityLabel = 'Minorista';
        else if (s.modality === 'web') modalityLabel = 'Ventas Web';

        tr.innerHTML = `
            <td>${dateStr}</td>
            <td><span class="table-sku">${s.sku}</span></td>
            <td title="${s.description}" style="max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.description}</td>
            <td>${s.quantity}</td>
            <td>${modalityLabel}</td>
            <td>${formatCurrency(s.price_selected)}</td>
            <td>${formatCurrency(s.total_amount)}</td>
            <td><span class="table-commission">+${formatCurrency(s.commission)}</span></td>
            <td>${s.destination}</td>
        `;
        walletTableBody.appendChild(tr);
    });
}

function renderWalletCharts(sales) {
    if (commissionHistoryChart) commissionHistoryChart.destroy();
    if (commissionModalityChart) commissionModalityChart.destroy();

    // Chart 1: Accumulated commissions over time
    // Sort sales chronologically ascending
    const chronologicalSales = [...sales].reverse();
    
    // Group and accumulate commissions chronologically by date
    let cumulative = 0;
    const historyLabels = [];
    const historyData = [];

    chronologicalSales.forEach(s => {
        cumulative += s.commission;
        const dateStr = new Date(s.date).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
        historyLabels.push(dateStr);
        historyData.push(cumulative);
    });

    const ctxHistory = document.getElementById('wallet-history-chart').getContext('2d');
    commissionHistoryChart = new Chart(ctxHistory, {
        type: 'line',
        data: {
            labels: historyLabels.length > 0 ? historyLabels : ['Sin datos'],
            datasets: [{
                label: 'Comisiones Acumuladas (S/)',
                data: historyData.length > 0 ? historyData : [0],
                borderColor: '#fbbf24',
                backgroundColor: 'rgba(251, 191, 36, 0.05)',
                borderWidth: 2.5,
                fill: true,
                tension: 0.3,
                pointBackgroundColor: '#fbbf24',
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { grid: { color: 'rgba(255, 255, 255, 0.03)' }, ticks: { color: '#94a3b8' } },
                y: { grid: { color: 'rgba(255, 255, 255, 0.03)' }, ticks: { color: '#94a3b8' } }
            }
        }
    });

    // Chart 2: Modality Breakdown
    const modalityCount = { caja: 0, mayor: 0, mayor_unidad: 0, minorista: 0, web: 0 };
    sales.forEach(s => {
        if (modalityCount[s.modality] !== undefined) {
            modalityCount[s.modality] += s.commission;
        }
    });

    const ctxModality = document.getElementById('wallet-modality-chart').getContext('2d');
    commissionModalityChart = new Chart(ctxModality, {
        type: 'bar',
        data: {
            labels: ['Precio Caja', 'Precio Mayor', 'Mayor Unidad', 'Minorista', 'Ventas Web'],
            datasets: [{
                data: [
                    modalityCount.caja, 
                    modalityCount.mayor, 
                    modalityCount.mayor_unidad, 
                    modalityCount.minorista, 
                    modalityCount.web
                ],
                backgroundColor: [
                    'rgba(168, 85, 247, 0.65)',
                    'rgba(168, 85, 247, 0.65)',
                    'rgba(168, 85, 247, 0.65)',
                    'rgba(34, 211, 238, 0.65)',
                    'rgba(34, 211, 238, 0.65)'
                ],
                borderColor: [
                    '#a855f7', '#a855f7', '#a855f7', '#22d3ee', '#22d3ee'
                ],
                borderWidth: 1.5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { grid: { color: 'transparent' }, ticks: { color: '#94a3b8' } },
                y: { grid: { color: 'rgba(255, 255, 255, 0.03)' }, ticks: { color: '#94a3b8' } }
            }
        }
    });
}

// ==================== TAB: CATALOG DIRECTORY ==================== */
function setupCatalogListeners() {
    // Search filter input (de-bounced)
    let searchDebounce;
    catalogSearch.addEventListener('input', (e) => {
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
            catalogSearchQuery = e.target.value;
            catalogCurrentPage = 1;
            fetchCatalogProducts();
        }, 300);
    });

    // Category select filter
    catalogCategoryFilter.addEventListener('change', (e) => {
        catalogSelectedCategory = e.target.value;
        catalogCurrentPage = 1;
        fetchCatalogProducts();
    });

    btnCatalogPrev.addEventListener('click', () => {
        if (catalogCurrentPage > 1) {
            catalogCurrentPage--;
            fetchCatalogProducts();
        }
    });

    btnCatalogNext.addEventListener('click', () => {
        if (catalogCurrentPage < catalogTotalPages) {
            catalogCurrentPage++;
            fetchCatalogProducts();
        }
    });

    // Product Image manual selector changer
    productImageUploader.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file || !targetUploadSku) return;

        const reader = new FileReader();
        reader.onload = async function(event) {
            const base64Str = event.target.result;
            
            try {
                const res = await fetch('/api/products/update-image', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sku: targetUploadSku, image: base64Str })
                });

                if (res.ok) {
                    showToast('Imagen del producto cargada con éxito');
                    fetchCatalogProducts();
                } else {
                    const errData = await res.json();
                    showToast(errData.error || 'Error al cargar imagen', 'error');
                }
            } catch (err) {
                console.error(err);
                showToast('Error al conectar con servidor', 'error');
            }
        };
        reader.readAsDataURL(file);
    });
}

async function fetchCatalogProducts() {
    try {
        const url = `/api/products/list?page=${catalogCurrentPage}&limit=12&search=${encodeURIComponent(catalogSearchQuery)}&category=${encodeURIComponent(catalogSelectedCategory)}`;
        const res = await fetch(url);
        if (!res.ok) return;

        const data = await res.json();
        
        catalogTotalPages = data.totalPages;
        renderCatalogCategoryOptions(data.categories);
        renderCatalogGrid(data.products);
        updateCatalogPaginationControls(data.totalCount);
    } catch (err) {
        console.error("Error retrieving catalog:", err);
    }
}

function renderCatalogCategoryOptions(categories) {
    // Only re-populate dropdown if categories exist and select is empty except default
    if (catalogCategoryFilter.children.length > 1) return;

    categories.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        catalogCategoryFilter.appendChild(opt);
    });
}

function renderCatalogGrid(products) {
    catalogProductsGrid.innerHTML = '';

    if (products.length === 0) {
        catalogProductsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--text-dark); padding: 4rem;">
                No se encontraron productos en esta categoría o búsqueda.
            </div>
        `;
        return;
    }

    products.forEach(p => {
        const card = document.createElement('div');
        card.className = 'product-card';

        // Check image and placeholder
        let imageHtml = p.image 
            ? `<img src="${p.image}" alt="${p.sku}">` 
            : PRODUCT_PLACEHOLDER_ICON;

        card.innerHTML = `
            <div class="product-card-image">
                ${imageHtml}
                <div class="product-image-overlay" data-sku="${p.sku}">
                    <span class="upload-overlay-text">Subir Foto</span>
                </div>
            </div>
            <div class="product-card-details">
                <span class="product-card-sku">${p.sku}</span>
                <span class="product-card-name" title="${p.nombre}">${p.nombre}</span>
                <span class="product-card-category">${p.category}</span>
            </div>
            <div class="product-card-prices">
                <div class="product-price-item">
                    <span>Caja:</span>
                    <span class="price-val">${p.precio_caja !== null ? formatCurrency(p.precio_caja) : 'N/A'}</span>
                </div>
                <div class="product-price-item">
                    <span>Mayor:</span>
                    <span class="price-val">${p.precio_mayor !== null ? formatCurrency(p.precio_mayor) : 'N/A'}</span>
                </div>
                <div class="product-price-item">
                    <span>Minor.:</span>
                    <span class="price-val">${p.precio_minorista !== null ? formatCurrency(p.precio_minorista) : 'N/A'}</span>
                </div>
                <div class="product-price-item">
                    <span>Web:</span>
                    <span class="price-val">${p.precio_web !== null ? formatCurrency(p.precio_web) : 'N/A'}</span>
                </div>
            </div>
        `;

        // Click on product image overlay triggers hidden uploader file input
        const overlay = card.querySelector('.product-image-overlay');
        overlay.addEventListener('click', () => {
            targetUploadSku = p.sku;
            productImageUploader.click();
        });

        catalogProductsGrid.appendChild(card);
    });
}

function updateCatalogPaginationControls(totalCount) {
    catalogPageIndicator.textContent = `Página ${catalogCurrentPage} de ${catalogTotalPages || 1} (${totalCount} prod)`;
    btnCatalogPrev.disabled = catalogCurrentPage <= 1;
    btnCatalogNext.disabled = catalogCurrentPage >= catalogTotalPages;
}

// ==================== TAB: PROFILE SECTION ==================== */
function setupProfileListeners() {
    // Emoji click selectors
    document.querySelectorAll('.select-profile-emoji').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.select-profile-emoji').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            const emoji = btn.getAttribute('data-emoji');
            profileSelectedEmoji.value = emoji;
            profileAvatarDisplay.innerHTML = emoji;
        });
    });

    // Custom image upload
    profileFileUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(event) {
            const base64Str = event.target.result;
            profileSelectedEmoji.value = base64Str;
            profileAvatarDisplay.innerHTML = `<img src="${base64Str}" alt="Avatar Profile">`;
            document.querySelectorAll('.select-profile-emoji').forEach(b => b.classList.remove('selected'));
        };
        reader.readAsDataURL(file);
    });

    // Profile Edit submit
    profileEditForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = profileUsername.value;
        const name = profileName.value.trim();
        const pseudonym = profilePseudonym.value.trim();
        const password = profilePassword.value;
        const avatar = profileSelectedEmoji.value;

        if (!name || !pseudonym) {
            showToast('Por favor completa los campos requeridos', 'error');
            return;
        }

        const updatePayload = { username, name, pseudonym, avatar };
        if (password) {
            updatePayload.password = password;
        }

        try {
            const res = await fetch('/api/auth/update-profile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updatePayload)
            });

            const data = await res.json();
            if (!res.ok) {
                showToast(data.error || 'Error al actualizar perfil', 'error');
                return;
            }

            // Update local session
            currentUser = data.user;
            localStorage.setItem('user', JSON.stringify(currentUser));
            showToast('Perfil actualizado con éxito');
            
            // Reload sidebar
            sidebarUserName.textContent = currentUser.name;
            sidebarUserPseudonym.textContent = `@${currentUser.pseudonym || currentUser.username}`;
            renderAvatar(sidebarAvatar, currentUser.avatar);

            profilePassword.value = '';
        } catch (err) {
            console.error(err);
            showToast('Error de conexión', 'error');
        }
    });
}

function loadProfileData() {
    profileUsername.value = currentUser.username;
    profileName.value = currentUser.name;
    profilePseudonym.value = currentUser.pseudonym || currentUser.name;
    profilePassword.value = '';
    
    profileSelectedEmoji.value = currentUser.avatar;
    renderAvatar(profileAvatarDisplay, currentUser.avatar);

    document.querySelectorAll('.select-profile-emoji').forEach(b => b.classList.remove('selected'));
    // Select corresponding emoji button if it matches
    const matchingBtn = document.querySelector(`.select-profile-emoji[data-emoji="${currentUser.avatar}"]`);
    if (matchingBtn) {
        matchingBtn.classList.add('selected');
    }
}
