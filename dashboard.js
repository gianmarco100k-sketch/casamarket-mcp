// State Management
let currentUser = null;
let cart = [];
let catalogCurrentPage = 1;
let catalogTotalPages = 1;
let catalogSearchQuery = '';
let catalogSelectedCategory = '';
let targetUploadSku = null;

// Chart.js Instances
let commissionHistoryChart = null;
let commissionModalityChart = null;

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

// Format Currency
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
});

// Show Auth Screen
function showAuthScreen(screen) {
    document.getElementById('auth-section').classList.remove('hidden');
    document.getElementById('main-section').classList.add('hidden');
}

// Setup Auth Listeners
function setupAuthListeners() {
    const loginForm = document.getElementById('login-form');
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-user').value.trim();
        const password = document.getElementById('login-pass').value.trim();
        const rol = document.getElementById('login-role').value;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, rol })
            });
            const data = await res.json();
            if (!res.ok) {
                showToast(data.error || 'Credenciales incorrectas', 'error');
                return;
            }
            currentUser = data;
            localStorage.setItem('user', JSON.stringify(currentUser));
            initApp();
            showToast('¡Bienvenido de vuelta!');
        } catch (err) {
            console.error(err);
            showToast('Error de conexión', 'error');
        }
    });
}

// Initialize Application Layout and Role Menus
function initApp() {
    document.getElementById('auth-section').classList.add('hidden');
    document.getElementById('main-section').classList.remove('hidden');

    // Load Profile Widget Info
    document.getElementById('sidebar-avatar').innerHTML = currentUser.avatar || '👤';
    document.getElementById('sidebar-user-name').innerText = currentUser.name || '';
    document.getElementById('sidebar-user-pseudonym').innerText = `@${currentUser.pseudonym || currentUser.username}`;
    
    const roleBadge = document.getElementById('sidebar-user-role');
    roleBadge.innerText = currentUser.rol;
    roleBadge.className = `badge-role ${currentUser.rol.toLowerCase()}`;

    renderSidebarMenu();
    setupNavigationListeners();
    
    // Default navigate to Dashboard
    navigate('view-dashboard');
}

// Render dynamic menus depending on role
function renderSidebarMenu() {
    const nav = document.getElementById('sidebar-menu-nav');
    nav.innerHTML = '';

    const addMenuBtn = (id, icon, text) => {
        const btn = document.createElement('button');
        btn.id = id;
        btn.className = 'menu-item-btn';
        btn.innerHTML = `<span>${icon}</span><span class="menu-text">${text}</span>`;
        nav.appendChild(btn);
    };

    if (currentUser.rol === 'ADMIN') {
        addMenuBtn('menu-dashboard', '📊', 'Dashboard');
        addMenuBtn('menu-sales', '💰', 'Ventas');
        addMenuBtn('menu-quotes', '📄', 'Cotizaciones');
        addMenuBtn('menu-warehouse', '📦', 'Almacén');
        addMenuBtn('menu-users', '👥', 'Vendedores');
        addMenuBtn('menu-catalog', '🧸', 'Productos');
        addMenuBtn('menu-auditoria', '📜', 'Auditoría');
    } else if (currentUser.rol === 'VENDEDOR') {
        addMenuBtn('menu-dashboard', '📊', 'Dashboard');
        addMenuBtn('menu-new-quote', '🛍️', 'Nueva Cotización');
        addMenuBtn('menu-quotes', '📄', 'Mis Cotizaciones');
        addMenuBtn('menu-sales', '💰', 'Mis Ventas');
        addMenuBtn('menu-wallet', '👛', 'Mi Billetera');
        addMenuBtn('menu-catalog', '🧸', 'Productos');
        addMenuBtn('menu-profile', '⚙️', 'Mi Perfil');
    } else if (currentUser.rol === 'ALMACEN') {
        addMenuBtn('menu-dashboard', '📊', 'Dashboard');
        addMenuBtn('menu-warehouse', '📦', 'Órdenes Almacén');
        addMenuBtn('menu-incidencias', '⚠️', 'Incidencias');
    }

    // Add logout
    const logoutBtn = document.createElement('button');
    logoutBtn.id = 'btn-logout';
    logoutBtn.className = 'menu-item-btn btn-sidebar-logout';
    logoutBtn.innerHTML = `<span>🚪</span><span class="menu-text">Cerrar Sesión</span>`;
    logoutBtn.onclick = () => {
        localStorage.removeItem('user');
        currentUser = null;
        cart = [];
        showAuthScreen('login');
    };
    nav.appendChild(logoutBtn);
}

// Navigation router
function navigate(viewId) {
    // Hide all view containers
    document.querySelectorAll('.view-content').forEach(v => v.classList.add('hidden'));
    
    // Show selected container
    const target = document.getElementById(viewId);
    if (target) target.classList.remove('hidden');

    // Mark active in sidebar
    document.querySelectorAll('.menu-item-btn').forEach(btn => btn.classList.remove('active'));
    
    let btnId = '';
    if (viewId === 'view-dashboard') btnId = 'menu-dashboard';
    else if (viewId === 'view-new-quote') btnId = 'menu-new-quote';
    else if (viewId === 'view-quotes') btnId = 'menu-quotes';
    else if (viewId === 'view-sales') btnId = 'menu-sales';
    else if (viewId === 'view-wallet') btnId = 'menu-wallet';
    else if (viewId === 'view-warehouse') btnId = 'menu-warehouse';
    else if (viewId === 'view-users') btnId = 'menu-users';
    else if (viewId === 'view-catalog') btnId = 'menu-catalog';
    else if (viewId === 'view-auditoria') btnId = 'menu-auditoria';
    else if (viewId === 'view-incidencias') btnId = 'menu-incidencias';
    else if (viewId === 'view-profile') btnId = 'menu-profile';

    const activeBtn = document.getElementById(btnId);
    if (activeBtn) activeBtn.classList.add('active');

    // Trigger load data based on view
    loadViewData(viewId);
}

// Setup navigation click handlers
function setupNavigationListeners() {
    document.querySelectorAll('.menu-item-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.id === 'menu-dashboard') navigate('view-dashboard');
            else if (btn.id === 'menu-new-quote') navigate('view-new-quote');
            else if (btn.id === 'menu-quotes') navigate('view-quotes');
            else if (btn.id === 'menu-sales') navigate('view-sales');
            else if (btn.id === 'menu-wallet') navigate('view-wallet');
            else if (btn.id === 'menu-warehouse') navigate('view-warehouse');
            else if (btn.id === 'menu-users') navigate('view-users');
            else if (btn.id === 'menu-catalog') navigate('view-catalog');
            else if (btn.id === 'menu-auditoria') navigate('view-auditoria');
            else if (btn.id === 'menu-incidencias') navigate('view-incidencias');
            else if (btn.id === 'menu-profile') navigate('view-profile');
        });
    });
}

// View Data Loader router
function loadViewData(viewId) {
    if (viewId === 'view-dashboard') loadDashboardData();
    else if (viewId === 'view-new-quote') initNewQuoteView();
    else if (viewId === 'view-quotes') loadQuotesList();
    else if (viewId === 'view-sales') loadSalesList();
    else if (viewId === 'view-wallet') loadWalletData();
    else if (viewId === 'view-warehouse') loadWarehouseList();
    else if (viewId === 'view-users') loadUsersList();
    else if (viewId === 'view-catalog') loadCatalogPage();
    else if (viewId === 'view-auditoria') loadAuditoriaList();
    else if (viewId === 'view-incidencias') loadIncidenciasList();
    else if (viewId === 'view-profile') initProfileView();
}

