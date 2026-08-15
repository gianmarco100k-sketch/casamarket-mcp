const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { SSEServerTransport } = require("@modelcontextprotocol/sdk/server/sse.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const fs = require("fs");
const path = require("path");
const http = require("http");
// Custom helper to read request body without external ES Module / CommonJS dependency issues
function getRawBody(req, options) {
  return new Promise((resolve, reject) => {
    let body = [];
    let size = 0;
    
    // Parse size limit
    let limit = Infinity;
    if (options && options.limit) {
      const limitStr = String(options.limit);
      const match = limitStr.match(/^(\d+)(mb|kb|b)?$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        const unit = (match[2] || 'b').toLowerCase();
        if (unit === 'mb') limit = num * 1024 * 1024;
        else if (unit === 'kb') limit = num * 1024;
        else limit = num;
      }
    }

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Request limit exceeded"));
        return;
      }
      body.push(chunk);
    });

    req.on('end', () => {
      const buffer = Buffer.concat(body);
      const encoding = (options && options.encoding) ? options.encoding : 'utf-8';
      resolve(buffer.toString(encoding));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}
const crypto = require("crypto");
const XLSX = require("xlsx");

// Path to the mock database
const DB_PATH = path.join(__dirname, "productos.json");

// Helper function to read database
function readDatabase() {
  try {
    const data = fs.readFileSync(DB_PATH, "utf8");
    return JSON.parse(data);
  } catch (error) {
    console.error("Error reading database:", error);
    return [];
  }
}

// Function to create a configured MCP Server instance
function createMcpServer() {
  const mcpServer = new Server(
    {
      name: "kasowa-mcp-server",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // List available tools for the AI using ListToolsRequestSchema
  mcpServer.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: "get_product_stock",
          description: "Consulta el stock, nombre y precio de un producto en la base de datos de KASOWA usando su código SKU.",
          inputSchema: {
            type: "object",
            properties: {
              sku: {
                type: "string",
                description: "El SKU del producto (ej: 'CAM-BASICA', 'ZAP-DEPORTIVO', etc.)"
              }
            },
            required: ["sku"]
          }
        }
      ]
    };
  });

  // Handle tool calls from the AI using CallToolRequestSchema
  mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (request.params.name === "get_product_stock") {
      const skuArg = request.params.arguments?.sku;
      if (!skuArg) {
        return {
          content: [{ type: "text", text: "Error: No se proporcionó el parámetro 'sku'." }],
          isError: true
        };
      }

      const products = readDatabase();
      const cleanSku = skuArg.trim().toUpperCase();
      const product = products.find(p => p.sku.toUpperCase() === cleanSku);

      if (!product) {
        return {
          content: [{ type: "text", text: `El producto con el SKU '${skuArg}' no fue encontrado en KASOWA.` }]
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `INFORMACIÓN DE STOCK - KASOWA:\n- Producto: ${product.nombre}\n- SKU: ${product.sku}\n- Stock disponible: ${product.stock} unidades\n- Precio: S/ ${product.precio} Soles`
          }
        ]
      };
    }

    throw new Error("Herramienta no encontrada");
  });

  return mcpServer;
}

let vercelHandler = null;

// Mode Detection
// If process runs with --stdio flag or TRANSPORT=stdio env variable, we use Stdio transport
const isStdioMode = process.argv.includes("--stdio") || process.env.TRANSPORT === "stdio";

