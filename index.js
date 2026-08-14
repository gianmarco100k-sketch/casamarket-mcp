const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { SSEServerTransport } = require("@modelcontextprotocol/sdk/server/sse.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const fs = require("fs");
const path = require("path");
const http = require("http");
const rawBody = require("raw-body");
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

  // Paths for new functionality
  const PRODUCTS_DB_PATH = path.join(__dirname, "productos_db.json");
  const USERS_PATH = path.join(__dirname, "usuarios.json");
  const SALES_PATH = path.join(__dirname, "ventas_registradas.json");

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
        const bodyStr = await rawBody(req, { limit: '10mb', encoding: 'utf-8' });
        return JSON.parse(bodyStr);
      } catch (error) {
        console.error("JSON parse error in parseJsonBody:", error);
        return null;
      }
    }

    // 1. User Login
    if (pathname === "/api/auth/login" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.password) {
        sendJson(400, { error: "Faltan datos de usuario y contraseña" });
        return;
      }
      const users = readUsers();
      const user = users.find(u => u.username.toLowerCase() === body.username.toLowerCase() && u.password === body.password);
      if (!user) {
        sendJson(401, { error: "Usuario o contraseña incorrectos" });
        return;
      }
      sendJson(200, { 
        username: user.username, 
        name: user.name, 
        pseudonym: user.pseudonym || user.name, 
        avatar: user.avatar 
      });
      return;
    }

    // 2. User Register
    if (pathname === "/api/auth/register" && req.method === "POST") {
      const body = await parseJsonBody();
      if (!body || !body.username || !body.password || !body.name) {
        sendJson(400, { error: "Faltan campos requeridos (usuario, nombre, contraseña)" });
        return;
      }
      const users = readUsers();
      const exists = users.some(u => u.username.toLowerCase() === body.username.toLowerCase());
      if (exists) {
        sendJson(400, { error: "El usuario ya existe" });
        return;
      }
      const newUser = {
        username: body.username.toLowerCase().trim(),
        name: body.name.trim(),
        pseudonym: body.pseudonym ? body.pseudonym.trim() : body.name.trim(),
        password: body.password,
        avatar: body.avatar || "👤"
      };
      users.push(newUser);
      writeUsers(users);
      sendJson(200, { 
        username: newUser.username, 
        name: newUser.name, 
        pseudonym: newUser.pseudonym, 
        avatar: newUser.avatar 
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
        users[userIdx].password = body.password;
      }
      
      writeUsers(users);
      sendJson(200, { 
        success: true, 
        user: { 
          username: users[userIdx].username, 
          name: users[userIdx].name, 
          pseudonym: users[userIdx].pseudonym, 
          avatar: users[userIdx].avatar 
        } 
      });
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

    // 5. Register Sale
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

    // 6. My Wallet Detail & Balance
    if (pathname === "/api/sales/my-wallet" && req.method === "GET") {
      const username = parsedUrl.searchParams.get("username");
      if (!username) {
        sendJson(400, { error: "Se requiere especificar el usuario" });
        return;
      }
      const sales = readSales();
      const mySales = sales.filter(s => s.seller.toLowerCase() === username.toLowerCase());
      mySales.sort((a, b) => new Date(b.date) - new Date(a.date));

      const balance = mySales.reduce((sum, s) => sum + s.commission, 0);

      sendJson(200, {
        balance: parseFloat(balance.toFixed(2)),
        sales: mySales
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

      // Map data into structured Excel sheet rows
      const sheetRows = mySales.map(s => {
        let modalityLabel = 'Mayor';
        if (s.modality === 'caja') modalityLabel = 'Precio x Caja';
        else if (s.modality === 'mayor_unidad') modalityLabel = 'Mayor Unidad';
        else if (s.modality === 'minorista') modalityLabel = 'Minorista';
        else if (s.modality === 'web') modalityLabel = 'Ventas Web';

        return {
          'Fecha': new Date(s.date).toLocaleDateString('es-PE'),
          'Código/SKU': s.sku,
          'Descripción': s.description,
          'Cantidad': s.quantity,
          'Modalidad': modalityLabel,
          'Precio Unitario (S/)': s.price_selected,
          'Total Facturado (S/)': s.total_amount,
          'Comisión Ganada (S/)': s.commission,
          'Destino de Envío': s.destination
        };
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

    // 7. Rankings Shared Leaderboard (Without individual commissions, showing Pseudonym)
    if (pathname === "/api/sales/rankings" && req.method === "GET") {
      const sales = readSales();
      const users = readUsers();

      // Initialize stats dictionary for users
      const statsMap = {};
      users.forEach(u => {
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

      // Accumulate sales
      sales.forEach(s => {
        const sellerKey = s.seller.toLowerCase();
        if (!statsMap[sellerKey]) {
          // If a user registered sales but was deleted or isn't in users, add default
          statsMap[sellerKey] = {
            name: s.seller,
            username: s.seller,
            avatar: "👤",
            num_sales: 0,
            products_sold: 0,
            total_invoiced: 0,
            lima_count: 0,
            provincia_count: 0
          };
        }
        const userStats = statsMap[sellerKey];
        userStats.num_sales += 1;
        userStats.products_sold += s.quantity;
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
          const bodyStr = await rawBody(req, { limit: '4mb', encoding: 'utf-8' });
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