// ==================== VIEW: DASHBOARD ====================
async function loadDashboardData() {
    const title = document.getElementById('dashboard-role-title');
    title.innerText = `Dashboard (${currentUser.rol === 'ADMIN' ? 'Administración' : currentUser.rol === 'ALMACEN' ? 'Logística' : 'Ventas'})`;

    // Hide all dashboard subgrids
    document.getElementById('dash-seller-stats').classList.add('hidden');
    document.getElementById('dash-admin-stats').classList.add('hidden');
    document.getElementById('dash-warehouse-stats').classList.add('hidden');

    try {
        if (currentUser.rol === 'VENDEDOR') {
            document.getElementById('dash-seller-stats').classList.remove('hidden');
            
            // Get wallet details
            const wRes = await fetch(`/api/sales/my-wallet?username=${currentUser.username}`);
            const wData = await wRes.json();
            
            // Get active sales (valid/confirm) to sum counts
            const activeSales = wData.sales.filter(s => s.estado !== 'ANULADA');
            const totalInvoiced = activeSales.reduce((sum, s) => sum + s.total_amount, 0);
            
            document.getElementById('seller-stat-invoiced').innerText = formatCurrency(totalInvoiced);
            document.getElementById('seller-stat-sales').innerText = activeSales.length;
            document.getElementById('seller-stat-items').innerText = activeSales.length; // Approximate units
            document.getElementById('seller-stat-comision').innerText = formatCurrency(wData.balance);

        } else if (currentUser.rol === 'ADMIN') {
            document.getElementById('dash-admin-stats').classList.remove('hidden');

            const [sRes, qRes, whRes] = await Promise.all([
                fetch(`/api/sales/list?requester=${currentUser.username}`),
                fetch(`/api/quotes/list?requester=${currentUser.username}`),
                fetch(`/api/warehouse/orders?requester=${currentUser.username}`)
            ]);
            const sData = await sRes.json();
            const qData = await qRes.json();
            const whData = await whRes.json();

            const activeSales = sData.sales.filter(s => s.estado !== 'ANULADA');
            const confirmedSales = sData.sales.filter(s => s.estado === 'CONFIRMADA' || s.estado === 'VALIDADA');
            const observedSales = sData.sales.filter(s => s.estado === 'OBSERVADA');
            const pendingQuotes = qData.quotes.filter(q => q.estado === 'COTIZACIÓN GENERADA');
            const whPending = whData.orders.filter(o => o.estado === 'PENDIENTE');

            const totalInvoiced = activeSales.reduce((sum, s) => sum + s.total_amount, 0);
            const totalCommission = activeSales.reduce((sum, s) => sum + s.commission, 0);
            const totalUnits = activeSales.reduce((sum, s) => sum + (s.items ? s.items.reduce((acc, i) => acc + i.quantity, 0) : s.quantity || 1), 0);

            document.getElementById('admin-stat-invoiced').innerText = formatCurrency(totalInvoiced);
            document.getElementById('admin-stat-sales').innerText = confirmedSales.length;
            document.getElementById('admin-stat-items').innerText = totalUnits;
            document.getElementById('admin-stat-commissions').innerText = formatCurrency(totalCommission);
            document.getElementById('admin-stat-quotes').innerText = pendingQuotes.length;
            document.getElementById('admin-stat-observed').innerText = observedSales.length;
            document.getElementById('admin-stat-warehouse').innerText = whPending.length;

        } else if (currentUser.rol === 'ALMACEN') {
            document.getElementById('dash-warehouse-stats').classList.remove('hidden');

            const res = await fetch(`/api/warehouse/orders?requester=${currentUser.username}`);
            const data = await res.json();

            const pending = data.orders.filter(o => o.estado === 'PENDIENTE').length;
            const prep = data.orders.filter(o => o.estado === 'PREPARANDO').length;
            const ready = data.orders.filter(o => o.estado === 'LISTO').length;
            const disp = data.orders.filter(o => o.estado === 'DESPACHADO').length;
            const inc = data.orders.filter(o => o.estado === 'INCIDENCIA').length;

            document.getElementById('wh-stat-pending').innerText = pending;
            document.getElementById('wh-stat-preparing').innerText = prep;
            document.getElementById('wh-stat-ready').innerText = ready;
            document.getElementById('wh-stat-dispatched').innerText = disp;
            document.getElementById('wh-stat-incidences').innerText = inc;
        }

        // Shared Rankings Loader
        const rRes = await fetch('/api/sales/rankings');
        const rankings = await rRes.json();
        renderRankings(rankings);

    } catch (err) {
        console.error(err);
        showToast('Error cargando métricas de dashboard', 'error');
    }
}

// Render Shared Rankings Leaderboard
function renderRankings(rankings) {
    const list = document.getElementById('rankings-list');
    list.innerHTML = '';

    if (rankings.length === 0) {
        list.innerHTML = `<div style="text-align:center; padding:1.5rem; color:var(--text-dark);">Aún no hay registros de ventas.</div>`;
        return;
    }

    rankings.forEach((seller, idx) => {
        let medal = '';
        if (idx === 0) medal = '🥇';
        else if (idx === 1) medal = '🥈';
        else if (idx === 2) medal = '🥉';
        else medal = `#${idx + 1}`;

        // Define ranking tiers
        let tierClass = 'bronze';
        let tierName = 'Tier Bronce';
        if (seller.total_invoiced >= 3000) {
            tierClass = 'oro';
            tierName = 'Tier Oro';
        } else if (seller.total_invoiced >= 1000) {
            tierClass = 'plata';
            tierName = 'Tier Plata';
        }

        const row = document.createElement('div');
        row.className = 'leaderboard-row';
        row.innerHTML = `
            <div style="display:flex; align-items:center; gap:0.75rem;">
                <span class="leaderboard-medal">${medal}</span>
                <span class="leaderboard-avatar">${seller.avatar || '👤'}</span>
                <div>
                    <span class="leaderboard-username">${seller.name}</span>
                    <span class="leaderboard-tier ${tierClass}">${tierName}</span>
                </div>
            </div>
            <div style="text-align:right;">
                <span class="leaderboard-amount">${formatCurrency(seller.total_invoiced)}</span>
                <span class="leaderboard-units">${seller.products_sold} uds vendidas</span>
            </div>
        `;
        list.appendChild(row);
    });
}

// ==================== VIEW: CART & NEW QUOTE ====================
function initNewQuoteView() {
    cart = [];
    renderCartTable();
    
    const input = document.getElementById('quote-sku-search');
    const results = document.getElementById('quote-autocomplete-results');
    input.value = '';
    results.classList.add('hidden');

    document.getElementById('panel-customer-details').classList.add('hidden');

    // Auto-complete products search
    input.removeEventListener('input', onQuoteSearchInput);
    input.addEventListener('input', onQuoteSearchInput);

    // Save Quote button
    document.getElementById('btn-save-quote').onclick = submitQuote;
    document.getElementById('btn-cart-continue').onclick = () => {
        if (cart.length === 0) {
            showToast('El carrito está vacío.', 'error');
            return;
        }
        document.getElementById('panel-customer-details').classList.remove('hidden');
        document.getElementById('panel-customer-details').scrollIntoView({ behavior: 'smooth' });
    };
    document.getElementById('btn-customer-back').onclick = () => {
        document.getElementById('panel-customer-details').classList.add('hidden');
    };
}

async function onQuoteSearchInput(e) {
    const q = e.target.value.trim();
    const results = document.getElementById('quote-autocomplete-results');
    if (q.length < 2) {
        results.classList.add('hidden');
        return;
    }

    try {
        const res = await fetch(`/api/products/search?q=${encodeURIComponent(q)}`);
        const list = await res.json();
        renderQuoteAutocomplete(list);
    } catch (err) {
        console.error(err);
    }
}

function renderQuoteAutocomplete(products) {
    const container = document.getElementById('quote-autocomplete-results');
    container.innerHTML = '';
    
    if (products.length === 0) {
        container.innerHTML = `<div class="autocomplete-item">Sin coincidencias</div>`;
        container.classList.remove('hidden');
        return;
    }

    products.forEach(p => {
        const item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.innerHTML = `
            <span style="font-weight:700; color:var(--color-secondary);">${p.sku}</span> - ${p.nombre}
            <span style="font-size:0.75rem; color:var(--text-dark); margin-left:auto;">(${p.category})</span>
        `;
        item.onclick = () => {
            addToCart(p);
            document.getElementById('quote-sku-search').value = '';
            container.classList.add('hidden');
        };
        container.appendChild(item);
    });

    container.classList.remove('hidden');
}

function addToCart(product) {
    const exist = cart.find(i => i.sku === product.sku);
    if (exist) {
        exist.quantity += 1;
    } else {
        cart.push({
            sku: product.sku,
            name: product.nombre,
            quantity: 1,
            price_caja: parseFloat(product.precio_caja) || 0,
            price_mayor: parseFloat(product.precio_mayor) || 0,
            price_minorista: parseFloat(product.precio_minorista) || 0,
            price_web: parseFloat(product.precio_web) || 0,
            price_selected: parseFloat(product.precio_minorista) || 0,
            modality: 'minorista',
            packing: product.packing || 1,
            image: product.image || ''
        });
    }
    renderCartTable();
    showToast('Producto agregado al carrito.');
}