if (isStdioMode) {
  // Start the MCP Stdio Transport
  const mcpServer = createMcpServer();
  const transport = new StdioServerTransport();
  mcpServer.connect(transport).catch(err => {
    console.error("Failed to connect MCP server over stdio:", err);
  });
  console.error("MCP server running in Stdio mode.");
} else {
  // Map of active transports by sessionId (supports both SSEServerTransport and StreamableHTTPServerTransport)
  const transports = {};

  // Helper for writable database paths on Serverless (Vercel uses /tmp)
  function getDbPath(filename) {
    if (process.env.VERCEL || process.env.NOW_REGION) {
      const tmpPath = path.join('/tmp', filename);
      if (!fs.existsSync(tmpPath)) {
        const bundlePath = path.join(__dirname, filename);
        if (fs.existsSync(bundlePath)) {
          try {
            fs.copyFileSync(bundlePath, tmpPath);
          } catch (e) {
            console.error(`Error copying ${filename} to /tmp:`, e);
          }
        } else {
          try {
            fs.writeFileSync(tmpPath, '[]', 'utf8');
          } catch (e) {
            console.error(`Error creating empty ${filename} in /tmp:`, e);
          }
        }
      }
      return tmpPath;
    }
    return path.join(__dirname, filename);
  }

  // Paths for new functionality
  const PRODUCTS_DB_PATH = getDbPath("productos_db.json");
  const USERS_PATH = getDbPath("usuarios.json");
  const SALES_PATH = getDbPath("ventas_registradas.json");

  // Serverless Environment Synchronization (merges bundle users and catalog changes, preserves uploads)
  if (process.env.VERCEL || process.env.NOW_REGION) {
    // 1. Merge users from bundle into /tmp/usuarios.json
    const tmpUsersPath = path.join('/tmp', 'usuarios.json');
    const bundleUsersPath = path.join(__dirname, 'usuarios.json');
    if (fs.existsSync(bundleUsersPath)) {
      try {
        let tmpUsers = [];
        if (fs.existsSync(tmpUsersPath)) {
          tmpUsers = JSON.parse(fs.readFileSync(tmpUsersPath, 'utf8'));
        }
        const bundleUsers = JSON.parse(fs.readFileSync(bundleUsersPath, 'utf8'));
        
        let modified = false;
        bundleUsers.forEach(bu => {
          const idx = tmpUsers.findIndex(tu => tu.username.toLowerCase() === bu.username.toLowerCase());
          if (idx === -1) {
            tmpUsers.push(bu);
            modified = true;
          } else {
            // Update to git baseline if different (enables password/role changes via commit)
            if (tmpUsers[idx].password !== bu.password || tmpUsers[idx].rol !== bu.rol || tmpUsers[idx].activo !== bu.activo) {
              tmpUsers[idx] = bu;
              modified = true;
            }
          }
        });
        
        if (modified || !fs.existsSync(tmpUsersPath)) {
          fs.writeFileSync(tmpUsersPath, JSON.stringify(tmpUsers, null, 2), 'utf8');
          console.error("Merged usuarios.json from bundle to /tmp successfully.");
        }
      } catch (e) {
        console.error("Error merging usuarios.json:", e);
      }
    }

    // 2. Sync productos_db.json from bundle to preserve uploaded images and get fresh catalog
    const tmpProductsPath = path.join('/tmp', 'productos_db.json');
    const bundleProductsPath = path.join(__dirname, 'productos_db.json');
    if (fs.existsSync(bundleProductsPath)) {
      try {
        let tmpProducts = [];
        if (fs.existsSync(tmpProductsPath)) {
          tmpProducts = JSON.parse(fs.readFileSync(tmpProductsPath, 'utf8'));
        }
        const bundleProducts = JSON.parse(fs.readFileSync(bundleProductsPath, 'utf8'));
        
        const tmpImages = {};
        tmpProducts.forEach(p => {
          if (p.sku && p.image) {
            tmpImages[p.sku] = p.image;
          }
        });
        
        bundleProducts.forEach(bp => {
          if (tmpImages[bp.sku] && bp.image !== tmpImages[bp.sku]) {
            bp.image = tmpImages[bp.sku];
          }
        });
        
        fs.writeFileSync(tmpProductsPath, JSON.stringify(bundleProducts, null, 2), 'utf8');
        console.error("Synced productos_db.json in /tmp with fresh baseline and preserved uploads.");
      } catch (e) {
        console.error("Error syncing productos_db.json:", e);
      }
    }
  }

  // Load products cache
  let productsCache = [];
  function loadProductsCache() {
    try {
      if (fs.existsSync(PRODUCTS_DB_PATH)) {
        productsCache = JSON.parse(fs.readFileSync(PRODUCTS_DB_PATH, "utf8"));
      }
    } catch (e) {
      console.error("Error reading productos_db.json:", e);
    }
  }
  loadProductsCache();

  function readUsers() {
    try {
      if (fs.existsSync(USERS_PATH)) {
        return JSON.parse(fs.readFileSync(USERS_PATH, "utf8"));
      }
    } catch (e) {
      console.error("Error reading users:", e);
    }
    return [];
  }

  function writeUsers(users) {
    try {
      fs.writeFileSync(USERS_PATH, JSON.stringify(users, null, 2), "utf8");
    } catch (e) {
      console.error("Error writing users:", e);
    }
  }

  // Password hashing helper
  function hashPassword(password, salt = "casamarket_salt_2026") {
    if (!password) return "";
    // PBKDF2 with SHA-256 producing a 128-character hex string
    return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha256').toString('hex');
  }

  // Automatic Migration for Users
  function migrateUsers() {
    let users = readUsers();
    let updated = false;
    
    users.forEach(u => {
      // If the password length is not 128 characters (our SHA-256 PBKDF2 output length), it is in plain text
      if (!u.password || u.password.length !== 128) {
        console.error(`Migrating password for user: ${u.username}`);
        u.password = hashPassword(u.password);
        updated = true;
      }
      if (!u.rol) {
        u.rol = u.username.toLowerCase() === 'admin' ? 'ADMIN' : 'VENDEDOR';
        updated = true;
      }
      if (u.activo === undefined) {
        u.activo = true;
        updated = true;
      }
    });

    // Check if Admin exists
    const hasAdmin = users.some(u => u.username.toLowerCase() === 'admin');
    if (!hasAdmin) {
      console.error("Creating default admin user...");
      users.push({
        username: "admin",
        name: "Administrador",
        pseudonym: "Admin",
        password: hashPassword("admin123"),
        avatar: "⚙️",
        rol: "ADMIN",
        activo: true
      });
      updated = true;
    }

    if (updated) {
      writeUsers(users);
    }
  }
  migrateUsers();

  function readSales() {
    try {
      if (fs.existsSync(SALES_PATH)) {
        return JSON.parse(fs.readFileSync(SALES_PATH, "utf8"));
      }
    } catch (e) {
      console.error("Error reading sales:", e);
    }
    return [];
  }

  function writeSales(sales) {
    try {
      fs.writeFileSync(SALES_PATH, JSON.stringify(sales, null, 2), "utf8");
    } catch (e) {
      console.error("Error writing sales:", e);
    }
  }

  // New paths
  const QUOTES_PATH = getDbPath("cotizaciones.json");
  const WAREHOUSE_PATH = getDbPath("ordenes_almacen.json");
  const AUDIT_PATH = getDbPath("auditoria.json");

  function readQuotes() {
    try {
      if (fs.existsSync(QUOTES_PATH)) return JSON.parse(fs.readFileSync(QUOTES_PATH, "utf8"));
    } catch (e) { console.error("Error reading quotes:", e); }
    return [];
  }
  function writeQuotes(quotes) {
    try { fs.writeFileSync(QUOTES_PATH, JSON.stringify(quotes, null, 2), "utf8"); }
    catch (e) { console.error("Error writing quotes:", e); }
  }

  function readWarehouse() {
    try {
      if (fs.existsSync(WAREHOUSE_PATH)) return JSON.parse(fs.readFileSync(WAREHOUSE_PATH, "utf8"));
    } catch (e) { console.error("Error reading warehouse orders:", e); }
    return [];
  }
  function writeWarehouse(orders) {
    try { fs.writeFileSync(WAREHOUSE_PATH, JSON.stringify(orders, null, 2), "utf8"); }
    catch (e) { console.error("Error writing warehouse orders:", e); }
  }

  function readAudit() {
    try {
      if (fs.existsSync(AUDIT_PATH)) return JSON.parse(fs.readFileSync(AUDIT_PATH, "utf8"));
    } catch (e) { console.error("Error reading audit logs:", e); }
    return [];
  }
  function writeAudit(logs) {
    try { fs.writeFileSync(AUDIT_PATH, JSON.stringify(logs, null, 2), "utf8"); }
    catch (e) { console.error("Error writing audit logs:", e); }
  }

  function logAction(usuario, accion, entidad, entidad_id, estado_anterior, estado_nuevo, motivo = "") {
    const logs = readAudit();
    logs.push({
      id: crypto.randomUUID(),
      usuario: usuario,
      accion: accion,
      fecha: new Date().toISOString(),
      entidad: entidad,
      entidad_id: entidad_id,
      estado_anterior: estado_anterior,
      estado_nuevo: estado_nuevo,
      motivo: motivo
    });
    writeAudit(logs);
  }

  // Automatic Migration for Sales
  function migrateSales() {
    let sales = readSales();
    let updated = false;

    sales.forEach((s, idx) => {
      // 1. Assign sequential visible VTA ID if missing
      if (!s.visible_id) {
        s.visible_id = "VTA-" + String(idx + 1).padStart(6, '0');
        updated = true;
      }
      // 2. Set default active status
      if (!s.estado) {
        s.estado = "VALIDADA"; // Historical sales are valid by default
        updated = true;
      }
      // 3. Convert single-item structure to multi-item structure
      if (s.sku && !s.items) {
        s.items = [{
          sku: s.sku,
          description: s.description || s.sku,
          quantity: s.quantity || 1,
          modality: s.modality || "minorista",
          price_selected: s.price_selected || s.total_amount || 0,
          total_amount: s.total_amount || 0,
          commission: s.commission || 0
        }];
        updated = true;
      }
      // 4. Default client info if missing
      if (!s.customer) {
        s.customer = {
          name: "Cliente Histórico",
          doc: "",
          phone: "999999999",
          department: s.destination === "Provincia" ? "Provincia" : "Lima",
          province: s.destination === "Provincia" ? "Provincia" : "Lima",
          district: s.destination === "Provincia" ? "Provincia" : "Lima",
          address: "Dirección Histórica",
          agency: "Agencia Histórica",
          type: "Minorista",
          observations: ""
        };
        updated = true;
      }
      // 5. Default payment details if missing
      if (!s.payment) {
        s.payment = {
          method: "Otro",
          amount: s.total_amount,
          operation: "",
          bank: "",
          comprobante_base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          obs: "Migrado de versión anterior"
        };
        updated = true;
      }
    });

    if (updated) {
      writeSales(sales);
      console.error(`Migrated ${sales.length} sales to new multiproduct structure.`);
    }
  }
  migrateSales();

  // HTTP Server for the GUI (Dashboard) and remote MCP connections
  const PORT = process.env.PORT || 3000;

  async function requestHandler(req, res) {
    // Add CORS headers to all responses
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");

    // Handle CORS preflight requests
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // HELPER: Serve static file
    function serveStaticFile(filePath, contentType) {
      fs.readFile(filePath, "utf8", (err, content) => {
        if (err) {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("Not Found");
          return;
        }
        res.writeHead(200, { "Content-Type": contentType });
        res.end(content);
      });
    }

    // HELPER: Send JSON response
    function sendJson(status, data) {
      res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(data));
    }

    // HELPER: Parse JSON body
    async function parseJsonBody() {
      try {
        const bodyStr = await getRawBody(req, { limit: '10mb', encoding: 'utf-8' });
        return JSON.parse(bodyStr);
      } catch (error) {
        console.error("JSON parse error in parseJsonBody:", error);
        return null;
      }
    }

    // 1. User Login (Now requires matching rol and checks active status)
    if (pathname === "/api/auth/login" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.password || !body.rol) {
        sendJson(400, { error: "Faltan datos de usuario, contraseña o rol" });
        return;
      }
      const users = readUsers();
      const user = users.find(u => 
        u.username.toLowerCase() === body.username.toLowerCase() && 
        u.password === hashPassword(body.password) &&
        u.rol === body.rol
      );
      if (!user) {
        sendJson(401, { error: "Usuario, contraseña o rol incorrectos" });
        return;
      }
      if (user.activo === false) {
        sendJson(403, { error: "Tu cuenta de usuario ha sido desactivada por el administrador" });
        return;
      }
      sendJson(200, { 
        username: user.username, 
        name: user.name, 
        pseudonym: user.pseudonym || user.name, 
        avatar: user.avatar,
        rol: user.rol
      });
      return;
    }

    // 2. User Create / Register (Now restricted to ADMIN requester)
    if (pathname === "/api/auth/register" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.password || !body.name || !body.rol || !body.requester) {
        sendJson(400, { error: "Faltan campos requeridos (usuario, contraseña, nombre, rol, requester)" });
        return;
      }
      const users = readUsers();
      
      // Verify requester has ADMIN role
      const requesterUser = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!requesterUser || requesterUser.rol !== 'ADMIN') {
        sendJson(403, { error: "Permiso denegado. Solo administradores pueden crear usuarios." });
        return;
      }

      const exists = users.some(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (exists) {
        sendJson(400, { error: "El usuario ya existe" });
        return;
      }
      
      const newUser = {
        username: body.username.toLowerCase().trim(),
        name: body.name.trim(),
        pseudonym: body.pseudonym ? body.pseudonym.trim() : body.name.trim(),
        password: hashPassword(body.password),
        avatar: body.avatar || "👤",
        rol: body.rol,
        activo: true
      };
      
      users.push(newUser);
      writeUsers(users);
      sendJson(200, { 
        username: newUser.username, 
        name: newUser.name, 
        pseudonym: newUser.pseudonym, 
        avatar: newUser.avatar,
        rol: newUser.rol
      });
      return;
    }

    // 3. User Update Profile (Name, Pseudonym, Avatar, Password)
    if (pathname === "/api/auth/update-profile" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.name || !body.pseudonym) {
        sendJson(400, { error: "Faltan campos requeridos (nombre, pseudónimo)" });
        return;
      }
      const users = readUsers();
      const userIdx = users.findIndex(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (userIdx === -1) {
        sendJson(404, { error: "Usuario no encontrado" });
        return;
      }
      
      users[userIdx].name = body.name.trim();
      users[userIdx].pseudonym = body.pseudonym.trim();
      
      if (body.avatar) {
        users[userIdx].avatar = body.avatar;
      }
      if (body.password) {
        users[userIdx].password = hashPassword(body.password);
      }
      
      writeUsers(users);
      sendJson(200, { 
        success: true, 
        user: { 
          username: users[userIdx].username, 
          name: users[userIdx].name, 
          pseudonym: users[userIdx].pseudonym, 
          avatar: users[userIdx].avatar,
          rol: users[userIdx].rol
        } 
      });
      return;
    }

    // Admin API: List all users
    if (pathname === "/api/admin/users" && req.method === "GET") {
      const requester = parsedUrl.searchParams.get("requester");
      if (!requester) {
        sendJson(400, { error: "Falta parámetro 'requester'" });
        return;
      }
      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Permiso denegado. Solo administradores pueden ver usuarios." });
        return;
      }
      
      // Map users to exclude passwords
      const safeUsers = users.map(u => ({
        username: u.username,
        name: u.name,
        pseudonym: u.pseudonym,
        avatar: u.avatar,
        rol: u.rol,
        activo: u.activo
      }));
      sendJson(200, { success: true, users: safeUsers });
      return;
    }

    // Admin API: Toggle User Active Status
    if (pathname === "/api/admin/toggle-user-active" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || body.activo === undefined || !body.requester) {
        sendJson(400, { error: "Faltan parámetros (username, activo, requester)" });
        return;
      }
      const users = readUsers();
      
      // Verify requester has ADMIN role
      const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Permiso denegado." });
        return;
      }

      const userIdx = users.findIndex(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (userIdx === -1) {
        sendJson(404, { error: "Usuario no encontrado" });
        return;
      }
      
      // Cannot deactivate admin themselves
      if (users[userIdx].username === 'admin' && !body.activo) {
        sendJson(400, { error: "No se puede desactivar el administrador principal" });
        return;
      }

      users[userIdx].activo = !!body.activo;
      writeUsers(users);
      sendJson(200, { success: true, username: body.username, activo: users[userIdx].activo });
      return;
    }

    // Admin API: Change User Role
    if (pathname === "/api/admin/change-user-role" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.rol || !body.requester) {
        sendJson(400, { error: "Faltan parámetros (username, rol, requester)" });
        return;
      }
      const users = readUsers();
      
      // Verify requester has ADMIN role
      const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Permiso denegado." });
        return;
      }

      const userIdx = users.findIndex(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (userIdx === -1) {
        sendJson(404, { error: "Usuario no encontrado" });
        return;
      }

      // Cannot change admin role
      if (users[userIdx].username === 'admin') {
        sendJson(400, { error: "No se puede cambiar el rol del administrador principal" });
        return;
      }

      const validRoles = ["ADMIN", "VENDEDOR", "ALMACEN"];
      if (!validRoles.includes(body.rol)) {
        sendJson(400, { error: "Rol inválido" });
        return;
      }

      users[userIdx].rol = body.rol;
      writeUsers(users);
      sendJson(200, { success: true, username: body.username, rol: users[userIdx].rol });
      return;
    }

    // 3b. User Update Avatar (or emoji/base64 - Legacy)
    if (pathname === "/api/auth/update-avatar" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.avatar) {
        sendJson(400, { error: "Faltan campos obligatorios" });
        return;
      }
      const users = readUsers();
      const userIdx = users.findIndex(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (userIdx === -1) {
        sendJson(404, { error: "Usuario no encontrado" });
        return;
      }
      users[userIdx].avatar = body.avatar;
      writeUsers(users);
      sendJson(200, { success: true, avatar: body.avatar });
      return;
    }

    // 4. Autocomplete SKU Search
    if (pathname === "/api/products/search" && req.method === "GET") {
      const query = parsedUrl.searchParams.get("q") || "";
      if (!query || query.length < 2) {
        sendJson(200, []);
        return;
      }
      if (productsCache.length === 0) {
        loadProductsCache();
      }
      const cleanQ = query.toLowerCase().trim();
      const matches = productsCache.filter(p => 
        p.sku.toLowerCase().includes(cleanQ) || 
        p.nombre.toLowerCase().includes(cleanQ)
      );
      // Return top 15 matches
      sendJson(200, matches.slice(0, 15));
      return;
    }

    // 4b. Get paginated products (For Products Catalog View)
    if (pathname === "/api/products/list" && req.method === "GET") {
      if (productsCache.length === 0) {
        loadProductsCache();
      }
      
      const page = parseInt(parsedUrl.searchParams.get("page") || "1", 10);
      const limit = parseInt(parsedUrl.searchParams.get("limit") || "24", 10);
      const search = (parsedUrl.searchParams.get("search") || "").toLowerCase().trim();
      const category = (parsedUrl.searchParams.get("category") || "").trim();

      let filtered = productsCache;
      if (search) {
        filtered = filtered.filter(p => 
          p.sku.toLowerCase().includes(search) || 
          p.nombre.toLowerCase().includes(search)
        );
      }
      if (category) {
        filtered = filtered.filter(p => p.category === category);
      }

      const totalCount = filtered.length;
      const startIndex = (page - 1) * limit;
      const endIndex = page * limit;
      const paginated = filtered.slice(startIndex, endIndex);

      // Get list of unique categories
      const categories = [...new Set(productsCache.map(p => p.category))];

        sendJson(200, {
        products: paginated,
        categories: categories,
        totalCount: totalCount,
        page: page,
        totalPages: Math.ceil(totalCount / limit)
      });
      return;
    }

    // 4d. Get unique product categories
    if (pathname === "/api/products/categories" && req.method === "GET") {
      if (productsCache.length === 0) {
        loadProductsCache();
      }
      const categories = [...new Set(productsCache.map(p => p.category || 'Otros'))];
      sendJson(200, categories);
      return;
    }

    // 4c. Update Product Image (Manual photo upload)
    if (pathname === "/api/products/update-image" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.sku || !body.image) {
        sendJson(400, { error: "Faltan parámetros (sku, imagen)" });
        return;
      }

      if (productsCache.length === 0) {
        loadProductsCache();
      }

      const pIdx = productsCache.findIndex(p => p.sku === body.sku);
      if (pIdx === -1) {
        sendJson(404, { error: "Producto no encontrado en la caché de catálogo" });
        return;
      }

      // Update image
      productsCache[pIdx].image = body.image;
      
      try {
        fs.writeFileSync(PRODUCTS_DB_PATH, JSON.stringify(productsCache, null, 2), "utf8");
        sendJson(200, { success: true, sku: body.sku });
      } catch (err) {
        console.error("Error writing product image updates:", err);
        sendJson(500, { error: "Error al escribir actualizaciones de productos en base de datos" });
      }
      return;
    }

    // ==================== NEW PLATFORM COMMERCIAL APIs ====================

    // A1. Create Quote
    if (pathname === "/api/quotes/create" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.seller || !body.items || !Array.isArray(body.items) || body.items.length === 0 || !body.customer) {
        sendJson(400, { error: "Faltan campos obligatorios (seller, items, customer)" });
        return;
      }

      let total_amount = 0;
      let total_commission = 0;

      const computedItems = body.items.map(item => {
        const qty = parseInt(item.quantity, 10) || 1;
        const price = parseFloat(item.price_selected) || 0;
        const subtotal = qty * price;
        
        let commission = 0;
        if (['caja', 'mayor', 'mayor_unidad'].includes(item.modality)) {
          commission = subtotal * 0.01;
        } else {
          commission = qty * 2.00;
        }

        total_amount += subtotal;
        total_commission += commission;

        return {
          sku: item.sku,
          description: item.name || item.description,
          quantity: qty,
          modality: item.modality,
          price_selected: price,
          total_amount: parseFloat(subtotal.toFixed(2)),
          commission: parseFloat(commission.toFixed(2)),
          image: item.image || null
        };
      });

      const quotes = readQuotes();
      const visible_id = "COT-" + String(quotes.length + 1).padStart(6, '0');
      const newQuote = {
        id: crypto.randomUUID(),
        visible_id: visible_id,
        seller: body.seller.toLowerCase().trim(),
        date: new Date().toISOString(),
        items: computedItems,
        customer: body.customer,
        total_amount: parseFloat(total_amount.toFixed(2)),
        total_commission: parseFloat(total_commission.toFixed(2)),
        estado: "COTIZACIÓN GENERADA"
      };

      quotes.push(newQuote);
      writeQuotes(quotes);

      logAction(body.seller, "Creó cotización", "Quote", visible_id, "", "COTIZACIÓN GENERADA");
      sendJson(200, { success: true, quote: newQuote });
      return;
    }

    // A2. List Quotes
    if (pathname === "/api/quotes/list" && req.method === "GET") {
      const requester = parsedUrl.searchParams.get("requester");
      if (!requester) {
        sendJson(400, { error: "Falta parámetro 'requester'" });
        return;
      }
      
      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === requester.toLowerCase());
      if (!reqUserObj) {
        sendJson(403, { error: "Acceso denegado" });
        return;
      }

      const quotes = readQuotes();
      quotes.sort((a, b) => new Date(b.date) - new Date(a.date));

      if (reqUserObj.rol === 'ADMIN') {
        sendJson(200, { success: true, quotes });
      } else {
        // Sellers only see their own quotes
        const myQuotes = quotes.filter(q => q.seller.toLowerCase() === requester.toLowerCase());
        sendJson(200, { success: true, quotes: myQuotes });
      }
      return;
    }

    // A3. Get Quote Details
    if (pathname === "/api/quotes/detail" && req.method === "GET") {
      const id = parsedUrl.searchParams.get("id");
      if (!id) {
        sendJson(400, { error: "Falta ID de cotización" });
        return;
      }
      const quotes = readQuotes();
      const quote = quotes.find(q => q.visible_id === id || q.id === id);
      if (!quote) {
        sendJson(404, { error: "Cotización no encontrada" });
        return;
      }
      sendJson(200, { success: true, quote });
      return;
    }

    // A7. Cancel Quote
    if (pathname === "/api/quotes/cancel" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.quote_id || !body.requester) {
        sendJson(400, { error: "Faltan parámetros obligatorios (quote_id, requester)" });
        return;
      }

      const quotes = readQuotes();
      const quoteIdx = quotes.findIndex(q => q.id === body.quote_id || q.visible_id === body.quote_id);
      if (quoteIdx === -1) {
        sendJson(404, { error: "Cotización no encontrada" });
        return;
      }

      const quote = quotes[quoteIdx];
      // Only allow cancelling if it is in "COTIZACIÓN GENERADA" state
      if (quote.estado !== "COTIZACIÓN GENERADA") {
        sendJson(400, { error: "Solo se pueden cancelar cotizaciones generadas pendientes." });
        return;
      }

      // Check permissions: only the seller who created the quote or an admin can cancel it
      if (quote.seller.toLowerCase() !== body.requester.toLowerCase()) {
        const users = readUsers();
        const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
        if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
          sendJson(403, { error: "No tienes permiso para cancelar esta cotización." });
          return;
        }
      }

      quotes[quoteIdx].estado = "CANCELADA";
      writeQuotes(quotes);

      logAction(body.requester, "Canceló cotización", "Quote", quote.visible_id, "COTIZACIÓN GENERADA", "CANCELADA");
      sendJson(200, { success: true, quote: quotes[quoteIdx] });
      return;
    }

    // A4. Register Payment & Convert to Sale
    if (pathname === "/api/sales/register-payment" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.quote_id || !body.seller || !body.payment || !body.payment.method || !body.payment.amount) {
        sendJson(400, { error: "Faltan campos obligatorios para registrar el pago" });
        return;
      }

      const quotes = readQuotes();
      const quoteIdx = quotes.findIndex(q => q.id === body.quote_id || q.visible_id === body.quote_id);
      if (quoteIdx === -1) {
        sendJson(404, { error: "Cotización no encontrada" });
        return;
      }
      const quote = quotes[quoteIdx];

      // Check if this quote is already converted (Idempotency)
      if (quote.estado === "CONVERTIDA EN VENTA" || quote.estado === "VENTA CONFIRMADA" || quote.estado === "PAGO REPORTADO") {
        const salesDb = readSales();
        const existingSale = salesDb.find(s => s.quote_id === quote.visible_id);
        if (existingSale) {
          sendJson(200, { success: true, sale: existingSale, message: "Esta cotización ya fue convertida en venta anteriormente." });
          return;
        }
      }

      // Exemption check: require receipt except if payment method is Efectivo and has admin bypass
      const isCash = body.payment.method === 'Efectivo';
      const needsReceipt = !isCash || !body.payment.cash_authorized;
      if (needsReceipt && !body.payment.comprobante_base64) {
        sendJson(400, { error: "El comprobante de pago es obligatorio para confirmar la venta." });
        return;
      }

      let hash = "";
      let duplicateWarning = "";

      if (body.payment.comprobante_base64) {
        // Calculate hash of file to check duplicates
        hash = crypto.createHash('sha256').update(body.payment.comprobante_base64).digest('hex');
        
        const salesDb = readSales();
        const duplicate = salesDb.find(s => s.payment && s.payment.comprobante_hash === hash);
        if (duplicate) {
          duplicateWarning = `Este comprobante ya fue utilizado anteriormente en ${duplicate.visible_id}.`;
        }
      }

      // Convert to Sale (ID aligned with quote number)
      const quoteNum = quote.visible_id.includes('-') ? quote.visible_id.split('-')[1] : String(quotes.length).padStart(6, '0');
      const visible_vta_id = "VTA-" + quoteNum;
      
      const newSale = {
        id: crypto.randomUUID(),
        visible_id: visible_vta_id,
        quote_id: quote.visible_id,
        seller: quote.seller,
        date: new Date().toISOString(),
        customer: quote.customer,
        items: quote.items,
        total_amount: quote.total_amount,
        commission: quote.total_commission,
        destination: (quote.customer.department.toLowerCase() !== 'lima' && quote.customer.department.toLowerCase() !== 'callao') ? 'Provincia' : 'Lima',
        payment: {
          method: body.payment.method,
          amount: parseFloat(body.payment.amount),
          operation: body.payment.operation || "",
          bank: body.payment.bank || "",
          comprobante_base64: body.payment.comprobante_base64 || "",
          comprobante_hash: hash,
          duplicate_warning: duplicateWarning,
          obs: body.payment.obs || ""
        },
        estado: "CONFIRMADA" // Automatically confirmed, available for post-audit
      };

      const sales = readSales();
      sales.push(newSale);
      writeSales(sales);

      // Create Warehouse Order (ID aligned with quote number)
      const warehouseOrders = readWarehouse();
      const visible_ord_id = "ORD-" + quoteNum;
      const totalUnits = quote.items.reduce((sum, item) => sum + item.quantity, 0);

      const newOrder = {
        id: crypto.randomUUID(),
        visible_id: visible_ord_id,
        sale_id: visible_vta_id,
        seller: quote.seller,
        date: new Date().toISOString(),
        customer: quote.customer,
        items: quote.items,
        total_units: totalUnits,
        estado: "PENDIENTE"
      };

      warehouseOrders.push(newOrder);
      writeWarehouse(warehouseOrders);

      // Update Quote Status to CONVERTIDA EN VENTA with sale_id relation
      quotes[quoteIdx].estado = "CONVERTIDA EN VENTA";
      quotes[quoteIdx].sale_id = visible_vta_id;
      writeQuotes(quotes);

      // Logs
      logAction(body.seller, "Reportó pago de cotización", "Quote", quote.visible_id, "COTIZACIÓN GENERADA", "CONVERTIDA EN VENTA");
      logAction("System", "Creó venta de cotización", "Sale", visible_vta_id, "", "CONFIRMADA");
      logAction("System", "Generó orden de almacén", "WarehouseOrder", visible_ord_id, "", "PENDIENTE");

      sendJson(200, { success: true, sale: newSale, order: newOrder });
      return;
    }

    // A5. List Sales (Supports filters and requester)
    if (pathname === "/api/sales/list" && req.method === "GET") {
      const requester = parsedUrl.searchParams.get("requester");
      if (!requester) {
        sendJson(400, { error: "Falta parámetro 'requester'" });
        return;
      }
      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === requester.toLowerCase());
      if (!reqUserObj) {
        sendJson(403, { error: "Acceso denegado" });
        return;
      }

      const sales = readSales();
      sales.sort((a, b) => new Date(b.date) - new Date(a.date));

      if (reqUserObj.rol === 'ADMIN') {
        sendJson(200, { success: true, sales });
      } else {
        // Sellers only see their own sales
        const mySales = sales.filter(s => s.seller.toLowerCase() === requester.toLowerCase());
        sendJson(200, { success: true, sales: mySales });
      }
      return;
    }

    // A6. Audit Sale (Admin Action: VALIDAR, OBSERVAR, ANULAR)
    if (pathname === "/api/sales/audit" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.sale_id || !body.action || !body.requester) {
        sendJson(400, { error: "Faltan parámetros obligatorios (sale_id, action, requester)" });
        return;
      }

      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Acceso denegado. Solo administradores pueden auditar ventas." });
        return;
      }

      const sales = readSales();
      const saleIdx = sales.findIndex(s => s.id === body.sale_id || s.visible_id === body.sale_id);
      if (saleIdx === -1) {
        sendJson(404, { error: "Venta no encontrada" });
        return;
      }
      
      const sale = sales[saleIdx];
      const previousState = sale.estado;
      const motive = body.motive || "";

      if (body.action === 'VALIDAR') {
        sales[saleIdx].estado = "VALIDADA";
        writeSales(sales);

        logAction(body.requester, "Validó venta", "Sale", sale.visible_id, previousState, "VALIDADA");
        sendJson(200, { success: true, sale: sales[saleIdx] });
      } 
      else if (body.action === 'OBSERVAR') {
        if (!motive) {
          sendJson(400, { error: "Se requiere un motivo para observar la venta." });
          return;
        }
        sales[saleIdx].estado = "OBSERVADA";
        sales[saleIdx].observada_por = body.requester;
        sales[saleIdx].observacion_motivo = motive;
        sales[saleIdx].observada_fecha = new Date().toISOString();
        writeSales(sales);

        // Alert warehouse by setting incidence
        const warehouse = readWarehouse();
        const whIdx = warehouse.findIndex(w => w.sale_id === sale.visible_id);
        if (whIdx !== -1 && warehouse[whIdx].estado !== 'DESPACHADO') {
          warehouse[whIdx].estado = "INCIDENCIA";
          warehouse[whIdx].incidencia_motivo = `Pedido detenido por auditoría: ${motive}`;
          writeWarehouse(warehouse);
          logAction("System", "Alerta: orden de almacén detenida por observación de venta", "WarehouseOrder", warehouse[whIdx].visible_id, "", "INCIDENCIA");
        }

        logAction(body.requester, "Observó venta", "Sale", sale.visible_id, previousState, "OBSERVADA", motive);
        sendJson(200, { success: true, sale: sales[saleIdx] });
      } 
      else if (body.action === 'ANULAR') {
        if (!motive) {
          sendJson(400, { error: "Se requiere un motivo para anular la venta." });
          return;
        }
        sales[saleIdx].estado = "ANULADA";
        sales[saleIdx].anulada_por = body.requester;
        sales[saleIdx].anulacion_motivo = motive;
        sales[saleIdx].anulada_fecha = new Date().toISOString();
        writeSales(sales);

        // Cancel / Bloquear Almacén
        const warehouse = readWarehouse();
        const whIdx = warehouse.findIndex(w => w.sale_id === sale.visible_id);
        if (whIdx !== -1) {
          const whState = warehouse[whIdx].estado;
          if (whState === 'PENDIENTE') {
            warehouse[whIdx].estado = "CANCELADO";
            logAction("System", "Orden de almacén cancelada por anulación de venta", "WarehouseOrder", warehouse[whIdx].visible_id, whState, "CANCELADO");
          } else if (['PREPARANDO', 'LISTO'].includes(whState)) {
            warehouse[whIdx].estado = "INCIDENCIA";
            warehouse[whIdx].incidencia_motivo = `DETENER PEDIDO - VENTA ANULADA: ${motive}`;
            logAction("System", "Preparación de almacén detenida por anulación de venta", "WarehouseOrder", warehouse[whIdx].visible_id, whState, "INCIDENCIA");
          }
          writeWarehouse(warehouse);
        }

        logAction(body.requester, "Anuló venta", "Sale", sale.visible_id, previousState, "ANULADA", motive);
        sendJson(200, { success: true, sale: sales[saleIdx] });
      } 
      else {
        sendJson(400, { error: "Acción de auditoría inválida" });
      }
      return;
    }

    // A7. List Warehouse Orders (For Almacén Dashboard)
    if (pathname === "/api/warehouse/orders" && req.method === "GET") {
      const requester = parsedUrl.searchParams.get("requester");
      if (!requester) {
        sendJson(400, { error: "Falta parámetro 'requester'" });
        return;
      }
      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === requester.toLowerCase());
      if (!reqUserObj || !['ADMIN', 'ALMACEN'].includes(reqUserObj.rol)) {
        sendJson(403, { error: "Acceso denegado. Permisos insuficientes." });
        return;
      }

      const orders = readWarehouse();
      orders.sort((a, b) => new Date(b.date) - new Date(a.date));
      sendJson(200, { success: true, orders });
      return;
    }

    // A8. Update Warehouse Order Status
    if (pathname === "/api/warehouse/update-status" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.order_id || !body.status || !body.operator) {
        sendJson(400, { error: "Faltan parámetros (order_id, status, operator)" });
        return;
      }

      const users = readUsers();
      const operatorUser = users.find(u => u.username.toLowerCase() === body.operator.toLowerCase());
      if (!operatorUser || !['ADMIN', 'ALMACEN'].includes(operatorUser.rol)) {
        sendJson(403, { error: "Acceso denegado. Permisos de operador insuficientes." });
        return;
      }

      const orders = readWarehouse();
      const ordIdx = orders.findIndex(o => o.id === body.order_id || o.visible_id === body.order_id);
      if (ordIdx === -1) {
        sendJson(404, { error: "Orden de almacén no encontrada" });
        return;
      }

      const order = orders[ordIdx];
      const previousState = order.estado;

      if (body.status === 'INCIDENCIA') {
        if (!body.incidencia_tipo || !body.incidencia_obs) {
          sendJson(400, { error: "Se requiere tipo y observaciones para reportar la incidencia." });
          return;
        }
        orders[ordIdx].estado = "INCIDENCIA";
        orders[ordIdx].incidencia_tipo = body.incidencia_tipo;
        orders[ordIdx].incidencia_motivo = body.incidencia_obs;
        orders[ordIdx].incidencia_operador = body.operator;
        orders[ordIdx].incidencia_fecha = new Date().toISOString();
        writeWarehouse(orders);

        logAction(body.operator, "Reportó incidencia de almacén", "WarehouseOrder", order.visible_id, previousState, "INCIDENCIA", `${body.incidencia_tipo}: ${body.incidencia_obs}`);
        sendJson(200, { success: true, order: orders[ordIdx] });
      } 
      else {
        const validStates = ["PENDIENTE", "PREPARANDO", "LISTO", "DESPACHADO"];
        if (!validStates.includes(body.status)) {
          sendJson(400, { error: "Estado de almacén inválido" });
          return;
        }

        orders[ordIdx].estado = body.status;
        orders[ordIdx].operador = body.operator;
        orders[ordIdx].operado_fecha = new Date().toISOString();
        writeWarehouse(orders);

        logAction(body.operator, `Marcó orden como ${body.status}`, "WarehouseOrder", order.visible_id, previousState, body.status);
        sendJson(200, { success: true, order: orders[ordIdx] });
      }
      return;
    }

    // A9. Get Audit Logs
    if (pathname === "/api/admin/audit-logs" && req.method === "GET") {
      const requester = parsedUrl.searchParams.get("requester");
      if (!requester) {
        sendJson(400, { error: "Falta parámetro 'requester'" });
        return;
      }
      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Acceso denegado." });
        return;
      }

      const logs = readAudit();
      logs.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
      sendJson(200, { success: true, logs });
      return;
    }

    // A10. Catalog: Set Product Units Per Box (Packing)
    if (pathname === "/api/admin/products/update-packing" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.sku || body.packing === undefined || !body.requester) {
        sendJson(400, { error: "Faltan parámetros (sku, packing, requester)" });
        return;
      }

      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Acceso denegado." });
        return;
      }

      if (productsCache.length === 0) {
        loadProductsCache();
      }

      const pIdx = productsCache.findIndex(p => p.sku === body.sku);
      if (pIdx === -1) {
        sendJson(404, { error: "Producto no encontrado" });
        return;
      }

      productsCache[pIdx].packing = parseInt(body.packing, 10) || 1;
      
      try {
        fs.writeFileSync(PRODUCTS_DB_PATH, JSON.stringify(productsCache, null, 2), "utf8");
        logAction(body.requester, `Modificó packing de producto a ${body.packing}`, "Product", body.sku, "", "");
        sendJson(200, { success: true, sku: body.sku, packing: productsCache[pIdx].packing });
      } catch (err) {
        sendJson(500, { error: "Error al guardar packing" });
      }
      return;
    }

    // A11. Catalog: Upload Additional Product Media (Gallery Pictures & Videos)
    if (pathname === "/api/admin/products/media" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.sku || !body.type || !body.content || !body.requester) {
        sendJson(400, { error: "Faltan parámetros (sku, type [image|video], content, requester)" });
        return;
      }

      const users = readUsers();
      const reqUserObj = users.find(u => u.username.toLowerCase() === body.requester.toLowerCase());
      if (!reqUserObj || reqUserObj.rol !== 'ADMIN') {
        sendJson(403, { error: "Acceso denegado." });
        return;
      }

      if (productsCache.length === 0) {
        loadProductsCache();
      }

      const pIdx = productsCache.findIndex(p => p.sku === body.sku);
      if (pIdx === -1) {
        sendJson(404, { error: "Producto no encontrado" });
        return;
      }

      const prod = productsCache[pIdx];

      if (body.type === 'image') {
        if (!prod.imagenes_adicionales) prod.imagenes_adicionales = [];
        prod.imagenes_adicionales.push(body.content);
      } else if (body.type === 'video') {
        if (!prod.videos) prod.videos = [];
        prod.videos.push(body.content);
      } else {
        sendJson(400, { error: "Tipo de multimedia inválido" });
        return;
      }

      try {
        fs.writeFileSync(PRODUCTS_DB_PATH, JSON.stringify(productsCache, null, 2), "utf8");
        logAction(body.requester, `Agregó multimedia (${body.type}) a producto`, "Product", body.sku, "", "");
        sendJson(200, { success: true, product: prod });
      } catch (err) {
        sendJson(500, { error: "Error al guardar multimedia" });
      }
      return;
    }

    // 5. Legacy Register Sale (Adapted for Multiproduct schemas compatibility)
    if (pathname === "/api/sales/register" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.seller || !body.sku || !body.quantity || !body.modality || !body.price_selected || !body.destination) {
        sendJson(400, { error: "Faltan campos requeridos para registrar la venta" });
        return;
      }
      
      if (productsCache.length === 0) {
        loadProductsCache();
      }
      const product = productsCache.find(p => p.sku === body.sku);
      if (!product) {
        sendJson(404, { error: "Producto no encontrado en el catálogo" });
        return;
      }

      const qty = parseInt(body.quantity, 10);
      const priceSelected = parseFloat(body.price_selected);
      if (isNaN(qty) || qty <= 0 || isNaN(priceSelected) || priceSelected <= 0) {
        sendJson(400, { error: "Cantidad o precio inválidos" });
        return;
      }

      // Calculate commission based on modality rules
      // Wholesale: 1% of total sales amount (caja, mayor, mayor_unidad)
      // Retail: S/ 2.00 flat per unit sold (minorista, web)
      let commission = 0;
      const totalAmount = qty * priceSelected;

      if (['caja', 'mayor', 'mayor_unidad'].includes(body.modality)) {
        commission = totalAmount * 0.01;
      } else if (['minorista', 'web'].includes(body.modality)) {
        commission = qty * 2.00;
      } else {
        sendJson(400, { error: "Modalidad de compra inválida" });
        return;
      }

      const sale = {
        id: crypto.randomUUID(),
        seller: body.seller.toLowerCase().trim(),
        date: new Date().toISOString(),
        sku: product.sku,
        description: product.nombre,
        quantity: qty,
        modality: body.modality,
        price_selected: priceSelected,
        total_amount: parseFloat(totalAmount.toFixed(2)),
        commission: parseFloat(commission.toFixed(2)),
        destination: body.destination // 'Lima' or 'Provincia'
      };

      const sales = readSales();
      sales.push(sale);
      writeSales(sales);

      sendJson(200, sale);
      return;
    }

    // 6. My Wallet Detail & Balance (Excludes ANULADA from balance, shows Reversion ledger lines)
    if (pathname === "/api/sales/my-wallet" && req.method === "GET") {
      const username = parsedUrl.searchParams.get("username");
      if (!username) {
        sendJson(400, { error: "Se requiere especificar el usuario" });
        return;
      }
      const sales = readSales();
      const mySales = sales.filter(s => s.seller.toLowerCase() === username.toLowerCase());
      mySales.sort((a, b) => new Date(b.date) - new Date(a.date));

      // Calculate net active balance excluding annulled sales
      const balance = mySales.reduce((sum, s) => s.estado === 'ANULADA' ? sum : sum + s.commission, 0);

      // Map sales to dynamic ledger movements
      const movements = [];
      mySales.forEach(s => {
        // Original commission line
        movements.push({
          date: s.date,
          concept: `Comisión de Venta ${s.visible_id}`,
          sale_id: s.visible_id,
          total_amount: s.total_amount,
          commission: s.commission,
          estado: s.estado
        });

        // Reversion line if annulled
        if (s.estado === 'ANULADA') {
          movements.push({
            date: s.anulada_fecha || s.date,
            concept: `Reversión ${s.visible_id} / Venta anulada`,
            sale_id: s.visible_id,
            total_amount: -s.total_amount,
            commission: -s.commission,
            estado: 'ANULADA'
          });
        }
      });

      sendJson(200, {
        balance: parseFloat(balance.toFixed(2)),
        sales: movements
      });
      return;
    }

    // 6b. Export Sales History to Excel File
    if (pathname === "/api/sales/export-excel" && req.method === "GET") {
      const username = parsedUrl.searchParams.get("username");
      if (!username) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Missing 'username' query parameter");
        return;
      }

      const sales = readSales();
      const mySales = sales.filter(s => s.seller.toLowerCase() === username.toLowerCase());
      mySales.sort((a, b) => new Date(b.date) - new Date(a.date));

      // Create ledger rows for Excel including reversions
      const sheetRows = [];
      mySales.forEach(s => {
        let modalityLabel = 'Mayor';
        if (s.modality === 'caja') modalityLabel = 'Precio x Caja';
        else if (s.modality === 'mayor_unidad') modalityLabel = 'Mayor Unidad';
        else if (s.modality === 'minorista') modalityLabel = 'Minorista';
        else if (s.modality === 'web') modalityLabel = 'Ventas Web';

        // Helper to format item details
        const itemsDetail = s.items ? s.items.map(i => `${i.sku} (${i.quantity})`).join(', ') : s.sku;

        sheetRows.push({
          'Fecha': new Date(s.date).toLocaleDateString('es-PE'),
          'Venta ID': s.visible_id,
          'Código/SKU Detalle': itemsDetail,
          'Cliente': s.customer ? s.customer.name : 'Cliente Histórico',
          'Modalidad': modalityLabel,
          'Total Facturado (S/)': s.total_amount,
          'Comisión Ganada (S/)': s.commission,
          'Destino de Envío': s.destination,
          'Estado': s.estado
        });

        if (s.estado === 'ANULADA') {
          sheetRows.push({
            'Fecha': new Date(s.anulada_fecha || s.date).toLocaleDateString('es-PE'),
            'Venta ID': s.visible_id,
            'Código/SKU Detalle': `REVERSIÓN - VENTA ANULADA: ${s.anulacion_motivo || ''}`,
            'Cliente': s.customer ? s.customer.name : 'Cliente Histórico',
            'Modalidad': '-',
            'Total Facturado (S/)': -s.total_amount,
            'Comisión Ganada (S/)': -s.commission,
            'Destino de Envío': s.destination,
            'Estado': 'ANULADA'
          });
        }
      });

      try {
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(sheetRows);
        XLSX.utils.book_append_sheet(wb, ws, "Comisiones");
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename=comisiones_${username}.xlsx`,
          'Access-Control-Allow-Origin': '*'
        });
        res.end(buf);
      } catch (err) {
        console.error("Error creating Excel export:", err);
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Internal Server Error generating Excel report");
      }
      return;
    }

    // 7. Rankings Shared Leaderboard (Without individual commissions, showing Pseudonym, excludes ANULADA)
    if (pathname === "/api/sales/rankings" && req.method === "GET") {
      const sales = readSales();
      const users = readUsers();

      // Filter only active sellers
      const activeSellers = users.filter(u => u.rol === 'VENDEDOR' && u.activo === true);

      // Initialize stats dictionary for users (only active sellers)
      const statsMap = {};
      activeSellers.forEach(u => {
        statsMap[u.username.toLowerCase()] = {
          name: u.pseudonym || u.name, // Use Pseudonym for shared rankings
          username: u.username,
          avatar: u.avatar,
          num_sales: 0,
          products_sold: 0,
          total_invoiced: 0,
          lima_count: 0,
          provincia_count: 0
        };
      });

      // Accumulate sales (Excluding ANULADA)
      sales.forEach(s => {
        if (s.estado === 'ANULADA') return;

        const sellerKey = s.seller.toLowerCase();
        // Ignore sales of non-active sellers, admins, warehouse personnel, etc.
        if (!statsMap[sellerKey]) return;

        const userStats = statsMap[sellerKey];
        userStats.num_sales += 1;

        // Sum quantities from all items inside the sale cart
        const qty = s.items ? s.items.reduce((sum, item) => sum + item.quantity, 0) : (s.quantity || 1);
        userStats.products_sold += qty;
        userStats.total_invoiced += s.total_amount;
        if (s.destination === 'Lima') {
          userStats.lima_count += 1;
        } else if (s.destination === 'Provincia') {
          userStats.provincia_count += 1;
        }
      });

      // Convert to array and round values
      const rankings = Object.values(statsMap).map(u => ({
        ...u,
        total_invoiced: parseFloat(u.total_invoiced.toFixed(2))
      }));

      // Sort by invoiced amount descending
      rankings.sort((a, b) => b.total_invoiced - a.total_invoiced);

      sendJson(200, rankings);
      return;
    }

    // Serve static files
    if (pathname === "/index.css" && req.method === "GET") {
      serveStaticFile(path.join(__dirname, "index.css"), "text/css");
      return;
    }

    if (pathname === "/dashboard.js" && req.method === "GET") {
      serveStaticFile(path.join(__dirname, "dashboard.js"), "application/javascript");
      return;
    }

    // Handle /mcp and /sse endpoint (supports both legacy SSE and Streamable HTTP)
    if (pathname === "/mcp" || pathname === "/sse") {
      const sessionId = req.headers["mcp-session-id"] || parsedUrl.searchParams.get("sessionId");

      if (req.method === "GET") {
        if (sessionId) {
          // Streamable HTTP GET request to establish the SSE stream
          console.error(`Received Streamable HTTP GET request for session: ${sessionId}`);
          const transport = transports[sessionId];
          if (transport && transport instanceof StreamableHTTPServerTransport) {
            try {
              await transport.handleRequest(req, res);
            } catch (error) {
              console.error("Error handling Streamable HTTP GET:", error);
              if (!res.headersSent) {
                res.writeHead(500).end("Internal server error");
              }
            }
          } else {
            res.writeHead(400).end("Invalid session ID or session not found");
          }
        } else {
          // Legacy SSE GET request to establish the stream
          console.error(`Received GET request to ${pathname} (establishing legacy SSE stream)`);
          try {
            const transport = new SSEServerTransport("/messages", res);
            const legacySessionId = transport.sessionId;
            transports[legacySessionId] = transport;

            transport.onclose = () => {
              console.error(`SSE transport closed for session ${legacySessionId}`);
              delete transports[legacySessionId];
            };

            const server = createMcpServer();
            await server.connect(transport);
            console.error(`Established legacy SSE stream with session ID: ${legacySessionId}`);
          } catch (error) {
            console.error("Error establishing legacy SSE stream:", error);
            if (!res.headersSent) {
              res.writeHead(500).end("Error establishing SSE stream");
            }
          }
        }
        return;
      }

      if (req.method === "POST") {
        let parsedBody;
        try {
          const bodyStr = await getRawBody(req, { limit: '4mb', encoding: 'utf-8' });
          parsedBody = JSON.parse(bodyStr);
        } catch (error) {
          console.error("Failed to parse request body:", error);
          res.writeHead(400).end("Invalid JSON body");
          return;
        }

        if (sessionId) {
          // Streamable HTTP POST request for an existing session
          console.error(`Received Streamable HTTP POST request for session: ${sessionId}`);
          const transport = transports[sessionId];
          if (transport && transport instanceof StreamableHTTPServerTransport) {
            try {
              await transport.handleRequest(req, res, parsedBody);
            } catch (error) {
              console.error("Error handling Streamable HTTP POST:", error);
              if (!res.headersSent) {
                res.writeHead(500).end("Internal server error");
              }
            }
          } else {
            res.writeHead(400).end("Session not found");
          }
        } else {
          // New Streamable HTTP initialization request
          if (parsedBody && parsedBody.method === "initialize") {
            console.error("Received Streamable HTTP initialize request");
            try {
              let transport;
              transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: () => crypto.randomUUID(),
                onsessioninitialized: (sid) => {
                  console.error(`StreamableHTTP session initialized with ID: ${sid}`);
                  transports[sid] = transport;
                }
              });

              transport.onclose = () => {
                const sid = transport.sessionId;
                if (sid && transports[sid]) {
                  console.error(`StreamableHTTP transport closed for session ${sid}`);
                  delete transports[sid];
                }
              };

              const server = createMcpServer();
              await server.connect(transport);
              await transport.handleRequest(req, res, parsedBody);
            } catch (error) {
              console.error("Error creating Streamable HTTP session:", error);
              if (!res.headersSent) {
                res.writeHead(500).end("Internal server error");
              }
            }
          } else {
            res.writeHead(400).end("Bad Request: Expected initialize request");
          }
        }
        return;
      }

      if (req.method === "DELETE") {
        if (sessionId) {
          console.error(`Received Streamable HTTP DELETE request for session: ${sessionId}`);
          const transport = transports[sessionId];
          if (transport && transport instanceof StreamableHTTPServerTransport) {
            try {
              await transport.handleRequest(req, res);
            } catch (error) {
              console.error("Error handling Streamable HTTP DELETE:", error);
            }
          } else {
            res.writeHead(400).end("Session not found");
          }
        } else {
          res.writeHead(400).end("Missing session ID");
        }
        return;
      }
    }

    // 2. Legacy POST messages endpoint
    if (req.method === "POST" && pathname === "/messages") {
      const sessionId = parsedUrl.searchParams.get("sessionId");
      if (!sessionId) {
        res.writeHead(400).end("Missing sessionId parameter");
        return;
      }

      const transport = transports[sessionId];
      if (transport && transport instanceof SSEServerTransport) {
        try {
          await transport.handlePostMessage(req, res);
        } catch (error) {
          console.error("Error handling POST message:", error);
          if (!res.headersSent) {
            res.writeHead(500).end("Error handling request");
          }
        }
      } else {
        res.writeHead(404).end("Session not found or wrong transport type");
      }
      return;
    }

    // Simple API endpoint to check stock (Backward compatibility & MCP tool)
    if (req.url.startsWith("/api/stock")) {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const sku = urlObj.searchParams.get("sku");
      
      if (!sku) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Missing 'sku' parameter" }));
        return;
      }

      const products = readDatabase();
      const cleanSku = sku.trim().toUpperCase();
      const product = products.find(p => p.sku.toUpperCase() === cleanSku || p.nombre.toLowerCase().includes(sku.toLowerCase()));

      if (!product) {
        res.writeHead(404, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
        res.end(JSON.stringify({ error: "Product not found" }));
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(product));
      return;
    }

    // API endpoint to list all products (useful for the GUI / backward compatibility)
    if (req.url === "/api/products") {
      const products = readDatabase();
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(products));
      return;
    }

    // Serve the HTML GUI (Main page)
    if (req.url === "/" || req.url === "/index.html") {
      const htmlPath = path.join(__dirname, "index.html");
      fs.readFile(htmlPath, "utf8", (err, content) => {
        if (err) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Internal Server Error: Missing index.html");
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(content);
      });
      return;
    }

    // 404 for other URLs
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
  }

  vercelHandler = requestHandler;

  if (!process.env.VERCEL) {
    const webServer = http.createServer(requestHandler);
    webServer.listen(PORT, () => {
      // Important: We must write logs to stderr, NOT stdout!
      console.error(`Web GUI dashboard is running on http://localhost:${PORT}`);
      console.error(`MCP connection endpoint at http://localhost:${PORT}/mcp`);
    });

    // Handle server shutdown
    process.on('SIGINT', async () => {
      console.error('Shutting down server...');
      for (const sessionId in transports) {
        try {
          console.error(`Closing transport for session ${sessionId}`);
          await transports[sessionId].close();
        } catch (error) {
          console.error(`Error closing transport for session ${sessionId}:`, error);
        }
      }
      process.exit(0);
    });
  }
}

// Export the serverless handler
module.exports = (req, res) => {
  if (vercelHandler) {
    return vercelHandler(req, res);
  } else {
    // If vercelHandler is not initialized yet (e.g. require didn't trigger else block), we initialize it here:
    // This handles cases where Vercel loads the module but doesn't run process.argv or stdio checks
    res.writeHead(500);
    res.end("Server not initialized");
  }
};

