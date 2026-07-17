const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { SSEServerTransport } = require("@modelcontextprotocol/sdk/server/sse.js");
const { CallToolRequestSchema, ListToolsRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const fs = require("fs");
const path = require("path");
const http = require("http");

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
      name: "casamarket-mcp-server",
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
          description: "Consulta el stock, nombre y precio de un producto en la base de datos de Casamarket usando su código SKU.",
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
          content: [{ type: "text", text: `El producto con el SKU '${skuArg}' no fue encontrado en Casamarket.` }]
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `INFORMACIÓN DE STOCK - CASAMARKET:\n- Producto: ${product.nombre}\n- SKU: ${product.sku}\n- Stock disponible: ${product.stock} unidades\n- Precio: $${product.precio} COP`
          }
        ]
      };
    }

    throw new Error("Herramienta no encontrada");
  });

  return mcpServer;
}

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
  // Map of active SSE transports by sessionId
  const transports = {};

  // HTTP Server for the GUI (Dashboard) and SSE Transport
  const PORT = process.env.PORT || 3000;

  const webServer = http.createServer(async (req, res) => {
    // Add CORS headers to all responses
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");

    // Handle CORS preflight requests
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // 1. SSE Connection endpoint
    if (req.method === "GET" && (pathname === "/mcp" || pathname === "/sse")) {
      console.error(`Received GET request to ${pathname} (establishing SSE stream)`);
      try {
        const transport = new SSEServerTransport("/messages", res);
        const sessionId = transport.sessionId;
        transports[sessionId] = transport;

        transport.onclose = () => {
          console.error(`SSE transport closed for session ${sessionId}`);
          delete transports[sessionId];
        };

        const server = createMcpServer();
        await server.connect(transport);
        console.error(`Established SSE stream with session ID: ${sessionId}`);
      } catch (error) {
        console.error("Error establishing SSE stream:", error);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Error establishing SSE stream");
        }
      }
      return;
    }

    // 2. POST messages endpoint
    if (req.method === "POST" && pathname === "/messages") {
      const sessionId = parsedUrl.searchParams.get("sessionId");
      if (!sessionId) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Missing sessionId parameter");
        return;
      }

      const transport = transports[sessionId];
      if (!transport) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Session not found");
        return;
      }

      try {
        await transport.handlePostMessage(req, res);
      } catch (error) {
        console.error("Error handling POST message:", error);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Error handling request");
        }
      }
      return;
    }

    // Simple API endpoint to check stock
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

    // API endpoint to list all products (useful for the GUI)
    if (req.url === "/api/products") {
      const products = readDatabase();
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(products));
      return;
    }

    // Serve the HTML GUI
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
  });

  webServer.listen(PORT, () => {
    // Important: We must write logs to stderr, NOT stdout!
    console.error(`Web GUI dashboard is running on http://localhost:${PORT}`);
    console.error(`MCP SSE connection endpoint at http://localhost:${PORT}/mcp`);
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