function renderCartTable() {
    const tbody = document.getElementById('cart-table-body');
    tbody.innerHTML = '';

    if (cart.length === 0) {
        tbody.innerHTML = `
            <tr>
              <td colspan="8" style="text-align: center; color: var(--text-dark); padding: 2rem;">
                El carrito está vacío. Utiliza el buscador para agregar productos.
              </td>
            </tr>`;
        document.getElementById('cart-total-amount').innerText = formatCurrency(0);
        document.getElementById('cart-total-commission').innerText = formatCurrency(0);
        return;
    }

    let total = 0;
    let totalComm = 0;

    cart.forEach((item, index) => {
        const subtotal = item.quantity * item.price_selected;
        let comm = 0;
        if (['caja', 'mayor', 'mayor_unidad'].includes(item.modality)) {
            comm = subtotal * 0.01;
        } else {
            comm = item.quantity * 2.00;
        }

        total += subtotal;
        totalComm += comm;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">
                ${item.image ? `<img src="${item.image}" style="width:35px; height:35px; border-radius:6px; object-fit:cover;">` : PRODUCT_PLACEHOLDER_ICON}
            </td>
            <td><strong>${item.sku}</strong></td>
            <td>${item.name} <br> <span style="font-size:0.7rem; color:var(--text-dark);">Packing: x${item.packing}</span></td>
            <td>
                <select class="category-select" style="height:32px; font-size:0.75rem; padding:0 0.5rem;" onchange="updateCartItemModality(${index}, this.value)">
                    <option value="minorista" ${item.modality === 'minorista' ? 'selected' : ''}>Minorista (S/ ${item.price_minorista})</option>
                    <option value="caja" ${item.modality === 'caja' ? 'selected' : ''}>Caja (S/ ${item.price_caja})</option>
                    <option value="mayor" ${item.modality === 'mayor' ? 'selected' : ''}>Por Mayor (S/ ${item.price_mayor})</option>
                    <option value="mayor_unidad" ${item.modality === 'mayor_unidad' ? 'selected' : ''}>Por Mayor Unit. (S/ ${item.price_web})</option>
                </select>
            </td>
            <td style="text-align:center;">
                <div style="display:inline-flex; align-items:center; gap:0.25rem;">
                    <button type="button" class="btn-secondary" style="padding:2px 8px; font-size:0.8rem;" onclick="changeCartItemQty(${index}, -1)">-</button>
                    <input type="number" class="form-input" style="width:50px; text-align:center; padding:0.25rem; height:28px;" value="${item.quantity}" onchange="setCartItemQty(${index}, this.value)">
                    <button type="button" class="btn-secondary" style="padding:2px 8px; font-size:0.8rem;" onclick="changeCartItemQty(${index}, 1)">+</button>
                </div>
            </td>
            <td style="text-align:right; font-weight:600;">${formatCurrency(item.price_selected)}</td>
            <td style="text-align:right; font-weight:700; color:var(--color-secondary);">${formatCurrency(subtotal)}</td>
            <td style="text-align:center;">
                <button type="button" class="btn-secondary" style="color:var(--color-danger); font-size:0.8rem; padding:4px 8px;" onclick="removeCartItem(${index})">✗</button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('cart-total-amount').innerText = formatCurrency(total);
    document.getElementById('cart-total-commission').innerText = formatCurrency(totalComm);
}

window.updateCartItemModality = (index, modality) => {
    const item = cart[index];
    item.modality = modality;
    if (modality === 'minorista') item.price_selected = item.price_minorista;
    else if (modality === 'caja') item.price_selected = item.price_caja;
    else if (modality === 'mayor') item.price_selected = item.price_mayor;
    else if (modality === 'mayor_unidad') item.price_selected = item.price_web;
    renderCartTable();
};

window.changeCartItemQty = (index, delta) => {
    cart[index].quantity = Math.max(1, cart[index].quantity + delta);
    renderCartTable();
};

window.setCartItemQty = (index, val) => {
    cart[index].quantity = Math.max(1, parseInt(val, 10) || 1);
    renderCartTable();
};

window.removeCartItem = (index) => {
    cart.splice(index, 1);
    renderCartTable();
};

async function submitQuote() {
    const customer = {
        name: document.getElementById('cust-name').value.trim(),
        doc: document.getElementById('cust-doc').value.trim(),
        phone: document.getElementById('cust-phone').value.trim(),
        department: document.getElementById('cust-dep').value.trim(),
        province: document.getElementById('cust-prov').value.trim(),
        district: document.getElementById('cust-dist').value.trim(),
        address: document.getElementById('cust-address').value.trim(),
        reference: document.getElementById('cust-ref').value.trim(),
        agency: document.getElementById('cust-agency').value.trim(),
        type: document.getElementById('cust-type').value,
        observations: document.getElementById('cust-obs').value.trim()
    };

    if (!customer.name || !customer.phone || !customer.department || !customer.province || !customer.district || !customer.address || !customer.agency) {
        showToast('Faltan campos obligatorios del cliente.', 'error');
        return;
    }

    const payload = {
        seller: currentUser.username,
        items: cart,
        customer
    };

    try {
        const res = await fetch('/api/quotes/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al crear la cotización', 'error');
            return;
        }
        showToast('Cotización generada exitosamente.');
        cart = [];
        renderCartTable();
        navigate('view-quotes');
    } catch (err) {
        console.error(err);
        showToast('Error de conexión', 'error');
    }
}

// ==================== VIEW: QUOTES LIST & PREVIEW ====================
async function loadQuotesList() {
    try {
        const res = await fetch(`/api/quotes/list?requester=${currentUser.username}`);
        const data = await res.json();
        
        const tbody = document.getElementById('quotes-table-body');
        tbody.innerHTML = '';

        if (!data.quotes || data.quotes.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-dark);">Aún no hay cotizaciones registradas.</td></tr>`;
            return;
        }

        data.quotes.forEach(q => {
            let actionsHtml = `<button class="btn-secondary" style="font-size:0.75rem; padding:4px 8px;" onclick="openQuoteDetail('${q.visible_id}')">Ver 🔍</button>`;
            
            // PDF Download button is always available
            actionsHtml += `<button class="btn-secondary" style="font-size:0.75rem; padding:4px 8px; margin-left: 4px;" onclick="downloadQuotePDFDirectly('${q.visible_id}')">PDF 📄</button>`;
            
            if (q.estado === 'COTIZACIÓN GENERADA') {
                if (currentUser.rol === 'VENDEDOR') {
                    actionsHtml += `<button class="btn-primary" style="font-size:0.75rem; padding:4px 8px; margin-left: 4px;" onclick="openPaymentModal('${q.visible_id}', ${q.total_amount})">Pagar 💳</button>`;
                    actionsHtml += `<button class="btn-danger" style="font-size:0.75rem; padding:4px 8px; margin-left: 4px;" onclick="cancelQuoteDirectly('${q.visible_id}')">Cancelar ❌</button>`;
                } else if (currentUser.rol === 'ADMIN') {
                    // Admins can also cancel quotes
                    actionsHtml += `<button class="btn-danger" style="font-size:0.75rem; padding:4px 8px; margin-left: 4px;" onclick="cancelQuoteDirectly('${q.visible_id}')">Cancelar ❌</button>`;
                }
            }

            const tr = document.createElement('tr');
            
            // Format state badge nicely
            let estadoHtml = q.estado;
            if (q.estado === 'VENTA CONFIRMADA' || q.estado === 'CONVERTIDA EN VENTA') {
                estadoHtml = `CONVERTIDA EN VENTA (${q.sale_id || 'VTA-' + q.visible_id.split('-')[1]})`;
            }

            tr.innerHTML = `
                <td><strong>${q.visible_id}</strong></td>
                <td>${new Date(q.date).toLocaleDateString('es-PE')} ${new Date(q.date).toLocaleTimeString('es-PE', {hour: '2-digit', minute:'2-digit'})}</td>
                <td>${q.seller}</td>
                <td>${q.customer.name}</td>
                <td>${q.customer.department} / ${q.customer.province}</td>
                <td style="font-weight:700;">${formatCurrency(q.total_amount)}</td>
                <td><span class="badge-tag status-${q.estado.toLowerCase().replace(/ /g, '-')}">${estadoHtml}</span></td>
                <td style="text-align:center; white-space: nowrap;">
                    ${actionsHtml}
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error(err);
        showToast('Error al cargar cotizaciones', 'error');
    }
}

// Modal Quote detail view
let activeQuoteObj = null;

window.openQuoteDetail = async (id) => {
    try {
        const res = await fetch(`/api/quotes/detail?id=${id}`);
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al obtener detalle', 'error');
            return;
        }

        activeQuoteObj = data.quote;

        const content = document.getElementById('modal-quote-content');
        
        let itemsHtml = '';
        activeQuoteObj.items.forEach(item => {
            const imgHtml = item.image ? `<img src="${item.image}" style="width:40px; height:40px; border-radius:4px; object-fit:cover; display:block; margin: 0 auto;">` : '🧸';
            itemsHtml += `
                <tr>
                    <td style="border:1px solid #ddd; padding:8px; text-align:center;">${imgHtml}</td>
                    <td style="border:1px solid #ddd; padding:8px;"><strong>${item.sku}</strong></td>
                    <td style="border:1px solid #ddd; padding:8px;">${item.description}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-transform:capitalize;">${item.modality}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:center;">${item.quantity}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:right;">${formatCurrency(item.price_selected)}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:right;"><strong>${formatCurrency(item.total_amount)}</strong></td>
                </tr>
            `;
        });

        content.innerHTML = `
            <div id="quote-printable-content" style="background:#fff; color:#000; padding:1.5rem; border-radius:8px; font-family:'Inter', sans-serif;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #333; padding-bottom:1rem; margin-bottom:1.5rem;">
                    <div>
                        <h2 style="margin:0; font-size:1.8rem; font-weight:800; color:#3b82f6;">KASOWA / YIWU</h2>
                        <span style="font-size:0.8rem; color:#666;">CasaMarket MCP Distribuidora</span>
                    </div>
                    <div style="text-align:right;">
                        <h3 style="margin:0; color:#ef4444;">${activeQuoteObj.visible_id}</h3>
                        <span style="font-size:0.85rem; color:#555;">Fecha: ${new Date(activeQuoteObj.date).toLocaleString('es-PE')}</span>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1.5rem; margin-bottom:1.5rem; font-size:0.85rem; line-height:1.4;">
                    <div>
                        <h4 style="margin:0 0 0.5rem 0; border-bottom:1px solid #ddd; padding-bottom:2px;">DATOS DEL CLIENTE</h4>
                        <div><strong>Nombre/Razón:</strong> ${activeQuoteObj.customer.name}</div>
                        <div><strong>DNI/RUC:</strong> ${activeQuoteObj.customer.doc || '-'}</div>
                        <div><strong>Teléfono:</strong> ${activeQuoteObj.customer.phone}</div>
                        <div><strong>Tipo Cliente:</strong> ${activeQuoteObj.customer.type}</div>
                    </div>
                    <div>
                        <h4 style="margin:0 0 0.5rem 0; border-bottom:1px solid #ddd; padding-bottom:2px;">LOGÍSTICA DE ENVÍO</h4>
                        <div><strong>Destino:</strong> ${activeQuoteObj.customer.department} / ${activeQuoteObj.customer.province} / ${activeQuoteObj.customer.district}</div>
                        <div><strong>Dirección:</strong> ${activeQuoteObj.customer.address}</div>
                        <div><strong>Referencia:</strong> ${activeQuoteObj.customer.reference || '-'}</div>
                        <div><strong>Agencia:</strong> ${activeQuoteObj.customer.agency}</div>
                    </div>
                </div>

                <table style="width:100%; border-collapse:collapse; font-size:0.85rem; margin-bottom:1.5rem;">
                    <thead>
                        <tr style="background:#f3f4f6;">
                            <th style="border:1px solid #ddd; padding:8px; text-align:center; width:60px;">Foto</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">SKU</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">Descripción</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">Modalidad</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:center;">Cant</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:right;">P. Unit</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:right;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>

                <div style="display:flex; justify-content:space-between; align-items:flex-start; font-size:0.85rem;">
                    <div style="max-width:60%;">
                        <strong>Observaciones:</strong><br>
                        <span style="color:#555;">${activeQuoteObj.customer.observations || 'Sin observaciones.'}</span>
                    </div>
                    <div style="text-align:right; font-size:1.1rem;">
                        <strong>MONTO TOTAL:</strong> <span style="font-size:1.4rem; color:#2563eb; font-weight:800;">${formatCurrency(activeQuoteObj.total_amount)}</span>
                    </div>
                </div>
            </div>
        `;

        const payBtn = document.getElementById('btn-modal-quote-pay');
        if (activeQuoteObj.estado === 'COTIZACIÓN GENERADA' && currentUser.rol === 'VENDEDOR') {
            payBtn.classList.remove('hidden');
            payBtn.onclick = () => {
                closeQuoteModal();
                openPaymentModal(activeQuoteObj.visible_id, activeQuoteObj.total_amount);
            };
        } else {
            payBtn.classList.add('hidden');
        }

        document.getElementById('btn-modal-quote-pdf').onclick = downloadQuotePDF;

        document.getElementById('modal-quote-details').classList.remove('hidden');

    } catch (err) {
        console.error(err);
        showToast('Error cargando cotización', 'error');
    }
};

window.closeQuoteModal = () => {
    document.getElementById('modal-quote-details').classList.add('hidden');
    activeQuoteObj = null;
};

window.cancelQuoteDirectly = async (id) => {
    if (!confirm(`¿Está seguro de que desea cancelar la cotización ${id}?`)) return;
    try {
        const res = await fetch('/api/quotes/cancel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quote_id: id, requester: currentUser.username })
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al cancelar la cotización', 'error');
            return;
        }
        showToast('Cotización cancelada exitosamente.');
        loadQuotesList();
    } catch (err) {
        console.error(err);
        showToast('Error de conexión', 'error');
    }
};

window.downloadQuotePDFDirectly = async (id) => {
    try {
        const res = await fetch(`/api/quotes/detail?id=${id}`);
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al obtener detalle', 'error');
            return;
        }
        const quoteObj = data.quote;
        
        const element = document.getElementById('quote-printable-container');
        element.classList.remove('hidden');
        
        let itemsHtml = '';
        quoteObj.items.forEach(item => {
            const imgHtml = item.image ? `<img src="${item.image}" style="width:40px; height:40px; border-radius:4px; object-fit:cover; display:block; margin: 0 auto;">` : '🧸';
            itemsHtml += `
                <tr>
                    <td style="border:1px solid #ddd; padding:8px; text-align:center;">${imgHtml}</td>
                    <td style="border:1px solid #ddd; padding:8px;"><strong>${item.sku}</strong></td>
                    <td style="border:1px solid #ddd; padding:8px;">${item.description}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-transform:capitalize;">${item.modality}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:center;">${item.quantity}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:right;">${formatCurrency(item.price_selected)}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:right;"><strong>${formatCurrency(item.total_amount)}</strong></td>
                </tr>
            `;
        });
        
        element.innerHTML = `
            <div id="quote-printable-content-direct" style="background:#fff; color:#000; padding:1.5rem; border-radius:8px; font-family:'Inter', sans-serif;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #333; padding-bottom:1rem; margin-bottom:1.5rem;">
                    <div>
                        <h2 style="margin:0; font-size:1.8rem; font-weight:800; color:#3b82f6;">KASOWA / YIWU</h2>
                        <span style="font-size:0.8rem; color:#666;">CasaMarket MCP Distribuidora</span>
                    </div>
                    <div style="text-align:right;">
                        <h3 style="margin:0; color:#ef4444;">${quoteObj.visible_id}</h3>
                        <span style="font-size:0.85rem; color:#555;">Fecha: ${new Date(quoteObj.date).toLocaleString('es-PE')}</span>
                    </div>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1.5rem; margin-bottom:1.5rem; font-size:0.85rem; line-height:1.4;">
                    <div>
                        <h4 style="margin:0 0 0.5rem 0; border-bottom:1px solid #ddd; padding-bottom:2px;">DATOS DEL CLIENTE</h4>
                        <div><strong>Nombre/Razón:</strong> ${quoteObj.customer.name}</div>
                        <div><strong>DNI/RUC:</strong> ${quoteObj.customer.doc || '-'}</div>
                        <div><strong>Teléfono:</strong> ${quoteObj.customer.phone}</div>
                        <div><strong>Tipo Cliente:</strong> ${quoteObj.customer.type}</div>
                    </div>
                    <div>
                        <h4 style="margin:0 0 0.5rem 0; border-bottom:1px solid #ddd; padding-bottom:2px;">LOGÍSTICA DE ENVÍO</h4>
                        <div><strong>Destino:</strong> ${quoteObj.customer.department} / ${quoteObj.customer.province} / ${quoteObj.customer.district}</div>
                        <div><strong>Dirección:</strong> ${quoteObj.customer.address}</div>
                        <div><strong>Referencia:</strong> ${quoteObj.customer.reference || '-'}</div>
                        <div><strong>Agencia:</strong> ${quoteObj.customer.agency}</div>
                    </div>
                </div>

                <table style="width:100%; border-collapse:collapse; font-size:0.85rem; margin-bottom:1.5rem;">
                    <thead>
                        <tr style="background:#f3f4f6;">
                            <th style="border:1px solid #ddd; padding:8px; text-align:center; width:60px;">Foto</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">SKU</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">Descripción</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">Modalidad</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:center;">Cant</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:right;">P. Unit</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:right;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>

                <div style="display:flex; justify-content:space-between; align-items:flex-start; font-size:0.85rem;">
                    <div style="max-width:60%;">
                        <strong>Observaciones:</strong><br>
                        <span style="color:#555;">${quoteObj.customer.observations || 'Sin observaciones.'}</span>
                    </div>
                    <div style="text-align:right; font-size:1.1rem;">
                        <strong>MONTO TOTAL:</strong> <span style="font-size:1.4rem; color:#2563eb; font-weight:800;">${formatCurrency(quoteObj.total_amount)}</span>
                    </div>
                </div>
            </div>
        `;
        
        const opt = {
            margin:       0.5,
            filename:     `${quoteObj.visible_id}_${quoteObj.customer.name.replace(/ /g, '_')}.pdf`,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2 },
            jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
        };
        
        await html2pdf().set(opt).from(document.getElementById('quote-printable-content-direct')).save();
        showToast('Generando descarga de PDF...');
        
        setTimeout(() => {
            element.classList.add('hidden');
        }, 1000);
        
    } catch (err) {
        console.error(err);
        showToast('Error al descargar PDF', 'error');
    }
};

// html2pdf download
function downloadQuotePDF() {
    if (!activeQuoteObj) return;
    const element = document.getElementById('quote-printable-content');
    const opt = {
        margin:       0.5,
        filename:     `${activeQuoteObj.visible_id}_${activeQuoteObj.customer.name.replace(/ /g, '_')}.pdf`,
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2 },
        jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
    };
    html2pdf().set(opt).from(element).save();
    showToast('Generando descarga de PDF...');
}

// ==================== VIEW: PAYMENT REGISTRATION ====================
window.openPaymentModal = (quoteId, amount) => {
    document.getElementById('pay-quote-id').value = quoteId;
    document.getElementById('pay-amount').value = parseFloat(amount).toFixed(2);
    document.getElementById('pay-operation').value = '';
    document.getElementById('pay-bank').value = '';
    document.getElementById('pay-obs').value = '';
    document.getElementById('pay-comprobante-base64').value = '';
    document.getElementById('pay-image-preview').style.display = 'none';

    // Show Cash authorizations for admin bypass
    if (currentUser.rol === 'ADMIN') {
        document.getElementById('cash-exemption-group').classList.remove('hidden');
        document.getElementById('pay-cash-authorized').checked = false;
    } else {
        document.getElementById('cash-exemption-group').classList.add('hidden');
    }

    // Capture file upload
    const uploader = document.getElementById('pay-file-upload');
    const preview = document.getElementById('pay-preview-img');
    const previewBox = document.getElementById('pay-image-preview');
    const base64Input = document.getElementById('pay-comprobante-base64');

    uploader.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onloadend = () => {
            base64Input.value = reader.result;
            preview.src = reader.result;
            previewBox.style.display = 'flex';
        };
        reader.readAsDataURL(file);
    };

    const form = document.getElementById('payment-registration-form');
    form.onsubmit = submitPayment;

    document.getElementById('modal-register-payment').classList.remove('hidden');
};

window.closePaymentModal = () => {
    document.getElementById('modal-register-payment').classList.add('hidden');
};

async function submitPayment(e) {
    e.preventDefault();

    const quote_id = document.getElementById('pay-quote-id').value;
    const method = document.getElementById('pay-method').value;
    const amount = parseFloat(document.getElementById('pay-amount').value);
    const operation = document.getElementById('pay-operation').value.trim();
    const bank = document.getElementById('pay-bank').value.trim();
    const obs = document.getElementById('pay-obs').value.trim();
    const comprobante_base64 = document.getElementById('pay-comprobante-base64').value;
    
    // Exception bypass
    const cash_authorized = document.getElementById('pay-cash-authorized')?.checked || false;

    if (method !== 'Efectivo' && !comprobante_base64) {
        showToast('Debe cargar una captura del comprobante de pago.', 'error');
        return;
    }

    const form = document.getElementById('payment-registration-form');
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = 'Procesando...';
    }

    const payload = {
        quote_id,
        seller: currentUser.username,
        payment: {
            method,
            amount,
            operation,
            bank,
            comprobante_base64,
            cash_authorized,
            obs
        }
    };

    try {
        const res = await fetch('/api/sales/register-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al procesar pago', 'error');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerText = 'Confirmar Pago';
            }
            return;
        }
        showToast('Pago registrado. Venta confirmada logísticamente.');
        closePaymentModal();
        navigate('view-sales');
    } catch (err) {
        console.error(err);
        showToast('Error de comunicación', 'error');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = 'Confirmar Pago';
        }
    }
}

// ==================== VIEW: SALES & AUDITING ====================
async function loadSalesList() {
    try {
        const res = await fetch(`/api/sales/list?requester=${currentUser.username}`);
        const data = await res.json();

        const tbody = document.getElementById('sales-table-body');
        tbody.innerHTML = '';

        if (!data.sales || data.sales.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:2rem; color:var(--text-dark);">Aún no hay ventas confirmadas.</td></tr>`;
            return;
        }

        data.sales.forEach(s => {
            const hasAudit = currentUser.rol === 'ADMIN';
            const actionBtn = hasAudit 
                ? `<button class="btn-secondary" style="font-size:0.75rem; padding:4px 8px;" onclick="openAuditModal('${s.visible_id}')">Auditar ⚖️</button>` 
                : `<span style="font-size:0.75rem; color:var(--text-dark);">Bajo revisión</span>`;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${s.visible_id}</strong></td>
                <td>${s.quote_id}</td>
                <td>${s.seller}</td>
                <td>${s.customer ? s.customer.name : 'Cliente Histórico'}</td>
                <td style="font-weight:700;">${formatCurrency(s.total_amount)}</td>
                <td style="color:var(--color-accent); font-weight:700;">${formatCurrency(s.commission)}</td>
                <td>${s.payment ? s.payment.method : 'Otros'}</td>
                <td><span class="badge-tag status-${s.estado.toLowerCase()}">${s.estado}</span></td>
                <td style="text-align:center;">${actionBtn}</td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error(err);
        showToast('Error cargando ventas', 'error');
    }
}

// Audit Modal View
let activeAuditSale = null;

window.openAuditModal = async (visibleId) => {
    try {
        const res = await fetch(`/api/sales/list?requester=${currentUser.username}`);
        const data = await res.json();
        const sale = data.sales.find(s => s.visible_id === visibleId);
        if (!sale) return;

        activeAuditSale = sale;

        document.getElementById('audit-sale-id').innerText = sale.visible_id;
        
        const statusBadge = document.getElementById('audit-sale-status');
        statusBadge.innerText = sale.estado;
        statusBadge.className = `badge-tag status-${sale.estado.toLowerCase()}`;

        document.getElementById('audit-sale-seller').innerText = sale.seller;
        document.getElementById('audit-sale-customer').innerText = sale.customer ? sale.customer.name : 'Cliente Histórico';
        document.getElementById('audit-sale-destination').innerText = sale.destination;
        document.getElementById('audit-sale-amount').innerText = formatCurrency(sale.total_amount);
        document.getElementById('audit-sale-commission').innerText = formatCurrency(sale.commission);
        document.getElementById('audit-sale-paymethod').innerText = sale.payment ? sale.payment.method : 'Efectivo';
        
        const img = document.getElementById('audit-comprobante-img');
        const warningBox = document.getElementById('audit-comprobante-box');

        if (sale.payment && sale.payment.comprobante_base64) {
            img.src = sale.payment.comprobante_base64;
            img.style.display = 'block';
            
            // Check for duplicate warning
            if (sale.payment.duplicate_warning) {
                showToast(sale.payment.duplicate_warning, 'error');
            }
        } else {
            img.style.display = 'none';
        }

        document.getElementById('audit-motive').value = sale.anulacion_motivo || sale.observacion_motivo || '';

        // Handlers
        document.getElementById('btn-audit-validate').onclick = () => submitAuditAction('VALIDAR');
        document.getElementById('btn-audit-observe').onclick = () => submitAuditAction('OBSERVAR');
        document.getElementById('btn-audit-annul').onclick = () => submitAuditAction('ANULAR');

        document.getElementById('modal-audit-sale').classList.remove('hidden');

    } catch (err) {
        console.error(err);
    }
};

window.closeAuditModal = () => {
    document.getElementById('modal-audit-sale').classList.add('hidden');
    activeAuditSale = null;
};

async function submitAuditAction(action) {
    if (!activeAuditSale) return;
    const motive = document.getElementById('audit-motive').value.trim();

    if ((action === 'OBSERVAR' || action === 'ANULAR') && !motive) {
        showToast('Debe ingresar un motivo para realizar esta acción.', 'error');
        return;
    }

    const payload = {
        sale_id: activeAuditSale.id,
        action,
        motive,
        requester: currentUser.username
    };

    try {
        const res = await fetch('/api/sales/audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error de auditoría', 'error');
            return;
        }
        showToast(`Venta auditada exitosamente (${action}).`);
        closeAuditModal();
        loadSalesList();
    } catch (err) {
        console.error(err);
        showToast('Error de conexión', 'error');
    }
}

// ==================== VIEW: MI BILLETERA ====================
async function loadWalletData() {
    try {
        const res = await fetch(`/api/sales/my-wallet?username=${currentUser.username}`);
        const data = await res.json();

        // Eye hidden logic
        if (balanceHidden) {
            walletBalanceAmount.innerText = 'S/ ••••••';
            document.getElementById('btn-hide-wallet').innerText = '🙈';
        } else {
            walletBalanceAmount.innerText = formatCurrency(data.balance);
            document.getElementById('btn-hide-wallet').innerText = '👁️';
        }

        document.getElementById('btn-hide-wallet').onclick = () => {
            balanceHidden = !balanceHidden;
            localStorage.setItem('balance_hidden', balanceHidden);
            loadWalletData();
        };

        // Export Excel Link
        btnExportExcel.onclick = () => {
            window.location.href = `/api/sales/export-excel?username=${currentUser.username}`;
        };

        // Render Ledger Tables
        const tbody = document.getElementById('wallet-table-body');
        tbody.innerHTML = '';

        if (!data.sales || data.sales.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:2rem; color:var(--text-dark);">Aún no hay transacciones.</td></tr>`;
            return;
        }

        data.sales.forEach(m => {
            const isReversion = m.commission < 0;
            const commText = isReversion 
                ? `<span style="color:var(--color-danger); font-weight:700;">-${formatCurrency(Math.abs(m.commission))}</span>`
                : `<span style="color:var(--color-success); font-weight:700;">+${formatCurrency(m.commission)}</span>`;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${new Date(m.date).toLocaleDateString('es-PE')}</td>
                <td><strong>${m.concept}</strong></td>
                <td>${m.sale_id}</td>
                <td>${formatCurrency(m.total_amount)}</td>
                <td>${commText}</td>
                <td><span class="badge-tag status-${m.estado.toLowerCase()}">${m.estado}</span></td>
            `;
            tbody.appendChild(tr);
        });

        // Initialize Wallet Graphs
        renderWalletCharts(data.sales);

    } catch (err) {
        console.error(err);
    }
}

// Chart.js render wallet graphs
function renderWalletCharts(ledgerMovements) {
    if (commissionHistoryChart) commissionHistoryChart.destroy();
    if (commissionModalityChart) commissionModalityChart.destroy();

    // Line Chart: Cumulative comision timeline
    const chronological = [...ledgerMovements].sort((a, b) => new Date(a.date) - new Date(b.date));
    
    let currentSum = 0;
    const timelineData = chronological.map(m => {
        currentSum += m.commission;
        return {
            x: new Date(m.date).toLocaleDateString('es-PE'),
            y: parseFloat(currentSum.toFixed(2))
        };
    });

    const ctxLine = document.getElementById('wallet-history-chart').getContext('2d');
    commissionHistoryChart = new Chart(ctxLine, {
        type: 'line',
        data: {
            labels: timelineData.map(d => d.x),
            datasets: [{
                label: 'Balance Acumulado (S/)',
                data: timelineData.map(d => d.y),
                borderColor: '#a855f7',
                backgroundColor: 'rgba(168, 85, 247, 0.1)',
                tension: 0.3,
                fill: true,
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { grid: { color: 'rgba(255,255,255,0.05)' } },
                x: { grid: { display: false } }
            }
        }
    });

    // Pie Chart: Modality splits
    let cajaCount = 0;
    let mayorCount = 0;
    let minoristaCount = 0;

    ledgerMovements.forEach(m => {
        if (m.commission < 0) return; // ignore reversions for volume split
        if (m.concept.toLowerCase().includes('caja')) cajaCount++;
        else if (m.concept.toLowerCase().includes('mayor')) mayorCount++;
        else minoristaCount++;
    });

    const ctxPie = document.getElementById('wallet-modality-chart').getContext('2d');
    commissionModalityChart = new Chart(ctxPie, {
        type: 'doughnut',
        data: {
            labels: ['Por Caja', 'Por Mayor', 'Por Menor'],
            datasets: [{
                data: [cajaCount, mayorCount, minoristaCount],
                backgroundColor: ['#22d3ee', '#fbbf24', '#a855f7'],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#fff' } }
            }
        }
    });
}

// ==================== VIEW: LOGÍSTICA & ALMACÉN ====================
async function loadWarehouseList() {
    try {
        const res = await fetch(`/api/warehouse/orders?requester=${currentUser.username}`);
        const data = await res.json();

        const tbody = document.getElementById('warehouse-table-body');
        tbody.innerHTML = '';

        if (!data.orders || data.orders.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-dark);">Aún no hay órdenes pendientes.</td></tr>`;
            return;
        }

        data.orders.forEach(o => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${o.visible_id}</strong></td>
                <td>${o.sale_id}</td>
                <td>${new Date(o.date).toLocaleDateString('es-PE')}</td>
                <td>${o.seller}</td>
                <td>${o.customer.name}</td>
                <td>${o.customer.department} / ${o.customer.province}</td>
                <td>${o.total_units}</td>
                <td><span class="badge-tag status-${o.estado.toLowerCase()}">${o.estado}</span></td>
                <td style="text-align:center;">
                    <button class="btn-secondary" style="font-size:0.75rem; padding:4px 8px;" onclick="openWarehouseModal('${o.visible_id}')">Embalaje 📦</button>
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error(err);
        showToast('Error cargando almacén', 'error');
    }
}

let activeWarehouseOrder = null;

window.openWarehouseModal = async (visibleId) => {
    try {
        const res = await fetch(`/api/warehouse/orders?requester=${currentUser.username}`);
        const data = await res.json();
        const order = data.orders.find(o => o.visible_id === visibleId);
        if (!order) return;

        activeWarehouseOrder = order;

        const content = document.getElementById('modal-warehouse-content');
        
        let itemsHtml = '';
        order.items.forEach(item => {
            itemsHtml += `
                <tr>
                    <td style="border:1px solid #ddd; padding:8px;"><strong>${item.sku}</strong></td>
                    <td style="border:1px solid #ddd; padding:8px;">${item.description}</td>
                    <td style="border:1px solid #ddd; padding:8px; text-align:center; font-weight:700;">${item.quantity}</td>
                </tr>
            `;
        });

        // Set picking template layout
        content.innerHTML = `
            <div id="picking-printable-content" style="background:#fff; color:#000; padding:1.5rem; border-radius:8px; font-family:'Inter', sans-serif;">
                <div style="text-align:center; border-bottom:2px dashed #000; padding-bottom:1rem; margin-bottom:1.5rem;">
                    <h2 style="margin:0; font-size:1.6rem; font-weight:900;">CASA MARKET - HOJA DE PICKING</h2>
                    <h3 style="margin:5px 0 0 0; color:#4b5563;">ORDEN: ${order.visible_id} (Ref: ${order.sale_id})</h3>
                    <span style="font-size:0.8rem;">Fecha Emisión: ${new Date(order.date).toLocaleString('es-PE')}</span>
                </div>

                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1.5rem; margin-bottom:1.5rem; font-size:0.85rem; line-height:1.4;">
                    <div>
                        <strong>CLIENTE:</strong> ${order.customer.name}<br>
                        <strong>CELULAR:</strong> ${order.customer.phone}<br>
                        <strong>TIPO:</strong> ${order.customer.type}
                    </div>
                    <div>
                        <strong>ENVÍO LOGÍSTICO:</strong><br>
                        <strong>AGENCIA:</strong> ${order.customer.agency.toUpperCase()}<br>
                        <strong>DESTINO:</strong> ${order.customer.department} - ${order.customer.province} - ${order.customer.district}<br>
                        <strong>DIRECCIÓN:</strong> ${order.customer.address}
                    </div>
                </div>

                <table style="width:100%; border-collapse:collapse; font-size:0.9rem; margin-bottom:1.5rem;">
                    <thead>
                        <tr style="background:#e5e7eb;">
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">SKU / CÓDIGO</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:left;">PRODUCTO DESCRIPCIÓN</th>
                            <th style="border:1px solid #ddd; padding:8px; text-align:center; width:100px;">CANTIDAD</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>

                <div style="font-size:0.8rem; border-top:1px dashed #000; padding-top:1rem; margin-top:2rem; display:flex; justify-content:space-between;">
                    <div><strong>Operador Almacén:</strong> ____________________</div>
                    <div><strong>Firma Despachador:</strong> ____________________</div>
                </div>
            </div>
        `;

        // Configure Action buttons
        const actionBtn = document.getElementById('btn-wh-action');
        const incidenceBtn = document.getElementById('btn-wh-incidence');

        if (order.estado === 'PENDIENTE') {
            actionBtn.innerHTML = '<span>Iniciar Preparación 🔄</span>';
            actionBtn.onclick = () => updateWarehouseStatus(order.id, 'PREPARANDO');
            actionBtn.classList.remove('hidden');
            incidenceBtn.classList.remove('hidden');
        } else if (order.estado === 'PREPARANDO') {
            actionBtn.innerHTML = '<span>Marcar Listo ✅</span>';
            actionBtn.onclick = () => updateWarehouseStatus(order.id, 'LISTO');
            actionBtn.classList.remove('hidden');
            incidenceBtn.classList.remove('hidden');
        } else if (order.estado === 'LISTO') {
            actionBtn.innerHTML = '<span>Despachar Pedido 🚚</span>';
            actionBtn.onclick = () => updateWarehouseStatus(order.id, 'DESPACHADO');
            actionBtn.classList.remove('hidden');
            incidenceBtn.classList.remove('hidden');
        } else {
            actionBtn.classList.add('hidden');
            incidenceBtn.classList.add('hidden');
        }

        // Configure Incidences
        incidenceBtn.onclick = () => {
            closeWarehouseModal();
            openIncidenceModal(order.visible_id);
        };

        // Print handler
        document.getElementById('btn-wh-print').onclick = () => {
            const printArea = document.getElementById('quote-printable-container');
            printArea.innerHTML = document.getElementById('picking-printable-content').innerHTML;
            window.print();
        };

        document.getElementById('modal-warehouse-order').classList.remove('hidden');

    } catch (err) {
        console.error(err);
    }
};

window.closeWarehouseModal = () => {
    document.getElementById('modal-warehouse-order').classList.add('hidden');
    activeWarehouseOrder = null;
};

async function updateWarehouseStatus(orderId, status) {
    const payload = {
        order_id: orderId,
        status,
        operator: currentUser.username
    };

    try {
        const res = await fetch('/api/warehouse/update-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al actualizar', 'error');
            return;
        }
        showToast(`Orden actualizada a ${status}.`);
        closeWarehouseModal();
        loadWarehouseList();
    } catch (err) {
        console.error(err);
    }
}

// Incidences Modal
window.openIncidenceModal = (orderId) => {
    document.getElementById('inc-order-id').value = orderId;
    document.getElementById('inc-obs').value = '';
    
    const form = document.getElementById('warehouse-incidence-form');
    form.onsubmit = submitIncidence;

    document.getElementById('modal-warehouse-incidence').classList.remove('hidden');
};

window.closeIncidenceModal = () => {
    document.getElementById('modal-warehouse-incidence').classList.add('hidden');
};

async function submitIncidence(e) {
    e.preventDefault();
    const order_id = document.getElementById('inc-order-id').value;
    const type = document.getElementById('inc-type').value;
    const obs = document.getElementById('inc-obs').value.trim();

    const payload = {
        order_id,
        status: 'INCIDENCIA',
        incidencia_tipo: type,
        incidencia_obs: obs,
        operator: currentUser.username
    };

    try {
        const res = await fetch('/api/warehouse/update-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al reportar', 'error');
            return;
        }
        showToast('Incidencia reportada con éxito.');
        closeIncidenceModal();
        loadWarehouseList();
    } catch (err) {
        console.error(err);
    }
}

// ==================== VIEW: INCIDENCIAS ====================
async function loadIncidenciasList() {
    try {
        const res = await fetch(`/api/warehouse/orders?requester=${currentUser.username}`);
        const data = await res.json();

        const tbody = document.getElementById('incidencias-table-body');
        tbody.innerHTML = '';

        const incidents = data.orders.filter(o => o.estado === 'INCIDENCIA');

        if (incidents.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-dark);">No hay incidencias activas de stock.</td></tr>`;
            return;
        }

        incidents.forEach(o => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${o.visible_id}</strong></td>
                <td>${o.incidencia_fecha ? new Date(o.incidencia_fecha).toLocaleDateString('es-PE') : '-'}</td>
                <td>${o.incidencia_operador || o.operador || '-'}</td>
                <td>${o.customer.name}</td>
                <td style="color:var(--color-danger); font-weight:700;">${o.incidencia_tipo || 'Desconocido'}</td>
                <td>${o.incidencia_motivo || '-'}</td>
                <td><span class="badge-tag status-incidencia">${o.estado}</span></td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error(err);
    }
}

// ==================== VIEW: VENDEDORES (User personal) ====================
async function loadUsersList() {
    try {
        const res = await fetch(`/api/admin/users?requester=${currentUser.username}`);
        const data = await res.json();

        const tbody = document.getElementById('admin-users-table-body');
        tbody.innerHTML = '';

        data.users.forEach(u => {
            const statusLabel = u.activo ? 'Activo' : 'Inactivo';
            const actionBtnText = u.activo ? 'Desactivar' : 'Activar';
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center; font-size:1.5rem;">${u.avatar || '👤'}</td>
                <td><strong>${u.username}</strong></td>
                <td>${u.name}</td>
                <td>${u.pseudonym || u.name}</td>
                <td><span class="badge-role ${u.rol.toLowerCase()}">${u.rol}</span></td>
                <td>
                    <button class="btn-secondary" style="font-size:0.75rem; padding:4px 8px;" onclick="toggleUserActive('${u.username}', ${u.activo})">
                        ${actionBtnText}
                    </button>
                </td>
                <td>
                    <select class="category-select" style="height:32px; font-size:0.75rem; padding:0 0.5rem;" onchange="changeUserRole('${u.username}', this.value)">
                        <option value="VENDEDOR" ${u.rol === 'VENDEDOR' ? 'selected' : ''}>Vendedor</option>
                        <option value="ADMIN" ${u.rol === 'ADMIN' ? 'selected' : ''}>Admin</option>
                        <option value="ALMACEN" ${u.rol === 'ALMACEN' ? 'selected' : ''}>Almacén</option>
                    </select>
                </td>
            `;
            tbody.appendChild(tr);
        });

        // Set create user form
        const form = document.getElementById('admin-create-user-form');
        form.onsubmit = submitCreateUser;

        // Emoji selectors in creator
        document.querySelectorAll('.create-emoji').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.create-emoji').forEach(b => b.classList.remove('selected'));
                btn.classList.add('selected');
                document.getElementById('create-selected-emoji').value = btn.getAttribute('data-emoji');
            };
        });

    } catch (err) {
        console.error(err);
    }
}

window.toggleUserActive = async (username, currentActive) => {
    try {
        const res = await fetch('/api/admin/toggle-user-active', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username,
                activo: !currentActive,
                requester: currentUser.username
            })
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al modificar', 'error');
            return;
        }
        showToast('Estado del usuario actualizado.');
        loadUsersList();
    } catch (err) {
        console.error(err);
    }
};

window.changeUserRole = async (username, newRole) => {
    try {
        const res = await fetch('/api/admin/change-user-role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username,
                rol: newRole,
                requester: currentUser.username
            })
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al cambiar rol', 'error');
            return;
        }
        showToast('Rol de usuario actualizado.');
        loadUsersList();
    } catch (err) {
        console.error(err);
    }
};

async function submitCreateUser(e) {
    e.preventDefault();
    
    const username = document.getElementById('create-username').value.trim();
    const name = document.getElementById('create-name').value.trim();
    const pseudonym = document.getElementById('create-pseudonym').value.trim();
    const password = document.getElementById('create-password').value.trim();
    const rol = document.getElementById('create-role').value;
    const avatar = document.getElementById('create-selected-emoji').value;

    const payload = {
        username,
        name,
        pseudonym,
        password,
        rol,
        avatar,
        requester: currentUser.username
    };

    try {
        const res = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al crear usuario', 'error');
            return;
        }
        showToast('Nuevo personal registrado exitosamente.');
        document.getElementById('admin-create-user-form').reset();
        loadUsersList();
    } catch (err) {
        console.error(err);
    }
}

// ==================== VIEW: AUDITORÍA ====================
async function loadAuditoriaList() {
    try {
        const res = await fetch(`/api/admin/audit-logs?requester=${currentUser.username}`);
        const data = await res.json();

        const tbody = document.getElementById('auditoria-table-body');
        tbody.innerHTML = '';

        if (!data.logs || data.logs.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-dark);">Aún no hay logs de auditoría.</td></tr>`;
            return;
        }

        data.logs.forEach(l => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-size:0.75rem;">${new Date(l.fecha).toLocaleString('es-PE')}</td>
                <td><strong>${l.usuario}</strong></td>
                <td>${l.accion}</td>
                <td>${l.entidad}</td>
                <td><strong>${l.entidad_id}</strong></td>
                <td><span style="color:var(--text-dark);">${l.estado_anterior || '-'}</span></td>
                <td><span style="color:var(--color-secondary); font-weight:600;">${l.estado_nuevo || '-'}</span></td>
                <td style="font-size:0.8rem; color:var(--text-muted);">${l.motivo || '-'}</td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error(err);
    }
}

// ==================== VIEW: PROFILE ====================
function initProfileView() {
    document.getElementById('profile-username').value = currentUser.username;
    document.getElementById('profile-name').value = currentUser.name || '';
    document.getElementById('profile-pseudonym').value = currentUser.pseudonym || '';
    document.getElementById('profile-password').value = '';
    document.getElementById('profile-avatar-display').innerText = currentUser.avatar || '👤';
    document.getElementById('profile-selected-emoji').value = currentUser.avatar || '👤';

    // Emoji click
    document.querySelectorAll('.select-profile-emoji').forEach(btn => {
        btn.onclick = () => {
            const emoji = btn.getAttribute('data-emoji');
            document.getElementById('profile-avatar-display').innerText = emoji;
            document.getElementById('profile-selected-emoji').value = emoji;
        };
    });

    // Custom Profile Photo Base64 upload
    const fileInput = document.getElementById('profile-file-upload');
    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onloadend = () => {
            document.getElementById('profile-avatar-display').innerHTML = `<img src="${reader.result}" style="width:100%; height:100%; object-fit:cover;">`;
            document.getElementById('profile-selected-emoji').value = reader.result;
        };
        reader.readAsDataURL(file);
    };

    const form = document.getElementById('profile-edit-form');
    form.onsubmit = submitProfileUpdate;
}

async function submitProfileUpdate(e) {
    e.preventDefault();
    
    const name = document.getElementById('profile-name').value.trim();
    const pseudonym = document.getElementById('profile-pseudonym').value.trim();
    const password = document.getElementById('profile-password').value.trim();
    const avatar = document.getElementById('profile-selected-emoji').value;

    const payload = {
        username: currentUser.username,
        name,
        pseudonym,
        avatar
    };

    if (password) {
        payload.password = password;
    }

    try {
        const res = await fetch('/api/auth/update-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error || 'Error al actualizar perfil', 'error');
            return;
        }
        
        currentUser.name = data.user.name;
        currentUser.pseudonym = data.user.pseudonym;
        currentUser.avatar = data.user.avatar;

        localStorage.setItem('user', JSON.stringify(currentUser));
        
        // Refresh sidebar
        initApp();
        showToast('Perfil actualizado correctamente.');
    } catch (err) {
        console.error(err);
    }
}

// ==================== VIEW: PRODUCTS CATALOG ====================
async function loadCatalogPage() {
    try {
        // Load categories list to filter dropdown
        const catRes = await fetch('/api/products/categories');
        const categories = await catRes.json();
        
        const catFilter = document.getElementById('catalog-category-filter');
        // Save selected filter
        const lastVal = catFilter.value;
        catFilter.innerHTML = '<option value="">Todas las Categorías</option>';
        categories.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c;
            opt.innerText = c;
            if (c === lastVal) opt.selected = true;
            catFilter.appendChild(opt);
        });

        // Search inputs
        const searchInput = document.getElementById('catalog-search');
        searchInput.removeEventListener('input', onCatalogSearchInput);
        searchInput.addEventListener('input', onCatalogSearchInput);

        catFilter.onchange = () => {
            catalogSelectedCategory = catFilter.value;
            catalogCurrentPage = 1;
            fetchCatalog();
        };

        document.getElementById('btn-catalog-prev').onclick = () => {
            if (catalogCurrentPage > 1) {
                catalogCurrentPage--;
                fetchCatalog();
            }
        };

        document.getElementById('btn-catalog-next').onclick = () => {
            if (catalogCurrentPage < catalogTotalPages) {
                catalogCurrentPage++;
                fetchCatalog();
            }
        };

        fetchCatalog();

    } catch (err) {
        console.error(err);
    }
}

async function onCatalogSearchInput(e) {
    catalogSearchQuery = e.target.value.trim();
    catalogCurrentPage = 1;
    fetchCatalog();
}

async function fetchCatalog() {
    const url = `/api/products/list?page=${catalogCurrentPage}&search=${encodeURIComponent(catalogSearchQuery)}&category=${encodeURIComponent(catalogSelectedCategory)}`;
    try {
        const res = await fetch(url);
        const data = await res.json();

        catalogTotalPages = data.totalPages || 1;
        document.getElementById('catalog-page-indicator').innerText = `Página ${catalogCurrentPage} de ${catalogTotalPages}`;
        
        document.getElementById('btn-catalog-prev').disabled = (catalogCurrentPage === 1);
        document.getElementById('btn-catalog-next').disabled = (catalogCurrentPage === catalogTotalPages);

        renderCatalogGrid(data.products || []);
    } catch (err) {
        console.error(err);
    }
}

function renderCatalogGrid(products) {
    const grid = document.getElementById('catalog-products-grid');
    grid.innerHTML = '';

    if (products.length === 0) {
        grid.innerHTML = `<div style="grid-column: 1/-1; text-align:center; padding:3rem; color:var(--text-dark);">No se encontraron productos en el catálogo.</div>`;
        return;
    }

    products.forEach(p => {
        const card = document.createElement('div');
        card.className = 'product-card';
        card.innerHTML = `
            <div class="product-card-image">
                ${p.image ? `<img src="${p.image}" alt="${p.nombre}">` : PRODUCT_PLACEHOLDER_ICON}
            </div>
            <div class="product-card-details">
                <div class="product-card-category">${p.category}</div>
                <div class="product-card-title">${p.nombre}</div>
                <div class="product-card-sku">SKU: ${p.sku}</div>
                <div style="font-size:0.75rem; color:var(--text-dark); margin-top:2px;">Packing: x${p.packing || 1}</div>
                <div class="product-card-prices" style="margin-top:0.75rem;">
                    <div><span class="price-label">Minorista:</span> <span class="price-value">${formatCurrency(p.precio_minorista)}</span></div>
                    <div><span class="price-label">Caja:</span> <span class="price-value">${formatCurrency(p.precio_caja)}</span></div>
                </div>
                <button class="btn-secondary" style="margin-top: 1rem; width:100%; font-size:0.75rem; padding:0.5rem;" onclick="openProductDetail('${p.sku}')">Ver Ficha Técnica 🔍</button>
            </div>
        `;
        grid.appendChild(card);
    });
}

// Extended catalogue product detail modal (Gallery & Videos)
let activeProductObj = null;

window.openProductDetail = async (sku) => {
    try {
        const res = await fetch(`/api/products/search?q=${sku}`);
        const data = await res.json();
        const p = data.find(item => item.sku === sku);
        if (!p) return;

        activeProductObj = p;

        document.getElementById('detail-product-title').innerText = `Ficha Técnica: ${p.sku}`;
        document.getElementById('detail-product-name').innerText = p.nombre;
        document.getElementById('detail-product-sku').innerText = `SKU: ${p.sku}`;
        document.getElementById('detail-product-cat').innerText = p.category;
        document.getElementById('detail-product-packing').innerText = p.packing || 1;

        document.getElementById('detail-price-caja').innerText = formatCurrency(p.precio_caja);
        document.getElementById('detail-price-mayor').innerText = formatCurrency(p.precio_mayor);
        document.getElementById('detail-price-minorista').innerText = formatCurrency(p.precio_minorista);
        document.getElementById('detail-price-web').innerText = formatCurrency(p.precio_web);

        // Render main image
        const imgBox = document.getElementById('detail-img-box');
        if (p.image) {
            imgBox.innerHTML = `<img id="detail-main-img" src="${p.image}" style="max-height:100%; object-fit:contain; width:100%;">`;
        } else {
            imgBox.innerHTML = `<span style="font-size:4rem;">${PRODUCT_PLACEHOLDER_ICON}</span>`;
        }

        // Render additional gallery thumbnails
        const thumbList = document.getElementById('detail-gallery-thumbnails');
        thumbList.innerHTML = '';
        
        // Add main picture as thumbnail
        if (p.image) {
            addThumbnail(p.image);
        }

        // Add additional pictures
        if (p.imagenes_adicionales && p.imagenes_adicionales.length > 0) {
            p.imagenes_adicionales.forEach(imgBase64 => addThumbnail(imgBase64));
        }

        function addThumbnail(base64) {
            const t = document.createElement('div');
            t.className = 'gallery-thumb';
            t.innerHTML = `<img src="${base64}">`;
            t.onclick = () => {
                document.querySelectorAll('.gallery-thumb').forEach(div => div.classList.remove('active'));
                t.classList.add('active');
                imgBox.innerHTML = `<img id="detail-main-img" src="${base64}" style="max-height:100%; object-fit:contain; width:100%;">`;
            };
            thumbList.appendChild(t);
        }

        // Videos Render list
        const videoList = document.getElementById('detail-videos-list');
        videoList.innerHTML = '';

        if (p.videos && p.videos.length > 0) {
            p.videos.forEach((vidBase64, idx) => {
                const card = document.createElement('div');
                card.style = 'border:1px solid rgba(255,255,255,0.06); border-radius:8px; overflow:hidden; background:#000; display:flex; justify-content:center; max-height:180px;';
                card.innerHTML = `<video src="${vidBase64}" controls style="max-height:100%; width:100%;"></video>`;
                videoList.appendChild(card);
            });
        } else {
            videoList.innerHTML = `<div style="font-size:0.75rem; color:var(--text-dark); text-align:center; padding:1rem; border: 1px dashed rgba(255,255,255,0.04); border-radius:8px;">No hay videos de demostración cargados.</div>`;
        }

        // Admin multimedia controls configuration
        const mediaControls = document.getElementById('admin-product-media-controls');
        if (currentUser.rol === 'ADMIN') {
            mediaControls.classList.remove('hidden');
            setupAdminMediaUploads(p.sku);
        } else {
            mediaControls.classList.add('hidden');
        }

        document.getElementById('modal-product-detail').classList.remove('hidden');

    } catch (err) {
        console.error(err);
    }
};

window.closeProductModal = () => {
    document.getElementById('modal-product-detail').classList.add('hidden');
    activeProductObj = null;
};

// Admin media file uploads capture
function setupAdminMediaUploads(sku) {
    // 1. Upload Principal
    document.getElementById('btn-admin-upload-principal').onclick = () => {
        const uploader = document.getElementById('product-image-uploader');
        uploader.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onloadend = async () => {
                try {
                    const res = await fetch('/api/products/upload-image', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ sku, image: reader.result })
                    });
                    if (res.ok) {
                        showToast('Imagen principal actualizada.');
                        closeProductModal();
                        fetchCatalog();
                    }
                } catch (err) {
                    console.error(err);
                }
            };
            reader.readAsDataURL(file);
        };
        uploader.click();
    };

    // 2. Upload Gallery
    document.getElementById('btn-admin-upload-gallery').onclick = () => {
        const uploader = document.getElementById('product-additional-images-uploader');
        uploader.onchange = async (e) => {
            const files = Array.from(e.target.files);
            if (files.length === 0) return;

            for (const file of files) {
                const reader = new FileReader();
                reader.onloadend = async () => {
                    try {
                        const res = await fetch('/api/admin/products/media', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                sku,
                                type: 'image',
                                content: reader.result,
                                requester: currentUser.username
                            })
                        });
                        if (res.ok) {
                            showToast('Imagen agregada a la galería.');
                        }
                    } catch (err) {
                        console.error(err);
                    }
                };
                reader.readAsDataURL(file);
            }
            closeProductModal();
            fetchCatalog();
        };
        uploader.click();
    };

    // 3. Upload Video
    document.getElementById('btn-admin-upload-video').onclick = () => {
        const uploader = document.getElementById('product-video-uploader');
        uploader.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onloadend = async () => {
                try {
                    const res = await fetch('/api/admin/products/media', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sku,
                            type: 'video',
                            content: reader.result,
                            requester: currentUser.username
                        })
                    });
                    if (res.ok) {
                        showToast('Video cargado exitosamente.');
                        closeProductModal();
                        fetchCatalog();
                    }
                } catch (err) {
                    console.error(err);
                }
            };
            reader.readAsDataURL(file);
        };
        uploader.click();
    };
}
